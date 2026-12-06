import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';

import { hashToken } from '../src/sessions.js';
import { addCampaign, addUser, buildApp, login } from './helpers.mjs';

const setup = async () => {
    const sent = { passwordResets: [], signups: [], emailChanges: [] };
    const context = buildApp({
        services: {
            mailer: {
                sendPasswordReset: async (message) => sent.passwordResets.push(message),
                sendEmailConfirmation: async (message) => sent.signups.push(message),
                sendEmailChangeConfirmation: async (message) => sent.emailChanges.push(message)
            }
        }
    });
    const user = await addUser(context.users, { email: 'dm@example.com', password: 'password123' });
    await addCampaign(context.campaigns, context.memberships, { dm: user });
    const { agent } = await login(context.app);
    return { ...context, user, sent, agent };
};

const tokenFromUrl = (url, path) => {
    const match = new RegExp(`/${path}/([A-Za-z0-9_-]{43})`).exec(url);
    assert.notEqual(match, null);
    return match[1];
};

test('PATCH /api/auth/profile updates the display name for the signed-in user', async () => {
    const { agent, users, user } = await setup();

    const response = await agent.patch('/api/auth/profile').send({ displayName: '  New Name  ' });
    assert.equal(response.status, 200);
    assert.equal(response.body.user.displayName, 'New Name');
    assert.equal((await users.findOne({ _id: user._id })).displayName, 'New Name');
});

test('PATCH /api/auth/profile rejects blank names and anonymous requests', async () => {
    const { app, agent } = await setup();

    assert.equal((await agent.patch('/api/auth/profile').send({ displayName: '' })).status, 400);
    assert.equal((await request(app).patch('/api/auth/profile').send({ displayName: 'Nope' })).status, 401);
});

test('email change requires the current password and a fresh address', async () => {
    const { agent, sent } = await setup();

    const noPassword = await agent.post('/api/auth/email-change').send({ email: 'new@example.com' });
    assert.equal(noPassword.status, 401);

    const wrongPassword = await agent
        .post('/api/auth/email-change')
        .send({ email: 'new@example.com', currentPassword: 'wrong' });
    assert.equal(wrongPassword.status, 401);

    const sameEmail = await agent
        .post('/api/auth/email-change')
        .send({ email: 'DM@example.com', currentPassword: 'password123' });
    assert.equal(sameEmail.status, 400);

    assert.equal(sent.emailChanges.length, 0);
});

test('an email change stays pending until the new address is confirmed', async () => {
    const { app, agent, users, user, sent, emailConfirmations } = await setup();

    const requested = await agent
        .post('/api/auth/email-change')
        .send({ email: 'new@example.com', currentPassword: 'password123' });
    assert.equal(requested.status, 202);
    assert.equal(requested.body.user.email, 'dm@example.com');
    assert.equal(requested.body.user.pendingEmail, 'new@example.com');
    assert.equal(sent.emailChanges.length, 1);
    assert.equal(sent.emailChanges[0].to, 'new@example.com');

    const token = tokenFromUrl(sent.emailChanges[0].confirmUrl, 'confirm-email');
    const confirmation = await emailConfirmations.findOne({ _id: hashToken(token) });
    assert.equal(confirmation.purpose, 'email-change');
    assert.equal(confirmation.email, 'new@example.com');

    const confirmed = await request(app).post('/api/auth/confirm-email').send({ token });
    assert.equal(confirmed.status, 200);
    assert.equal(confirmed.body.purpose, 'email-change');
    assert.equal(confirmed.body.email, 'new@example.com');

    const updated = await users.findOne({ _id: user._id });
    assert.equal(updated.email, 'new@example.com');
    assert.equal(updated.emailNormalized, 'new@example.com');
    assert.equal(updated.pendingEmail, null);

    const oldLogin = await request(app)
        .post('/api/auth/login')
        .send({ email: 'dm@example.com', password: 'password123' });
    const newLogin = await request(app)
        .post('/api/auth/login')
        .send({ email: 'new@example.com', password: 'password123' });
    assert.equal(oldLogin.status, 401);
    assert.equal(newLogin.status, 200);
});

test('an email change cannot target another account', async () => {
    const { agent, users, sent } = await setup();
    await addUser(users, { email: 'taken@example.com', displayName: 'Taken' });

    const response = await agent
        .post('/api/auth/email-change')
        .send({ email: 'taken@example.com', currentPassword: 'password123' });
    assert.equal(response.status, 409);
    assert.equal(sent.emailChanges.length, 0);
});

test('a password change verifies the current password and issues a fresh session', async () => {
    const { app, agent, users, user, sessions } = await setup();
    assert.equal(sessions.dump().length, 1);

    const wrong = await agent
        .post('/api/auth/password-change')
        .send({ currentPassword: 'wrong', newPassword: 'brand-new-password' });
    assert.equal(wrong.status, 401);

    const changed = await agent
        .post('/api/auth/password-change')
        .send({ currentPassword: 'password123', newPassword: 'brand-new-password' });
    assert.equal(changed.status, 200);
    assert.equal((await users.findOne({ _id: user._id })).passwordHash, 'fake:brand-new-password');
    assert.equal(sessions.dump().length, 1);

    const me = await agent.get('/api/auth/me');
    assert.equal(me.status, 200);
    assert.equal(me.body.user.id, user._id);

    const oldLogin = await request(app)
        .post('/api/auth/login')
        .send({ email: 'dm@example.com', password: 'password123' });
    const newLogin = await request(app)
        .post('/api/auth/login')
        .send({ email: 'dm@example.com', password: 'brand-new-password' });
    assert.equal(oldLogin.status, 401);
    assert.equal(newLogin.status, 200);
});

test('a Google-only account can set its first password without a current one', async () => {
    const context = buildApp();
    const user = await addUser(context.users, {
        email: 'google@example.com',
        password: 'password123',
        googleSub: 'google-sub-1'
    });
    await addCampaign(context.campaigns, context.memberships, { dm: user });
    const { agent } = await login(context.app, { email: 'google@example.com', password: 'password123' });
    await context.users.replaceOne({ _id: user._id }, { ...user, passwordHash: null });

    const response = await agent.post('/api/auth/password-change').send({ newPassword: 'first-password' });
    assert.equal(response.status, 200);
    assert.equal((await context.users.findOne({ _id: user._id })).passwordHash, 'fake:first-password');
});

test('confirmation links are single-use and reject malformed tokens', async () => {
    const { app, agent, sent } = await setup();
    await agent.post('/api/auth/email-change').send({ email: 'new@example.com', currentPassword: 'password123' });
    const token = tokenFromUrl(sent.emailChanges[0].confirmUrl, 'confirm-email');

    assert.equal((await request(app).post('/api/auth/confirm-email').send({ token })).status, 200);
    assert.equal((await request(app).post('/api/auth/confirm-email').send({ token })).status, 400);
    assert.equal((await request(app).post('/api/auth/confirm-email').send({ token: 'nope' })).status, 400);
});

test('resend confirmation is generic and only emails unverified accounts', async () => {
    const { app, users, sent } = await setup();
    await addUser(users, {
        email: 'pending@example.com',
        displayName: 'Pending',
        emailVerified: false
    });

    const known = await request(app).post('/api/auth/confirm-email/resend').send({ email: 'pending@example.com' });
    const verified = await request(app).post('/api/auth/confirm-email/resend').send({ email: 'dm@example.com' });
    const unknown = await request(app).post('/api/auth/confirm-email/resend').send({ email: 'nobody@example.com' });

    assert.equal(known.status, 202);
    assert.equal(verified.status, 202);
    assert.equal(unknown.status, 202);
    assert.deepEqual(known.body, { ok: true });
    assert.equal(sent.signups.length, 1);
    assert.equal(sent.signups[0].to, 'pending@example.com');
});

test('resend confirmation responds before a slow email finishes', async () => {
    let release;
    const sending = new Promise((resolve) => {
        release = resolve;
    });
    const context = buildApp({
        services: { mailer: { sendEmailConfirmation: async () => sending } }
    });
    await addUser(context.users, {
        email: 'pending@example.com',
        displayName: 'Pending',
        emailVerified: false
    });

    let timer;
    const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('resend waited for the confirmation email')), 5000);
    });

    try {
        const response = await Promise.race([
            request(context.app).post('/api/auth/confirm-email/resend').send({ email: 'pending@example.com' }),
            timeout
        ]);

        assert.equal(response.status, 202);
        assert.deepEqual(response.body, { ok: true });
    } finally {
        clearTimeout(timer);
        release();
    }
});

test('GET /api/auth/export returns the signed-in account data without secrets', async () => {
    const context = buildApp();
    const user = await addUser(context.users, { email: 'dm@example.com', password: 'password123' });
    const player = await addUser(context.users, { email: 'player@example.com', displayName: 'Player One' });
    const campaign = await addCampaign(context.campaigns, context.memberships, {
        dm: user,
        players: [player]
    });
    await context.invites.insertOne({
        _id: 'invite-hash',
        campaignId: campaign._id,
        createdBy: user._id,
        createdAt: '2026-01-01T00:00:00.000Z',
        expiresAt: '2026-01-08T00:00:00.000Z',
        usedAt: null,
        usedBy: null
    });
    const { agent } = await login(context.app);

    const response = await agent.get('/api/auth/export');

    assert.equal(response.status, 200);
    assert.match(response.headers['content-disposition'], /lore-codex-account-export\.json/);
    assert.equal(response.body.account.id, user._id);
    assert.equal(response.body.account.email, 'dm@example.com');
    assert.equal('passwordHash' in response.body.account, false);
    assert.equal('googleSub' in response.body.account, false);
    assert.deepEqual(
        response.body.memberships.map((membership) => ({
            slug: membership.slug,
            role: membership.role
        })),
        [{ slug: 'naxxar', role: 'dm' }]
    );
    assert.equal(response.body.campaignsCreated[0].id, campaign._id);
    assert.equal(response.body.invitesCreated[0].campaignId, campaign._id);
    assert.equal(response.body.activeSessions.length, 1);
    assert.equal(JSON.stringify(response.body).includes('fake:password123'), false);
    assert.equal(JSON.stringify(response.body).includes('invite-hash'), false);
});

test('account export and deletion require a session', async () => {
    const { app } = await setup();

    assert.equal((await request(app).get('/api/auth/export')).status, 401);
    assert.equal((await request(app).delete('/api/auth/account').send({ confirmation: 'DELETE' })).status, 401);
});

test('account deletion requires confirmation and the current password', async () => {
    const { agent, users, user } = await setup();

    const missingConfirmation = await agent.delete('/api/auth/account').send({ currentPassword: 'password123' });
    assert.equal(missingConfirmation.status, 400);

    const wrongPassword = await agent
        .delete('/api/auth/account')
        .send({ confirmation: 'DELETE', currentPassword: 'wrong' });
    assert.equal(wrongPassword.status, 401);

    assert.notEqual(await users.findOne({ _id: user._id }), null);
});

test('the only DM must promote another member before deleting a shared campaign account', async () => {
    const context = buildApp();
    const dm = await addUser(context.users, { email: 'dm@example.com', password: 'password123' });
    const player = await addUser(context.users, { email: 'player@example.com', displayName: 'Player One' });
    const campaign = await addCampaign(context.campaigns, context.memberships, {
        dm,
        players: [player]
    });
    const { agent } = await login(context.app);

    const blocked = await agent
        .delete('/api/auth/account')
        .send({ confirmation: 'DELETE', currentPassword: 'password123' });
    assert.equal(blocked.status, 409);
    assert.match(blocked.body.error, /Promote another member/);
    assert.notEqual(await context.users.findOne({ _id: dm._id }), null);

    await context.memberships.replaceOne(
        { _id: `${campaign._id}:${player._id}` },
        {
            _id: `${campaign._id}:${player._id}`,
            campaignId: campaign._id,
            userId: player._id,
            role: 'dm',
            createdAt: new Date().toISOString()
        }
    );

    const deleted = await agent
        .delete('/api/auth/account')
        .send({ confirmation: 'DELETE', currentPassword: 'password123' });
    assert.equal(deleted.status, 200);
    assert.deepEqual(deleted.body, { ok: true });
    assert.equal(await context.users.findOne({ _id: dm._id }), null);
    assert.equal(await context.memberships.findOne({ userId: dm._id }), null);
    assert.equal(await context.sessions.findOne({ userId: dm._id }), null);
    assert.notEqual(await context.campaigns.findOne({ _id: campaign._id }), null);
    assert.equal((await context.campaigns.findOne({ _id: campaign._id })).createdBy, null);
});

test('deleting the only member removes the campaign and its content', async () => {
    const context = buildApp();
    const dm = await addUser(context.users, { email: 'dm@example.com', password: 'password123' });
    const campaign = await addCampaign(context.campaigns, context.memberships, { dm });
    const base = {
        campaignId: campaign._id,
        createdAt: new Date().toISOString()
    };
    await context.entries.insertOne({ ...base, _id: `${campaign._id}:npcs:test`, section: 'npcs', slug: 'test' });
    await context.inventory.insertOne({ ...base, _id: 'item-1', name: 'Potion' });
    await context.purses.insertOne({ ...base, _id: 'purse-1', name: 'Party' });
    await context.combat.insertOne({ ...base, _id: `${campaign._id}:current`, round: 0 });
    const { agent } = await login(context.app);

    const response = await agent
        .delete('/api/auth/account')
        .send({ confirmation: 'DELETE', currentPassword: 'password123' });

    assert.equal(response.status, 200);
    assert.equal(await context.campaigns.findOne({ _id: campaign._id }), null);
    assert.equal(await context.entries.findOne({ campaignId: campaign._id }), null);
    assert.equal(await context.inventory.findOne({ campaignId: campaign._id }), null);
    assert.equal(await context.purses.findOne({ campaignId: campaign._id }), null);
    assert.equal(await context.combat.findOne({ campaignId: campaign._id }), null);
    assert.equal(await context.users.findOne({ _id: dm._id }), null);
});

test('a Google-only account can delete itself with the typed confirmation', async () => {
    const context = buildApp();
    const user = await addUser(context.users, {
        email: 'google@example.com',
        password: 'password123',
        googleSub: 'google-sub-1'
    });
    await addCampaign(context.campaigns, context.memberships, { dm: user });
    const { agent } = await login(context.app, { email: 'google@example.com' });
    await context.users.replaceOne({ _id: user._id }, { ...user, passwordHash: null });

    const response = await agent.delete('/api/auth/account').send({ confirmation: 'DELETE' });

    assert.equal(response.status, 200);
    assert.equal(await context.users.findOne({ _id: user._id }), null);
});
