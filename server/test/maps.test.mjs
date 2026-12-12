import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';

import { addCampaign, addMember, addUser, buildApp, campaignPath, makeEntry } from './helpers.mjs';

const imageDataUrl = (content = 'map') => `data:image/png;base64,${Buffer.from(content).toString('base64')}`;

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

    await context.entries.insertOne(makeEntry(campaign._id, 'places', 'ashfall-city'));
    await context.entries.insertOne(makeEntry(campaign._id, 'npcs', 'vaelith-corrun'));

    return { ...context, dm, player, playerPlus, campaign, other };
};

const loginAs = async (app, email) => {
    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({ email, password: 'password123' });
    return agent;
};

const mapDoc = (campaignId, overrides = {}) => ({
    _id: 'map-1',
    campaignId,
    name: 'Ashfall',
    imageUpdatedAt: null,
    pins: [],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides
});

const pinDoc = (overrides = {}) => ({
    id: 'pin-1',
    x: 25,
    y: 60,
    label: 'The Weighhouse',
    entryId: null,
    color: null,
    ...overrides
});

test('GET lists only this campaign’s maps, sorted by name, without campaignId', async () => {
    const context = await buildFixture();
    await context.maps.insertOne(mapDoc(context.campaign._id, { _id: 'map-b', name: 'Zebra' }));
    await context.maps.insertOne(mapDoc(context.campaign._id, { _id: 'map-a', name: 'Ashfall' }));
    await context.maps.insertOne(mapDoc(context.other._id, { _id: 'map-c', name: 'Other map' }));
    const agent = await loginAs(context.app, 'dm@example.com');

    const response = await agent.get(campaignPath(context.campaign, '/maps'));

    assert.equal(response.status, 200);
    assert.deepEqual(
        response.body.map((map) => map.name),
        ['Ashfall', 'Zebra']
    );
    assert.equal('campaignId' in response.body[0], false);
    assert.equal('createdAt' in response.body[0], false);
});

test('maps require a session and a campaign membership', async () => {
    const context = await buildFixture();
    const anonymous = await request(context.app).get(campaignPath(context.campaign, '/maps'));
    assert.equal(anonymous.status, 401);

    await addUser(context.users, { email: 'outsider@example.com' });
    const outsider = await loginAs(context.app, 'outsider@example.com');
    assert.equal((await outsider.get(campaignPath(context.campaign, '/maps'))).status, 404);
});

test('POST creates a map scoped to the campaign with no pins and no image', async () => {
    const context = await buildFixture();
    const agent = await loginAs(context.app, 'dm@example.com');

    const response = await agent.post(campaignPath(context.campaign, '/maps')).send({ name: '  The Weighhouse  ' });

    assert.equal(response.status, 201);
    assert.equal(response.body.name, 'The Weighhouse');
    assert.deepEqual(response.body.pins, []);
    assert.equal(response.body.imageUpdatedAt, null);
    assert.match(response.body.updatedAt, /^\d{4}-\d{2}-\d{2}T/);
    assert.equal('campaignId' in response.body, false);

    const stored = await context.maps.findOne({ _id: response.body.id });
    assert.equal(stored.campaignId, context.campaign._id);
});

test('POST rejects a blank name and an overlong name', async () => {
    const context = await buildFixture();
    const agent = await loginAs(context.app, 'dm@example.com');

    assert.equal((await agent.post(campaignPath(context.campaign, '/maps')).send({ name: '   ' })).status, 400);
    assert.equal(
        (await agent.post(campaignPath(context.campaign, '/maps')).send({ name: 'x'.repeat(81) })).status,
        400
    );
});

test('PATCH renames a map and 404s across campaigns', async () => {
    const context = await buildFixture();
    await context.maps.insertOne(mapDoc(context.campaign._id));
    await context.maps.insertOne(mapDoc(context.other._id, { _id: 'other-map', name: 'Other' }));
    const agent = await loginAs(context.app, 'dm@example.com');

    const renamed = await agent.patch(campaignPath(context.campaign, '/maps/map-1')).send({ name: 'Old Ashfall' });
    assert.equal(renamed.status, 200);
    assert.equal(renamed.body.name, 'Old Ashfall');

    const crossCampaign = await agent.patch(campaignPath(context.campaign, '/maps/other-map')).send({ name: 'Nope' });
    assert.equal(crossCampaign.status, 404);
    assert.equal((await context.maps.findOne({ _id: 'other-map' })).name, 'Other');
});

test('PATCH rejects a blank name', async () => {
    const context = await buildFixture();
    await context.maps.insertOne(mapDoc(context.campaign._id));
    const agent = await loginAs(context.app, 'dm@example.com');

    const response = await agent.patch(campaignPath(context.campaign, '/maps/map-1')).send({ name: '  ' });

    assert.equal(response.status, 400);
    assert.equal((await context.maps.findOne({ _id: 'map-1' })).name, 'Ashfall');
});

test('DELETE removes the map and its image, and is idempotent', async () => {
    const context = await buildFixture();
    await context.maps.insertOne(mapDoc(context.campaign._id));
    await context.mapImages.insertOne({
        _id: 'map-1',
        campaignId: context.campaign._id,
        contentType: 'image/png',
        data: Buffer.from('map').toString('base64'),
        updatedAt: '2026-12-01T00:00:00.000Z'
    });
    await context.maps.insertOne(mapDoc(context.other._id, { _id: 'other-map' }));
    const agent = await loginAs(context.app, 'dm@example.com');

    const response = await agent.delete(campaignPath(context.campaign, '/maps/map-1'));
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { id: 'map-1' });
    assert.equal(await context.maps.findOne({ _id: 'map-1' }), null);
    assert.equal(await context.mapImages.findOne({ _id: 'map-1' }), null);
    assert.notEqual(await context.maps.findOne({ _id: 'other-map' }), null);

    assert.equal((await agent.delete(campaignPath(context.campaign, '/maps/missing'))).status, 200);
});

test('a map image can be uploaded, read and removed', async () => {
    const context = await buildFixture();
    await context.maps.insertOne(mapDoc(context.campaign._id));
    const agent = await loginAs(context.app, 'dm@example.com');
    const base = campaignPath(context.campaign, '/maps/map-1');

    const uploaded = await agent.put(`${base}/image`).send({ image: imageDataUrl('ashfall-map') });
    assert.equal(uploaded.status, 200);
    assert.match(uploaded.body.imageUpdatedAt, /^\d{4}-\d{2}-\d{2}T/);
    assert.equal(uploaded.body.pins.length, 0);

    const storedImage = await context.mapImages.findOne({ _id: 'map-1' });
    assert.equal(storedImage.contentType, 'image/png');
    assert.equal(storedImage.campaignId, context.campaign._id);

    const image = await agent.get(`${base}/image`);
    assert.equal(image.status, 200);
    assert.equal(image.headers['content-type'], 'image/png');
    assert.equal(image.headers['cache-control'], 'private, no-store');
    assert.deepEqual(image.body, Buffer.from('ashfall-map'));

    const removed = await agent.delete(`${base}/image`);
    assert.equal(removed.status, 200);
    assert.equal(removed.body.imageUpdatedAt, null);
    assert.equal((await context.maps.findOne({ _id: 'map-1' })).imageUpdatedAt, null);
    assert.equal((await agent.get(`${base}/image`)).status, 404);
});

test('map images reject unsupported types, empty payloads and oversized files', async () => {
    const context = await buildFixture();
    await context.maps.insertOne(mapDoc(context.campaign._id));
    const agent = await loginAs(context.app, 'dm@example.com');
    const base = campaignPath(context.campaign, '/maps/map-1/image');

    const svg = `data:image/svg+xml;base64,${Buffer.from('<svg/>').toString('base64')}`;
    assert.equal((await agent.put(base).send({ image: svg })).status, 400);
    assert.equal((await agent.put(base).send({ image: 'not-a-data-url' })).status, 400);
    assert.equal((await agent.put(base).send({})).status, 400);

    const oversized = `data:image/png;base64,${Buffer.alloc(12 * 1024 * 1024 + 1).toString('base64')}`;
    assert.equal((await agent.put(base).send({ image: oversized })).status, 413);
});

test('a map image upload can carry a separate card thumbnail', async () => {
    const context = await buildFixture();
    await context.maps.insertOne(mapDoc(context.campaign._id));
    const agent = await loginAs(context.app, 'dm@example.com');
    const base = campaignPath(context.campaign, '/maps/map-1');

    const uploaded = await agent.put(`${base}/image`).send({
        image: imageDataUrl('full-size-map'),
        thumbnail: imageDataUrl('tiny-map')
    });

    assert.equal(uploaded.status, 200);
    assert.match(uploaded.body.thumbnailUpdatedAt, /^\d{4}-\d{2}-\d{2}T/);

    const stored = await context.mapImages.findOne({ _id: 'map-1' });
    assert.equal(stored.thumbnailContentType, 'image/png');

    const thumbnail = await agent.get(`${base}/thumbnail`);
    assert.equal(thumbnail.status, 200);
    assert.equal(thumbnail.headers['cache-control'], 'private, no-store');
    assert.deepEqual(thumbnail.body, Buffer.from('tiny-map'));

    const image = await agent.get(`${base}/image`);
    assert.deepEqual(image.body, Buffer.from('full-size-map'));
});

test('without a thumbnail the full image is served as the card thumbnail', async () => {
    const context = await buildFixture();
    await context.maps.insertOne(mapDoc(context.campaign._id));
    const agent = await loginAs(context.app, 'dm@example.com');
    const base = campaignPath(context.campaign, '/maps/map-1');

    await agent.put(`${base}/image`).send({ image: imageDataUrl('solo-map') });

    const thumbnail = await agent.get(`${base}/thumbnail`);
    assert.equal(thumbnail.status, 200);
    assert.deepEqual(thumbnail.body, Buffer.from('solo-map'));

    assert.equal((await agent.get(campaignPath(context.campaign, '/maps/no-image/thumbnail'))).status, 404);
});

test('a thumbnail larger than 512 KB is rejected', async () => {
    const context = await buildFixture();
    await context.maps.insertOne(mapDoc(context.campaign._id));
    const agent = await loginAs(context.app, 'dm@example.com');

    const response = await agent.put(campaignPath(context.campaign, '/maps/map-1/image')).send({
        image: imageDataUrl(),
        thumbnail: `data:image/webp;base64,${Buffer.alloc(512 * 1024 + 1).toString('base64')}`
    });

    assert.equal(response.status, 413);
    assert.equal(await context.mapImages.findOne({ _id: 'map-1' }), null);
});

test('POST and PATCH carry a short description for the map cards', async () => {
    const context = await buildFixture();
    const agent = await loginAs(context.app, 'dm@example.com');

    const created = await agent
        .post(campaignPath(context.campaign, '/maps'))
        .send({ name: 'Ashfall', description: '  The city and its ash road.  ' });
    assert.equal(created.status, 201);
    assert.equal(created.body.description, 'The city and its ash road.');

    const patched = await agent
        .patch(campaignPath(context.campaign, `/maps/${created.body.id}`))
        .send({ description: 'Rebuilt after the fire.' });
    assert.equal(patched.status, 200);
    assert.equal(patched.body.description, 'Rebuilt after the fire.');
    assert.equal(patched.body.name, 'Ashfall');

    const tooLong = await agent
        .post(campaignPath(context.campaign, '/maps'))
        .send({ name: 'Long', description: 'x'.repeat(281) });
    assert.equal(tooLong.status, 400);
});

test('an image upload on a missing map or cross-campaign map is a 404', async () => {
    const context = await buildFixture();
    await context.maps.insertOne(mapDoc(context.other._id, { _id: 'other-map' }));
    const agent = await loginAs(context.app, 'dm@example.com');

    assert.equal(
        (await agent.put(campaignPath(context.campaign, '/maps/missing/image')).send({ image: imageDataUrl() })).status,
        404
    );
    assert.equal(
        (await agent.put(campaignPath(context.campaign, '/maps/other-map/image')).send({ image: imageDataUrl() }))
            .status,
        404
    );
});

test('POST adds a pin with validated coordinates, label, entry link and colour', async () => {
    const context = await buildFixture();
    await context.maps.insertOne(mapDoc(context.campaign._id));
    const agent = await loginAs(context.app, 'dm@example.com');

    const response = await agent.post(campaignPath(context.campaign, '/maps/map-1/pins')).send({
        x: 12.5,
        y: 88,
        label: '  The Choirstep  ',
        entryId: 'npcs:vaelith-corrun',
        color: '#AABBCC'
    });

    assert.equal(response.status, 201);
    assert.equal(response.body.x, 12.5);
    assert.equal(response.body.y, 88);
    assert.equal(response.body.label, 'The Choirstep');
    assert.equal(response.body.entryId, 'npcs:vaelith-corrun');
    assert.equal(response.body.color, '#AABBCC');
    assert.match(response.body.id, /^[0-9a-f-]{36}$/);

    const stored = await context.maps.findOne({ _id: 'map-1' });
    assert.equal(stored.pins.length, 1);
    assert.equal(stored.pins[0].label, 'The Choirstep');
});

test('POST accepts the 0 and 100 boundaries and defaults an unknown optional entry', async () => {
    const context = await buildFixture();
    await context.maps.insertOne(mapDoc(context.campaign._id));
    const agent = await loginAs(context.app, 'dm@example.com');

    const corner = await agent
        .post(campaignPath(context.campaign, '/maps/map-1/pins'))
        .send({ x: 0, y: 100, label: 'Corner' });
    assert.equal(corner.status, 201);
    assert.equal(corner.body.entryId, null);
    assert.equal(corner.body.color, null);

    const badEntry = await agent
        .post(campaignPath(context.campaign, '/maps/map-1/pins'))
        .send({ x: 50, y: 50, label: 'Nowhere', entryId: 'places:not-real' });
    assert.equal(badEntry.status, 400);
});

test('POST rejects invalid pin coordinates, blank labels and malformed entry links', async () => {
    const context = await buildFixture();
    await context.maps.insertOne(mapDoc(context.campaign._id));
    const agent = await loginAs(context.app, 'dm@example.com');
    const url = campaignPath(context.campaign, '/maps/map-1/pins');

    for (const payload of [
        { x: -1, y: 50, label: 'A' },
        { x: 50, y: 101, label: 'A' },
        { x: 'abc', y: 50, label: 'A' },
        { x: null, y: 50, label: 'A' },
        { x: 50, y: 50, label: '   ' },
        { x: 50, y: 50, label: 'x'.repeat(121) },
        { x: 50, y: 50, label: 'A', entryId: 'not-an-entry-id' }
    ]) {
        assert.equal((await agent.post(url).send(payload)).status, 400, JSON.stringify(payload));
    }

    assert.equal((await context.maps.findOne({ _id: 'map-1' })).pins.length, 0);
});

test('PATCH updates a pin and 404s for a missing pin or map', async () => {
    const context = await buildFixture();
    await context.maps.insertOne(mapDoc(context.campaign._id, { pins: [pinDoc()] }));
    await context.maps.insertOne(mapDoc(context.other._id, { _id: 'other-map', pins: [pinDoc({ id: 'other-pin' })] }));
    const agent = await loginAs(context.app, 'dm@example.com');

    const updated = await agent
        .patch(campaignPath(context.campaign, '/maps/map-1/pins/pin-1'))
        .send({ x: 40, y: 30, label: 'The Choirstep', color: '#6b2b2b' });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.x, 40);
    assert.equal(updated.body.label, 'The Choirstep');
    assert.equal(updated.body.color, '#6b2b2b');

    assert.equal(
        (await agent.patch(campaignPath(context.campaign, '/maps/map-1/pins/missing')).send({ x: 1 })).status,
        404
    );
    assert.equal(
        (await agent.patch(campaignPath(context.campaign, '/maps/missing/pins/pin-1')).send({ x: 1 })).status,
        404
    );
    assert.equal(
        (await agent.patch(campaignPath(context.campaign, '/maps/other-map/pins/other-pin')).send({ x: 1 })).status,
        404
    );
});

test('PATCH keeps existing values when a pin update omits fields and clears an entry with null', async () => {
    const context = await buildFixture();
    await context.maps.insertOne(
        mapDoc(context.campaign._id, { pins: [pinDoc({ entryId: 'npcs:vaelith-corrun', color: '#123456' })] })
    );
    const agent = await loginAs(context.app, 'dm@example.com');

    const partial = await agent
        .patch(campaignPath(context.campaign, '/maps/map-1/pins/pin-1'))
        .send({ label: 'Renamed' });
    assert.equal(partial.body.x, 25);
    assert.equal(partial.body.y, 60);
    assert.equal(partial.body.entryId, 'npcs:vaelith-corrun');
    assert.equal(partial.body.color, '#123456');

    const cleared = await agent
        .patch(campaignPath(context.campaign, '/maps/map-1/pins/pin-1'))
        .send({ entryId: null, color: 'not-a-colour' });
    assert.equal(cleared.body.entryId, null);
    assert.equal(cleared.body.color, null);
});

test('DELETE removes a pin and is idempotent', async () => {
    const context = await buildFixture();
    await context.maps.insertOne(mapDoc(context.campaign._id, { pins: [pinDoc()] }));
    const agent = await loginAs(context.app, 'dm@example.com');

    const removed = await agent.delete(campaignPath(context.campaign, '/maps/map-1/pins/pin-1'));
    assert.equal(removed.status, 200);
    assert.deepEqual(removed.body, { id: 'pin-1' });
    assert.equal((await context.maps.findOne({ _id: 'map-1' })).pins.length, 0);

    assert.equal((await agent.delete(campaignPath(context.campaign, '/maps/map-1/pins/pin-1'))).status, 200);
});

test('a player can read maps and images but cannot write them', async () => {
    const context = await buildFixture();
    await context.maps.insertOne(mapDoc(context.campaign._id, { pins: [pinDoc()] }));
    const agent = await loginAs(context.app, 'player@example.com');

    assert.equal((await agent.get(campaignPath(context.campaign, '/maps'))).status, 200);
    assert.equal((await agent.get(campaignPath(context.campaign, '/maps/map-1'))).status, 200);

    assert.equal((await agent.post(campaignPath(context.campaign, '/maps')).send({ name: 'Mine' })).status, 403);
    assert.equal((await agent.patch(campaignPath(context.campaign, '/maps/map-1')).send({ name: 'Nope' })).status, 403);
    assert.equal((await agent.delete(campaignPath(context.campaign, '/maps/map-1'))).status, 403);
    assert.equal(
        (await agent.put(campaignPath(context.campaign, '/maps/map-1/image')).send({ image: imageDataUrl() })).status,
        403
    );
    assert.equal(
        (await agent.post(campaignPath(context.campaign, '/maps/map-1/pins')).send({ x: 1, y: 1, label: 'A' })).status,
        403
    );
    assert.equal(
        (await agent.patch(campaignPath(context.campaign, '/maps/map-1/pins/pin-1')).send({ x: 2 })).status,
        403
    );
    assert.equal((await agent.delete(campaignPath(context.campaign, '/maps/map-1/pins/pin-1'))).status, 403);
});

test('a Player+ can create maps and manage pins and images', async () => {
    const context = await buildFixture();
    const agent = await loginAs(context.app, 'playerplus@example.com');

    const created = await agent.post(campaignPath(context.campaign, '/maps')).send({ name: 'Cinderrow' });
    assert.equal(created.status, 201);
    const base = campaignPath(context.campaign, `/maps/${created.body.id}`);

    const pin = await agent.post(`${base}/pins`).send({ x: 10, y: 20, label: 'Safehouse' });
    assert.equal(pin.status, 201);

    const patched = await agent.patch(`${base}/pins/${pin.body.id}`).send({ label: 'Old safehouse' });
    assert.equal(patched.status, 200);
    assert.equal(patched.body.label, 'Old safehouse');

    assert.equal((await agent.put(`${base}/image`).send({ image: imageDataUrl() })).status, 200);
    assert.equal((await agent.delete(`${base}/image`)).status, 200);
    assert.equal((await agent.delete(`${base}/pins/${pin.body.id}`)).status, 200);
    assert.equal((await agent.delete(base)).status, 200);
});

test('GET a single map 404s for a missing or cross-campaign map', async () => {
    const context = await buildFixture();
    await context.maps.insertOne(mapDoc(context.other._id, { _id: 'other-map' }));
    const agent = await loginAs(context.app, 'dm@example.com');

    assert.equal((await agent.get(campaignPath(context.campaign, '/maps/missing'))).status, 404);
    assert.equal((await agent.get(campaignPath(context.campaign, '/maps/other-map'))).status, 404);
});
