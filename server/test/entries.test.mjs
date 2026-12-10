import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';

import { stripDmBlocks } from '../src/entries.js';
import { addCampaign, addMember, addUser, buildApp, campaignPath, login, makeEntry } from './helpers.mjs';

const buildFixture = async () => {
    const context = buildApp();
    const dm = await addUser(context.users, { email: 'dm@example.com' });
    const player = await addUser(context.users, { email: 'player@example.com', displayName: 'Player' });
    const playerPlus = await addUser(context.users, {
        email: 'playerplus@example.com',
        displayName: 'Player Plus'
    });
    const campaign = await addCampaign(context.campaigns, context.memberships, { dm, players: [player] });
    await addMember(context.memberships, campaign, playerPlus, 'player-plus');
    const other = await addCampaign(context.campaigns, context.memberships, {
        slug: 'other',
        name: 'Other',
        dm
    });

    return { ...context, dm, player, playerPlus, campaign, other };
};

const loginAs = async (app, email) => {
    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({ email, password: 'password123' });
    return agent;
};

const sampleEntry = (campaignId, overrides = {}) =>
    makeEntry(campaignId, 'npcs', 'vaelith-corrun', {
        title: 'Vaelith Corrun',
        status: 'Alive',
        tags: ['ally'],
        visibility: 'revealed',
        excerpt: 'Broker of debts.',
        body: '# Who he is\n\nBroker of debts.',
        ...overrides
    });

test('the same section and slug in two campaigns are two independent entries', async () => {
    const context = await buildFixture();
    await context.entries.insertOne(sampleEntry(context.campaign._id, { body: '# Campaign one\n' }));
    await context.entries.insertOne(sampleEntry(context.other._id, { body: '# Campaign two\n' }));
    const agent = await loginAs(context.app, 'dm@example.com');

    const first = await agent.get(campaignPath(context.campaign, '/entries/npcs/vaelith-corrun'));
    const second = await agent.get(campaignPath(context.other, '/entries/npcs/vaelith-corrun'));

    assert.equal(first.body.id, 'npcs:vaelith-corrun');
    assert.equal(second.body.id, 'npcs:vaelith-corrun');
    assert.equal(first.body.body, '# Campaign one\n');
    assert.equal(second.body.body, '# Campaign two\n');
});

test('GET entries lists summaries without the body, scoped to the campaign', async () => {
    const context = await buildFixture();
    await context.entries.insertOne(sampleEntry(context.campaign._id));
    await context.entries.insertOne(makeEntry(context.other._id, 'npcs', 'other-only', { title: 'Other only' }));
    const agent = await loginAs(context.app, 'dm@example.com');

    const response = await agent.get(campaignPath(context.campaign, '/entries'));
    assert.equal(response.status, 200);
    assert.equal(response.body.length, 1);
    assert.equal(response.body[0].id, 'npcs:vaelith-corrun');
    assert.equal('body' in response.body[0], false);
    assert.equal('campaignId' in response.body[0], false);
});

test('GET entries filters by status, tags and free-text query', async () => {
    const context = await buildFixture();
    await context.entries.insertOne(sampleEntry(context.campaign._id));
    await context.entries.insertOne(
        sampleEntry(context.campaign._id, {
            _id: `${context.campaign._id}:npcs:grum`,
            slug: 'grum',
            title: 'Grum',
            status: 'Dead',
            tags: ['merchant'],
            excerpt: 'A shady dealer.'
        })
    );
    const agent = await loginAs(context.app, 'dm@example.com');
    const base = campaignPath(context.campaign, '/entries');

    assert.equal((await agent.get(base).query({ status: 'Alive' })).body.length, 1);
    assert.equal((await agent.get(base).query({ tags: 'merchant' })).body[0].id, 'npcs:grum');
    assert.equal((await agent.get(base).query({ query: 'shady' })).body[0].id, 'npcs:grum');
});

test('a player never receives a visibility:dm entry in the list', async () => {
    const context = await buildFixture();
    await context.entries.insertOne(sampleEntry(context.campaign._id));
    await context.entries.insertOne(
        sampleEntry(context.campaign._id, {
            _id: `${context.campaign._id}:npcs:secret`,
            slug: 'secret',
            title: 'Secret',
            visibility: 'dm'
        })
    );
    const agent = await loginAs(context.app, 'player@example.com');

    const response = await agent.get(campaignPath(context.campaign, '/entries'));
    assert.deepEqual(
        response.body.map((entry) => entry.id),
        ['npcs:vaelith-corrun']
    );

    const forced = await agent.get(campaignPath(context.campaign, '/entries')).query({ visibility: 'dm' });
    assert.deepEqual(
        forced.body.map((entry) => entry.id),
        ['npcs:vaelith-corrun']
    );
});

test('a player gets a 404 for a DM-only entry and cannot read :::dm blocks', async () => {
    const context = await buildFixture();
    await context.entries.insertOne(
        sampleEntry(context.campaign._id, {
            body: '# Public\n\nEveryone knows this.\n\n:::dm\nA secret only the DM knows.\n:::\n\nAfter the block.'
        })
    );
    const agent = await loginAs(context.app, 'player@example.com');

    const response = await agent.get(campaignPath(context.campaign, '/entries/npcs/vaelith-corrun'));
    assert.equal(response.status, 200);
    assert.equal(response.body.body.includes('secret only the DM knows'), false);
    assert.equal(response.body.body.includes('After the block.'), true);

    await context.entries.replaceOne(
        { _id: `${context.campaign._id}:npcs:vaelith-corrun` },
        sampleEntry(context.campaign._id, { visibility: 'dm' })
    );
    const hidden = await agent.get(campaignPath(context.campaign, '/entries/npcs/vaelith-corrun'));
    assert.equal(hidden.status, 404);
});

test('a Player+ can create and edit player-visible entries', async () => {
    const context = await buildFixture();
    const agent = await loginAs(context.app, 'playerplus@example.com');

    const created = await agent
        .post(campaignPath(context.campaign, '/entries'))
        .send({ section: 'places', title: 'Emberfall Road', status: 'Visited' });
    assert.equal(created.status, 201);
    assert.equal(created.body.visibility, 'revealed');
    assert.equal(created.body.author, 'Player Plus');

    const updated = await agent
        .put(campaignPath(context.campaign, '/entries/places/emberfall-road'))
        .send({ body: '# Updated\n', status: 'Explored' });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.body, '# Updated\n');
    assert.equal(updated.body.status, 'Explored');
});

test('a Player+ cannot create DM-only entries or make an entry DM-only', async () => {
    const context = await buildFixture();
    await context.entries.insertOne(sampleEntry(context.campaign._id));
    const agent = await loginAs(context.app, 'playerplus@example.com');

    const created = await agent
        .post(campaignPath(context.campaign, '/entries'))
        .send({ section: 'npcs', title: 'Hidden NPC', visibility: 'dm' });
    assert.equal(created.status, 403);

    const updated = await agent
        .put(campaignPath(context.campaign, '/entries/npcs/vaelith-corrun'))
        .send({ visibility: 'dm' });
    assert.equal(updated.status, 403);
    assert.equal(
        (await context.entries.findOne({ _id: `${context.campaign._id}:npcs:vaelith-corrun` })).visibility,
        'revealed'
    );
});

test('a Player+ cannot see or edit a DM-only entry', async () => {
    const context = await buildFixture();
    await context.entries.insertOne(sampleEntry(context.campaign._id, { visibility: 'dm' }));
    const agent = await loginAs(context.app, 'playerplus@example.com');

    const list = await agent.get(campaignPath(context.campaign, '/entries'));
    assert.deepEqual(list.body, []);

    const get = await agent.get(campaignPath(context.campaign, '/entries/npcs/vaelith-corrun'));
    assert.equal(get.status, 404);

    const update = await agent
        .put(campaignPath(context.campaign, '/entries/npcs/vaelith-corrun'))
        .send({ body: '# Changed\n' });
    assert.equal(update.status, 404);
});

test('a Player+ save preserves DM-only notes and cannot edit around them', async () => {
    const context = await buildFixture();
    const body = '# Public\n\nEveryone knows this.\n\n:::dm\nA hidden note.\n:::\n\nAfter the block.';
    await context.entries.insertOne(sampleEntry(context.campaign._id, { body }));
    const agent = await loginAs(context.app, 'playerplus@example.com');

    const read = await agent.get(campaignPath(context.campaign, '/entries/npcs/vaelith-corrun'));
    assert.equal(read.body.body.includes('A hidden note.'), false);

    const metadataOnly = await agent
        .put(campaignPath(context.campaign, '/entries/npcs/vaelith-corrun'))
        .send({ status: 'Dead', body: read.body.body });
    assert.equal(metadataOnly.status, 200);
    assert.equal((await context.entries.findOne({ _id: `${context.campaign._id}:npcs:vaelith-corrun` })).body, body);

    const textEdit = await agent
        .put(campaignPath(context.campaign, '/entries/npcs/vaelith-corrun'))
        .send({ body: '# Rewritten\n' });
    assert.equal(textEdit.status, 403);
    assert.equal((await context.entries.findOne({ _id: `${context.campaign._id}:npcs:vaelith-corrun` })).body, body);
});

test('a Player+ cannot add DM-only notes to another entry', async () => {
    const context = await buildFixture();
    await context.entries.insertOne(sampleEntry(context.campaign._id));
    const agent = await loginAs(context.app, 'playerplus@example.com');

    const response = await agent
        .put(campaignPath(context.campaign, '/entries/npcs/vaelith-corrun'))
        .send({ body: '# Public\n\n:::dm\nHidden.\n:::\n' });
    assert.equal(response.status, 403);
});

test('a Player+ cannot delete entries or bypass the role on a plain player', async () => {
    const context = await buildFixture();
    await context.entries.insertOne(sampleEntry(context.campaign._id));
    const playerPlus = await loginAs(context.app, 'playerplus@example.com');
    const player = await loginAs(context.app, 'player@example.com');

    const playerPlusDelete = await playerPlus.delete(campaignPath(context.campaign, '/entries/npcs/vaelith-corrun'));
    assert.equal(playerPlusDelete.status, 403);

    const playerCreate = await player
        .post(campaignPath(context.campaign, '/entries'))
        .send({ section: 'npcs', title: 'New NPC' });
    assert.equal(playerCreate.status, 403);
});

test('the DM still sees :::dm content', async () => {
    const context = await buildFixture();
    await context.entries.insertOne(sampleEntry(context.campaign._id, { body: '# Public\n\n:::dm\nSecret.\n:::\n' }));
    const agent = await loginAs(context.app, 'dm@example.com');

    const response = await agent.get(campaignPath(context.campaign, '/entries/npcs/vaelith-corrun'));
    assert.match(response.body.body, /Secret\./);
});

test('stripDmBlocks drops an unterminated DM block to the end', () => {
    assert.equal(stripDmBlocks('before\n:::dm\nsecret\nstill secret'), 'before\n');
    assert.equal(stripDmBlocks(':::dm\n secret\n:::\nafter'), 'after');
    assert.equal(stripDmBlocks('no blocks'), 'no blocks');
});

test('POST creates an entry with a campaign-scoped id and a slugified title', async () => {
    const context = await buildFixture();
    const agent = await loginAs(context.app, 'dm@example.com');

    const response = await agent
        .post(campaignPath(context.campaign, '/entries'))
        .send({ section: 'places', title: 'Emberfall Road', status: 'Visited' });

    assert.equal(response.status, 201);
    assert.equal(response.body.id, 'places:emberfall-road');
    assert.equal(response.body.body, '# Emberfall Road\n\n');
    assert.equal(response.body.favourite, false);
    assert.equal(response.body.visibility, 'dm');
    assert.equal(
        (await context.entries.findOne({ _id: `${context.campaign._id}:places:emberfall-road` })).campaignId,
        context.campaign._id
    );
});

test('POST rejects a duplicate slug in the same campaign and section', async () => {
    const context = await buildFixture();
    await context.entries.insertOne(sampleEntry(context.campaign._id));
    const agent = await loginAs(context.app, 'dm@example.com');

    const duplicate = await agent
        .post(campaignPath(context.campaign, '/entries'))
        .send({ section: 'npcs', title: 'Vaelith Corrun' });
    assert.equal(duplicate.status, 409);

    // The same title in another campaign is not a duplicate.
    const elsewhere = await agent
        .post(campaignPath(context.other, '/entries'))
        .send({ section: 'npcs', title: 'Vaelith Corrun' });
    assert.equal(elsewhere.status, 201);
});

test('POST validates the section and title', async () => {
    const context = await buildFixture();
    const agent = await loginAs(context.app, 'dm@example.com');
    const base = campaignPath(context.campaign, '/entries');

    assert.equal((await agent.post(base).send({ section: 'dragons', title: 'Smaug' })).status, 400);
    assert.equal((await agent.post(base).send({ section: 'npcs', title: 'A' })).status, 400);
});

test('PUT updates an entry and DELETE removes it, scoped to the campaign', async () => {
    const context = await buildFixture();
    await context.entries.insertOne(sampleEntry(context.campaign._id));
    const agent = await loginAs(context.app, 'dm@example.com');

    const updated = await agent
        .put(campaignPath(context.campaign, '/entries/npcs/vaelith-corrun'))
        .send({ status: 'Dead', body: '# Updated\n' });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.status, 'Dead');
    assert.equal(updated.body.body, '# Updated\n');

    const deleted = await agent.delete(campaignPath(context.campaign, '/entries/npcs/vaelith-corrun'));
    assert.equal(deleted.status, 200);
    assert.deepEqual(deleted.body, { id: 'npcs:vaelith-corrun' });
    assert.equal(context.entries.dump().length, 0);
});

test('a cross-campaign entry id behaves as missing', async () => {
    const context = await buildFixture();
    await context.entries.insertOne(sampleEntry(context.other._id));
    const agent = await loginAs(context.app, 'dm@example.com');

    const response = await agent.get(campaignPath(context.campaign, '/entries/npcs/vaelith-corrun'));
    assert.equal(response.status, 404);
});

test('DELETE is idempotent', async () => {
    const context = await buildFixture();
    const agent = await loginAs(context.app, 'dm@example.com');

    const response = await agent.delete(campaignPath(context.campaign, '/entries/npcs/missing'));
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { id: 'npcs:missing' });
});

const imageDataUrl = (content = 'portrait') => `data:image/png;base64,${Buffer.from(content).toString('base64')}`;

test('an entry image can be uploaded, read and removed', async () => {
    const context = await buildFixture();
    await context.entries.insertOne(sampleEntry(context.campaign._id));
    const agent = await loginAs(context.app, 'dm@example.com');
    const base = campaignPath(context.campaign, '/entries/npcs/vaelith-corrun');

    const uploaded = await agent.put(`${base}/image`).send({ image: imageDataUrl() });
    assert.equal(uploaded.status, 200);
    assert.equal(uploaded.body.id, 'npcs:vaelith-corrun');
    assert.match(uploaded.body.imageUpdatedAt, /^\d{4}-\d{2}-\d{2}T/);

    const storedEntry = await context.entries.findOne({ _id: `${context.campaign._id}:npcs:vaelith-corrun` });
    assert.equal(storedEntry.imageUpdatedAt, uploaded.body.imageUpdatedAt);
    const storedImage = await context.entryImages.findOne({ _id: `${context.campaign._id}:npcs:vaelith-corrun` });
    assert.equal(storedImage.contentType, 'image/png');

    const image = await agent.get(`${base}/image`);
    assert.equal(image.status, 200);
    assert.equal(image.headers['content-type'], 'image/png');
    assert.deepEqual(image.body, Buffer.from('portrait'));

    const removed = await agent.delete(`${base}/image`);
    assert.equal(removed.status, 200);
    assert.equal(removed.body.imageUpdatedAt, null);
    assert.equal(await context.entryImages.findOne({ _id: `${context.campaign._id}:npcs:vaelith-corrun` }), null);
    assert.equal(
        (await context.entries.findOne({ _id: `${context.campaign._id}:npcs:vaelith-corrun` })).imageUpdatedAt,
        null
    );
    assert.equal((await agent.get(`${base}/image`)).status, 404);
});

test('a Player+ can upload an entry image but only to player-visible entries', async () => {
    const context = await buildFixture();
    await context.entries.insertOne(sampleEntry(context.campaign._id));
    await context.entries.insertOne(
        sampleEntry(context.campaign._id, {
            _id: `${context.campaign._id}:npcs:hidden`,
            slug: 'hidden',
            title: 'Hidden',
            visibility: 'dm'
        })
    );
    const playerPlus = await loginAs(context.app, 'playerplus@example.com');
    const player = await loginAs(context.app, 'player@example.com');

    const revealed = await playerPlus
        .put(campaignPath(context.campaign, '/entries/npcs/vaelith-corrun/image'))
        .send({ image: imageDataUrl() });
    assert.equal(revealed.status, 200);

    const hidden = await playerPlus
        .put(campaignPath(context.campaign, '/entries/npcs/hidden/image'))
        .send({ image: imageDataUrl() });
    assert.equal(hidden.status, 404);

    const plainPlayer = await player
        .put(campaignPath(context.campaign, '/entries/npcs/vaelith-corrun/image'))
        .send({ image: imageDataUrl() });
    assert.equal(plainPlayer.status, 403);
});

test('entry images are limited to supported sections and image types', async () => {
    const context = await buildFixture();
    await context.entries.insertOne(sampleEntry(context.campaign._id));
    await context.entries.insertOne(
        makeEntry(context.campaign._id, 'story', 'session-one', { title: 'Session one', visibility: 'revealed' })
    );
    const agent = await loginAs(context.app, 'dm@example.com');

    const unsupportedSection = await agent
        .put(campaignPath(context.campaign, '/entries/story/session-one/image'))
        .send({ image: imageDataUrl() });
    assert.equal(unsupportedSection.status, 400);

    const svg = await agent
        .put(campaignPath(context.campaign, '/entries/npcs/vaelith-corrun/image'))
        .send({ image: `data:image/svg+xml;base64,${Buffer.from('<svg/>').toString('base64')}` });
    assert.equal(svg.status, 400);

    const missing = await agent.put(campaignPath(context.campaign, '/entries/npcs/vaelith-corrun/image')).send({});
    assert.equal(missing.status, 400);
});

test('a player cannot read the image of a DM-only entry', async () => {
    const context = await buildFixture();
    await context.entries.insertOne(sampleEntry(context.campaign._id, { visibility: 'dm' }));
    const dm = await loginAs(context.app, 'dm@example.com');
    const player = await loginAs(context.app, 'player@example.com');
    const base = campaignPath(context.campaign, '/entries/npcs/vaelith-corrun');

    assert.equal((await dm.put(`${base}/image`).send({ image: imageDataUrl() })).status, 200);
    assert.equal((await player.get(`${base}/image`)).status, 404);
});

test('deleting an entry also deletes its image', async () => {
    const context = await buildFixture();
    await context.entries.insertOne(sampleEntry(context.campaign._id));
    const agent = await loginAs(context.app, 'dm@example.com');
    const base = campaignPath(context.campaign, '/entries/npcs/vaelith-corrun');

    await agent.put(`${base}/image`).send({ image: imageDataUrl() });
    assert.notEqual(await context.entryImages.findOne({ _id: `${context.campaign._id}:npcs:vaelith-corrun` }), null);

    await agent.delete(base);
    assert.equal(await context.entryImages.findOne({ _id: `${context.campaign._id}:npcs:vaelith-corrun` }), null);
});

test('entry routes require a session', async () => {
    const context = await buildFixture();
    const response = await request(context.app).get(campaignPath(context.campaign, '/entries'));

    assert.equal(response.status, 401);
});
