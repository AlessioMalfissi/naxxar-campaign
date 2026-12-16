import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';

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

    return { ...context, dm, player, playerPlus, campaign };
};

const loginAs = async (app, email) => {
    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({ email, password: 'password123' });
    return agent;
};

const sectionsPath = (campaign, suffix = '') => campaignPath(campaign, `/sections${suffix}`);

test('GET sections returns the built-in sections in the default order', async () => {
    const context = await buildFixture();
    const agent = await loginAs(context.app, 'dm@example.com');

    const response = await agent.get(sectionsPath(context.campaign));
    assert.equal(response.status, 200);
    assert.deepEqual(
        response.body.sections.map((section) => section.section),
        ['npcs', 'players', 'places', 'organizations', 'story', 'rules']
    );
    assert.equal(response.body.sections[0].locked, true);
    assert.equal(response.body.sections[0].custom, false);
    assert.equal(response.body.sections[0].hidden, false);
});

test('a DM can hide a built-in section and non-DMs can no longer see or read it', async () => {
    const context = await buildFixture();
    await context.entries.insertOne(
        makeEntry(context.campaign._id, 'rules', 'table-rules', { title: 'Table rules', status: 'In force' })
    );
    const dm = await loginAs(context.app, 'dm@example.com');
    const player = await loginAs(context.app, 'player@example.com');

    const patched = await dm.patch(sectionsPath(context.campaign, '/rules')).send({ hidden: true });
    assert.equal(patched.status, 200);
    assert.equal(patched.body.section.hidden, true);

    const playerSections = await player.get(sectionsPath(context.campaign));
    assert.equal(
        playerSections.body.sections.some((section) => section.section === 'rules'),
        false
    );

    const listed = await player.get(campaignPath(context.campaign, '/entries'));
    assert.equal(
        listed.body.some((entry) => entry.section === 'rules'),
        false
    );
    assert.equal((await player.get(campaignPath(context.campaign, '/entries/rules/table-rules'))).status, 404);
    assert.equal(
        (await player.get(campaignPath(context.campaign, '/entries')).query({ section: 'rules' })).status,
        404
    );

    // The DM keeps access and can still list the hidden section explicitly.
    assert.equal((await dm.get(campaignPath(context.campaign, '/entries/rules/table-rules'))).status, 200);
    assert.equal((await dm.get(campaignPath(context.campaign, '/entries')).query({ section: 'rules' })).body.length, 1);
});

test('built-in sections reject definition changes but allow show/hide', async () => {
    const context = await buildFixture();
    const dm = await loginAs(context.app, 'dm@example.com');

    const renamed = await dm.patch(sectionsPath(context.campaign, '/npcs')).send({ label: 'People' });
    assert.equal(renamed.status, 400);

    const preview = await dm.patch(sectionsPath(context.campaign, '/npcs')).send({ hidden: true, icon: 'person' });
    assert.equal(preview.status, 400);

    const deleted = await dm.delete(sectionsPath(context.campaign, '/npcs'));
    assert.equal(deleted.status, 400);

    const missing = await dm.patch(sectionsPath(context.campaign, '/nope')).send({ hidden: true });
    assert.equal(missing.status, 404);
});

test('a DM can create, edit and delete a custom section', async () => {
    const context = await buildFixture();
    const dm = await loginAs(context.app, 'dm@example.com');

    const created = await dm.post(sectionsPath(context.campaign)).send({
        label: 'Factions',
        icon: 'flag',
        statuses: ['Active', 'Disbanded'],
        fields: [
            { key: 'type', label: 'Type', kind: 'text' },
            { key: 'leader', label: 'Leader', kind: 'reference' }
        ],
        listColumns: ['type', 'leader'],
        supportsImage: true
    });

    assert.equal(created.status, 201);
    assert.equal(created.body.section.section, 'factions');
    assert.equal(created.body.section.custom, true);
    assert.equal(created.body.section.locked, false);
    assert.equal(created.body.sections.at(-1).section, 'factions');

    const edited = await dm.patch(sectionsPath(context.campaign, '/factions')).send({
        label: 'Great houses',
        icon: 'castle',
        statuses: ['Active'],
        fields: [{ key: 'leader', label: 'Leader', kind: 'reference' }],
        listColumns: ['leader'],
        supportsImage: false
    });

    assert.equal(edited.status, 200);
    assert.equal(edited.body.section.label, 'Great houses');
    assert.equal(edited.body.section.icon, 'castle');
    assert.deepEqual(edited.body.section.listColumns, ['leader']);

    const removed = await dm.delete(sectionsPath(context.campaign, '/factions'));
    assert.equal(removed.status, 200);
    assert.equal(
        removed.body.sections.some((section) => section.section === 'factions'),
        false
    );
});

test('custom sections are validated', async () => {
    const context = await buildFixture();
    const dm = await loginAs(context.app, 'dm@example.com');
    const path = sectionsPath(context.campaign);

    assert.equal((await dm.post(path).send({ label: '' })).status, 400);
    assert.equal((await dm.post(path).send({ label: 'Settings' })).status, 400);
    assert.equal((await dm.post(path).send({ label: 'Inventory' })).status, 400);
    assert.equal((await dm.post(path).send({ label: 'Factions', icon: 'not valid!' })).status, 400);
    assert.equal(
        (
            await dm.post(path).send({
                label: 'Factions',
                fields: [
                    { key: 'type', label: 'Type', kind: 'text' },
                    { key: 'type', label: 'Other', kind: 'text' }
                ]
            })
        ).status,
        400
    );
    assert.equal(
        (
            await dm.post(path).send({
                label: 'Factions',
                fields: [{ key: 'type', label: 'Type', kind: 'text' }],
                listColumns: ['missing']
            })
        ).status,
        400
    );

    assert.equal((await dm.post(path).send({ label: 'Factions' })).status, 201);
    assert.equal((await dm.post(path).send({ label: 'Factions' })).status, 409);

    const renamed = await dm.patch(sectionsPath(context.campaign, '/factions')).send({ section: 'other' });
    assert.equal(renamed.status, 400);
});

test('players cannot change sections', async () => {
    const context = await buildFixture();

    for (const email of ['player@example.com', 'playerplus@example.com']) {
        const agent = await loginAs(context.app, email);
        assert.equal((await agent.post(sectionsPath(context.campaign)).send({ label: 'Factions' })).status, 403);
        assert.equal((await agent.patch(sectionsPath(context.campaign, '/npcs')).send({ hidden: true })).status, 403);
        assert.equal((await agent.delete(sectionsPath(context.campaign, '/npcs'))).status, 403);
        assert.equal((await agent.put(sectionsPath(context.campaign, '/order')).send({ order: [] })).status, 403);
    }
});

test('the section order can be changed and must include every section', async () => {
    const context = await buildFixture();
    const dm = await loginAs(context.app, 'dm@example.com');
    const path = sectionsPath(context.campaign);

    const current = (await dm.get(path)).body.sections.map((section) => section.section);
    const reversed = [...current].reverse();
    const reordered = await dm.put(sectionsPath(context.campaign, '/order')).send({ order: reversed });
    assert.equal(reordered.status, 200);
    assert.deepEqual(
        reordered.body.sections.map((section) => section.section),
        reversed
    );

    assert.equal(
        (await dm.put(sectionsPath(context.campaign, '/order')).send({ order: reversed.slice(1) })).status,
        400
    );
    assert.equal(
        (await dm.put(sectionsPath(context.campaign, '/order')).send({ order: [...reversed, 'npcs'] })).status,
        400
    );
    assert.equal(
        (await dm.put(sectionsPath(context.campaign, '/order')).send({ order: [...reversed, 'nope'] })).status,
        400
    );
});

test('at least one section must stay visible', async () => {
    const context = await buildFixture();
    const dm = await loginAs(context.app, 'dm@example.com');
    const path = sectionsPath(context.campaign);

    const sections = (await dm.get(path)).body.sections;
    for (const section of sections.slice(0, -1)) {
        assert.equal(
            (await dm.patch(sectionsPath(context.campaign, `/${section.section}`)).send({ hidden: true })).status,
            200
        );
    }

    assert.equal(
        (await dm.patch(sectionsPath(context.campaign, `/${sections.at(-1).section}`)).send({ hidden: true })).status,
        400
    );
});

test('deleting a section with entries requires force and cleans up entries and images', async () => {
    const context = await buildFixture();
    const dm = await loginAs(context.app, 'dm@example.com');
    const path = sectionsPath(context.campaign);

    await dm.post(path).send({ label: 'Factions', supportsImage: true });
    const entryId = `${context.campaign._id}:factions:silver-hand`;
    await context.entries.insertOne(
        makeEntry(context.campaign._id, 'factions', 'silver-hand', { title: 'Silver Hand' })
    );
    await context.entryImages.insertOne({
        _id: entryId,
        campaignId: context.campaign._id,
        contentType: 'image/png',
        data: 'AAAA',
        updatedAt: '2026-08-25T00:00:00.000Z'
    });

    const blocked = await dm.delete(sectionsPath(context.campaign, '/factions'));
    assert.equal(blocked.status, 409);
    assert.equal(blocked.body.entryCount, 1);

    const removed = await dm.delete(sectionsPath(context.campaign, '/factions?force=true'));
    assert.equal(removed.status, 200);
    assert.equal(removed.body.deletedEntries, 1);
    assert.equal(await context.entries.findOne({ _id: entryId }), null);
    assert.equal(await context.entryImages.findOne({ _id: entryId }), null);
});

test('custom sections accept entries and enforce their own image support', async () => {
    const context = await buildFixture();
    const dm = await loginAs(context.app, 'dm@example.com');
    const path = sectionsPath(context.campaign);

    await dm.post(path).send({ label: 'Factions', supportsImage: false });
    await dm.post(path).send({ label: 'Relics', supportsImage: true });

    const created = await dm
        .post(campaignPath(context.campaign, '/entries'))
        .send({ section: 'factions', title: 'Silver Hand', fields: { type: 'Guild' } });
    assert.equal(created.status, 201);
    assert.equal(created.body.section, 'factions');

    assert.equal(
        (await dm.post(campaignPath(context.campaign, '/entries')).send({ section: 'nope', title: 'Nope' })).status,
        400
    );

    const noImage = await dm
        .put(campaignPath(context.campaign, '/entries/factions/silver-hand/image'))
        .send({ image: 'data:image/png;base64,AAAA' });
    assert.equal(noImage.status, 400);

    const relicCreated = await dm
        .post(campaignPath(context.campaign, '/entries'))
        .send({ section: 'relics', title: 'Ash Crown' });
    assert.equal(relicCreated.status, 201);

    const image = await dm
        .put(campaignPath(context.campaign, '/entries/relics/ash-crown/image'))
        .send({ image: 'data:image/png;base64,AAAA' });
    assert.equal(image.status, 200);
});

test('the party endpoint keeps working when the Players section is hidden', async () => {
    const context = await buildFixture();
    await context.entries.insertOne(
        makeEntry(context.campaign._id, 'players', 'arden', { title: 'Arden', status: 'Active' })
    );
    await context.entries.insertOne(
        makeEntry(context.campaign._id, 'players', 'retired-hero', { title: 'Retired hero', status: 'Retired' })
    );
    await context.entries.insertOne(
        makeEntry(context.campaign._id, 'players', 'secret-hero', {
            title: 'Secret hero',
            status: 'Active',
            visibility: 'dm'
        })
    );

    const dm = await loginAs(context.app, 'dm@example.com');
    const player = await loginAs(context.app, 'player@example.com');

    assert.equal((await dm.patch(sectionsPath(context.campaign, '/players')).send({ hidden: true })).status, 200);

    const playerParty = await player.get(campaignPath(context.campaign, '/party'));
    assert.equal(playerParty.status, 200);
    assert.deepEqual(
        playerParty.body.party.map((entry) => entry.id),
        ['players:arden']
    );

    const dmParty = await dm.get(campaignPath(context.campaign, '/party'));
    assert.deepEqual(
        dmParty.body.party.map((entry) => entry.id),
        ['players:arden', 'players:secret-hero']
    );
});
