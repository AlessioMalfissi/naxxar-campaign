import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';

import { addCampaign, addMember, addUser, buildApp, campaignPath } from './helpers.mjs';

const buildFixture = async () => {
    const context = buildApp();
    const dm = await addUser(context.users, { email: 'dm@example.com', displayName: 'Dungeon Master' });
    const player = await addUser(context.users, { email: 'player@example.com', displayName: 'Player One' });
    const campaign = await addCampaign(context.campaigns, context.memberships, { dm, players: [player] });
    const otherDm = await addUser(context.users, { email: 'other@example.com', displayName: 'Other DM' });
    const otherPlayer = await addUser(context.users, { email: 'otherplayer@example.com', displayName: 'Other' });
    const otherCampaign = await addCampaign(context.campaigns, context.memberships, {
        slug: 'other',
        name: 'Other',
        dm: otherDm,
        players: [otherPlayer]
    });

    return { ...context, dm, player, campaign, otherCampaign };
};

const loginAs = async (app, email) => {
    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({ email, password: 'password123' });
    return agent;
};

const byName = (members, name) => members.find((member) => member.displayName === name);

test('the DM sees only their own email address', async () => {
    const { app, campaign } = await buildFixture();
    const agent = await loginAs(app, 'dm@example.com');

    const response = await agent.get(campaignPath(campaign, '/members'));
    assert.equal(response.status, 200);
    assert.equal(response.body.members.length, 2);
    assert.deepEqual(
        response.body.members.map((member) => member.displayName),
        ['Dungeon Master', 'Player One']
    );
    assert.equal(byName(response.body.members, 'Dungeon Master').email, 'dm@example.com');
    assert.equal('email' in byName(response.body.members, 'Player One'), false);
});

test('players see only their own email address', async () => {
    const { app, campaign } = await buildFixture();
    const agent = await loginAs(app, 'player@example.com');

    const response = await agent.get(campaignPath(campaign, '/members'));
    assert.equal(response.status, 200);
    assert.equal(response.body.members.length, 2);
    assert.equal(byName(response.body.members, 'Player One').email, 'player@example.com');
    assert.equal('email' in byName(response.body.members, 'Dungeon Master'), false);
});

test('a super admin sees every email address', async () => {
    const { app, users, campaign } = await buildFixture();
    await addUser(users, {
        email: 'admin@example.com',
        displayName: 'Super Admin',
        isSuperAdmin: true
    });
    const agent = await loginAs(app, 'admin@example.com');

    const response = await agent.get(campaignPath(campaign, '/members'));
    assert.equal(response.status, 200);
    assert.ok(response.body.members.every((member) => typeof member.email === 'string'));
});

test('a super admin is tagged for support and their role cannot be changed', async () => {
    const { app, users, memberships, campaign } = await buildFixture();
    const admin = await addUser(users, {
        email: 'admin@example.com',
        displayName: 'Super Admin',
        isSuperAdmin: true
    });
    await addMember(memberships, campaign, admin, 'dm');
    const agent = await loginAs(app, 'dm@example.com');

    const roster = await agent.get(campaignPath(campaign, '/members'));
    assert.equal(roster.status, 200);
    assert.equal(byName(roster.body.members, 'Super Admin').isSuperAdmin, true);
    assert.equal('isSuperAdmin' in byName(roster.body.members, 'Player One'), false);

    const response = await agent.patch(campaignPath(campaign, `/members/${admin._id}`)).send({ role: 'player' });
    assert.equal(response.status, 403);
});

test('members are isolated per campaign', async () => {
    const { app, otherCampaign } = await buildFixture();
    const agent = await loginAs(app, 'other@example.com');

    const response = await agent.get(campaignPath(otherCampaign, '/members'));
    assert.deepEqual(
        response.body.members.map((member) => member.displayName),
        ['Other', 'Other DM']
    );
});

test('the DM can promote a player to DM and demote them again', async () => {
    const { app, campaign, player, memberships } = await buildFixture();
    const agent = await loginAs(app, 'dm@example.com');
    const base = campaignPath(campaign, `/members/${player._id}`);

    const promoted = await agent.patch(base).send({ role: 'dm' });
    assert.equal(promoted.status, 200);
    assert.equal(promoted.body.member.role, 'dm');
    assert.equal('email' in promoted.body.member, false);
    assert.equal((await memberships.findOne({ _id: `${campaign._id}:${player._id}` })).role, 'dm');

    const demoted = await agent.patch(base).send({ role: 'player' });
    assert.equal(demoted.status, 200);
    assert.equal(demoted.body.member.role, 'player');
});

test('the DM can promote a player to Player+ and back', async () => {
    const { app, campaign, player, memberships } = await buildFixture();
    const agent = await loginAs(app, 'dm@example.com');
    const base = campaignPath(campaign, `/members/${player._id}`);

    const promoted = await agent.patch(base).send({ role: 'player-plus' });
    assert.equal(promoted.status, 200);
    assert.equal(promoted.body.member.role, 'player-plus');
    assert.equal((await memberships.findOne({ _id: `${campaign._id}:${player._id}` })).role, 'player-plus');

    const demoted = await agent.patch(base).send({ role: 'player' });
    assert.equal(demoted.status, 200);
    assert.equal(demoted.body.member.role, 'player');
});

test('players cannot change member roles', async () => {
    const { app, campaign, dm } = await buildFixture();
    const agent = await loginAs(app, 'player@example.com');

    const response = await agent.patch(campaignPath(campaign, `/members/${dm._id}`)).send({ role: 'player' });
    assert.equal(response.status, 403);
});

test('a DM cannot change their own role or send an invalid role', async () => {
    const { app, campaign, dm, player } = await buildFixture();
    const agent = await loginAs(app, 'dm@example.com');

    const self = await agent.patch(campaignPath(campaign, `/members/${dm._id}`)).send({ role: 'player' });
    assert.equal(self.status, 400);

    const invalid = await agent.patch(campaignPath(campaign, `/members/${player._id}`)).send({ role: 'owner' });
    assert.equal(invalid.status, 400);
});

test('changing an unknown member is a 404', async () => {
    const { app, campaign } = await buildFixture();
    const agent = await loginAs(app, 'dm@example.com');

    const response = await agent.patch(campaignPath(campaign, '/members/missing')).send({ role: 'dm' });
    assert.equal(response.status, 404);
});

test('a super admin can change roles in a campaign they have not joined', async () => {
    const context = await buildFixture();
    await addUser(context.users, {
        email: 'admin@example.com',
        displayName: 'Super Admin',
        isSuperAdmin: true
    });
    const agent = await loginAs(context.app, 'admin@example.com');

    const response = await agent
        .patch(campaignPath(context.campaign, `/members/${context.player._id}`))
        .send({ role: 'dm' });
    assert.equal(response.status, 200);
    assert.equal(response.body.member.email, 'player@example.com');
});
