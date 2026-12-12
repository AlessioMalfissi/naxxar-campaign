import { Router } from 'express';

import { buildAccountExport, deleteAccountData } from './account-data.js';
import { loadCampaignSummaries } from './campaigns.js';
import {
    EMAIL_CONFIRMATION_PURPOSE,
    consumeEmailConfirmation,
    createEmailConfirmation,
    emailConfirmationUrl,
    findEmailConfirmation
} from './email-confirmations.js';
import { HttpError } from './http-error.js';
import {
    clearSessionCookie,
    createSession,
    createSessionToken,
    getSessionToken,
    hashToken,
    noStore,
    requireAuth,
    revokeSession,
    revokeUserSessions,
    setSessionCookie
} from './sessions.js';
import {
    findUserByEmail,
    isValidDisplayName,
    isValidEmail,
    normalizeEmail,
    setDisplayName,
    setEmailVerified,
    setGoogleSub,
    setPasswordHash,
    toPublicUser,
    updateUser
} from './users.js';

export const PASSWORD_RESET_DURATION_MS = 60 * 60 * 1000;

const GENERIC_LOGIN_ERROR = 'Incorrect email or password.';
const GENERIC_GOOGLE_ERROR = 'Google sign-in failed.';
const UNVERIFIED_EMAIL_ERROR = 'Confirm your email before signing in. Check your inbox for the confirmation link.';

const readString = (value) => (typeof value === 'string' ? value.trim() : '');

const authPayload = async (user, { memberships, campaigns }) => ({
    user: toPublicUser(user),
    campaigns: await loadCampaignSummaries(user, { memberships, campaigns })
});

const startSession = async (res, sessions, user, { secure }) => {
    const { token } = await createSession(sessions, user._id);
    setSessionCookie(res, token, { secure });
};

const sendMailInBackground = (mailer, method, message) => {
    try {
        void Promise.resolve(mailer?.[method]?.(message)).catch((error) => {
            // Delivery problems must not reveal whether an account exists or roll back account state.
            console.error(`[auth] could not send ${method}`, error);
        });
    } catch (error) {
        console.error(`[auth] could not send ${method}`, error);
    }
};

const requirePasswordConfirmation = async ({ passwords, user, currentPassword }) => {
    if (typeof user.passwordHash !== 'string' || user.passwordHash === '') {
        // Google-only accounts can set their first password while signed in.
        return;
    }
    if (currentPassword === '' || !(await passwords.verify(user.passwordHash, currentPassword))) {
        throw new HttpError(401, 'Current password is incorrect.');
    }
};

export const createAuthRouter = ({
    users,
    sessions,
    passwordResets,
    emailConfirmations,
    passwords,
    google = null,
    mailer = null,
    memberships,
    campaigns,
    invites,
    entries,
    inventory,
    purses,
    combat,
    maps,
    mapImages,
    config,
    rateLimiters
}) => {
    const router = Router();
    router.use(noStore);

    router.post('/login', rateLimiters.login, async (req, res, next) => {
        try {
            const body = req.body ?? {};
            const email = readString(body.email);
            const password = typeof body.password === 'string' ? body.password : '';

            if (email === '' || password === '') {
                throw new HttpError(401, GENERIC_LOGIN_ERROR);
            }

            const user = await findUserByEmail(users, email);
            if (user === null || typeof user.passwordHash !== 'string' || user.passwordHash === '') {
                // Spend the same time as a real verification so timing does not reveal the account.
                await passwords.verifyDummy();
                throw new HttpError(401, GENERIC_LOGIN_ERROR);
            }

            const matches = await passwords.verify(user.passwordHash, password);
            if (!matches) {
                throw new HttpError(401, GENERIC_LOGIN_ERROR);
            }
            if (user.emailVerified === false) {
                throw new HttpError(403, UNVERIFIED_EMAIL_ERROR);
            }

            await startSession(res, sessions, user, { secure: config.cookieSecure });
            res.json(await authPayload(user, { memberships, campaigns }));
        } catch (error) {
            next(error);
        }
    });

    router.post('/google', rateLimiters.googleLogin, async (req, res, next) => {
        try {
            if (google === null || config.googleClientId === null) {
                throw new HttpError(503, 'Google sign-in is not configured.');
            }

            const credential = (req.body ?? {}).credential;
            if (typeof credential !== 'string' || credential === '') {
                throw new HttpError(401, GENERIC_GOOGLE_ERROR);
            }

            let payload;
            try {
                payload = await google.verify(credential);
            } catch {
                throw new HttpError(401, GENERIC_GOOGLE_ERROR);
            }
            if (!payload.emailVerified || !isValidEmail(payload.email)) {
                throw new HttpError(401, GENERIC_GOOGLE_ERROR);
            }

            let user = await users.findOne({ googleSub: payload.sub });
            if (user === null) {
                const byEmail = await findUserByEmail(users, payload.email);
                if (byEmail === null) {
                    // Login never creates accounts; registration happens only through an invite.
                    throw new HttpError(403, 'No account exists for this email. Ask your DM for an invite.');
                }
                if (byEmail.googleSub !== null && byEmail.googleSub !== payload.sub) {
                    throw new HttpError(409, 'This email is linked to another sign-in method.');
                }

                user = byEmail.googleSub === null ? await setGoogleSub(users, byEmail, payload.sub) : byEmail;
            }

            // Google has already proven ownership of the address, so it also confirms a pending signup.
            if (user.emailVerified === false) {
                user = await setEmailVerified(users, user, true);
            }

            await startSession(res, sessions, user, { secure: config.cookieSecure });
            res.json(await authPayload(user, { memberships, campaigns }));
        } catch (error) {
            next(error);
        }
    });

    router.post('/logout', async (req, res, next) => {
        try {
            await revokeSession(sessions, getSessionToken(req));
            clearSessionCookie(res, { secure: config.cookieSecure });
            res.json({ ok: true });
        } catch (error) {
            next(error);
        }
    });

    router.get('/me', async (req, res, next) => {
        try {
            if (req.auth === null || req.auth === undefined) {
                res.json({ user: null, campaigns: [] });
                return;
            }

            res.json(await authPayload(req.auth.user, { memberships, campaigns }));
        } catch (error) {
            next(error);
        }
    });

    router.get('/export', requireAuth, async (req, res, next) => {
        try {
            const data = await buildAccountExport(req.auth.user, {
                memberships,
                campaigns,
                invites,
                sessions
            });
            res.set('Content-Disposition', 'attachment; filename="lore-codex-account-export.json"');
            res.json(data);
        } catch (error) {
            next(error);
        }
    });

    router.delete('/account', requireAuth, async (req, res, next) => {
        try {
            const body = req.body ?? {};
            const confirmation = readString(body.confirmation);
            const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';

            if (confirmation !== 'DELETE') {
                throw new HttpError(400, 'Type DELETE to confirm account deletion.');
            }

            await requirePasswordConfirmation({ passwords, user: req.auth.user, currentPassword });
            await deleteAccountData(req.auth.user, {
                users,
                sessions,
                campaigns,
                memberships,
                invites,
                passwordResets,
                emailConfirmations,
                entries,
                inventory,
                purses,
                combat,
                maps,
                mapImages
            });
            clearSessionCookie(res, { secure: config.cookieSecure });
            res.json({ ok: true });
        } catch (error) {
            next(error);
        }
    });

    router.patch('/profile', requireAuth, async (req, res, next) => {
        try {
            const displayName = readString((req.body ?? {}).displayName);
            if (!isValidDisplayName(displayName)) {
                throw new HttpError(400, 'Display name must be 1-80 characters.');
            }

            const updated = await setDisplayName(users, req.auth.user, displayName);
            res.json({ user: toPublicUser(updated) });
        } catch (error) {
            next(error);
        }
    });

    router.post('/email-change', requireAuth, rateLimiters.passwordReset, async (req, res, next) => {
        try {
            const body = req.body ?? {};
            const email = readString(body.email);
            const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
            const user = req.auth.user;

            if (!isValidEmail(email)) {
                throw new HttpError(400, 'Enter a valid email address.');
            }
            if (normalizeEmail(email) === user.emailNormalized) {
                throw new HttpError(400, 'Enter a different email address.');
            }

            await requirePasswordConfirmation({ passwords, user, currentPassword });

            const existing = await findUserByEmail(users, email);
            if (existing !== null && existing._id !== user._id) {
                throw new HttpError(409, 'An account already exists for this email.');
            }

            const pendingEmail = email.trim();
            const updated = await updateUser(users, user, {
                pendingEmail,
                pendingEmailNormalized: normalizeEmail(email),
                pendingEmailRequestedAt: new Date().toISOString()
            });
            const { token } = await createEmailConfirmation(emailConfirmations, {
                userId: user._id,
                purpose: EMAIL_CONFIRMATION_PURPOSE.emailChange,
                email: pendingEmail,
                emailNormalized: normalizeEmail(email)
            });

            sendMailInBackground(mailer, 'sendEmailChangeConfirmation', {
                to: pendingEmail,
                confirmUrl: emailConfirmationUrl(config, token)
            });

            res.status(202).json({ user: toPublicUser(updated) });
        } catch (error) {
            next(error);
        }
    });

    router.post('/password-change', requireAuth, rateLimiters.passwordReset, async (req, res, next) => {
        try {
            const body = req.body ?? {};
            const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
            const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

            if (!passwords.isValidPassword(newPassword)) {
                throw new HttpError(400, 'Password must be 8-128 characters.');
            }

            await requirePasswordConfirmation({ passwords, user: req.auth.user, currentPassword });

            const updated = await setPasswordHash(users, req.auth.user, await passwords.hash(newPassword));
            await passwordResets.deleteMany({ userId: updated._id });
            // Changing a password invalidates every existing session, then the current browser gets a fresh one.
            await revokeUserSessions(sessions, updated._id);
            await startSession(res, sessions, updated, { secure: config.cookieSecure });

            res.json({ user: toPublicUser(updated) });
        } catch (error) {
            next(error);
        }
    });

    router.post('/confirm-email/resend', rateLimiters.emailConfirmation, async (req, res, next) => {
        try {
            const email = readString((req.body ?? {}).email);
            if (isValidEmail(email)) {
                const user = await findUserByEmail(users, email);
                if (user !== null && user.emailVerified === false) {
                    const { token } = await createEmailConfirmation(emailConfirmations, {
                        userId: user._id,
                        purpose: EMAIL_CONFIRMATION_PURPOSE.signup,
                        email: user.email,
                        emailNormalized: user.emailNormalized
                    });
                    sendMailInBackground(mailer, 'sendEmailConfirmation', {
                        to: user.email,
                        confirmUrl: emailConfirmationUrl(config, token)
                    });
                }
            }

            res.status(202).json({ ok: true });
        } catch (error) {
            next(error);
        }
    });

    router.post('/confirm-email', rateLimiters.emailConfirmation, async (req, res, next) => {
        try {
            const token = typeof (req.body ?? {}).token === 'string' ? req.body.token : '';
            const confirmation = await findEmailConfirmation(emailConfirmations, token);
            if (confirmation === null) {
                throw new HttpError(400, 'This confirmation link is invalid or has expired.');
            }
            if (!(await consumeEmailConfirmation(emailConfirmations, confirmation))) {
                throw new HttpError(400, 'This confirmation link is invalid or has expired.');
            }

            const user = await users.findOne({ _id: confirmation.userId });
            if (user === null) {
                throw new HttpError(400, 'This confirmation link is invalid or has expired.');
            }

            if (confirmation.purpose === EMAIL_CONFIRMATION_PURPOSE.signup) {
                await setEmailVerified(users, user, true);
                await emailConfirmations.deleteMany({ userId: user._id });
                res.json({ ok: true, purpose: confirmation.purpose, email: user.email });
                return;
            }

            if (confirmation.purpose === EMAIL_CONFIRMATION_PURPOSE.emailChange) {
                const existing = await findUserByEmail(users, confirmation.email);
                if (existing !== null && existing._id !== user._id) {
                    throw new HttpError(409, 'An account already exists for this email.');
                }

                const updated = await updateUser(users, user, {
                    email: confirmation.email,
                    emailNormalized: confirmation.emailNormalized,
                    emailVerified: true,
                    pendingEmail: null,
                    pendingEmailNormalized: null,
                    pendingEmailRequestedAt: null
                });
                await emailConfirmations.deleteMany({ userId: user._id });
                res.json({ ok: true, purpose: confirmation.purpose, email: updated.email });
                return;
            }

            throw new HttpError(400, 'This confirmation link is invalid or has expired.');
        } catch (error) {
            next(error);
        }
    });

    router.post('/forgot-password', rateLimiters.passwordReset, async (req, res, next) => {
        try {
            const email = readString((req.body ?? {}).email);
            if (isValidEmail(email)) {
                const user = await findUserByEmail(users, email);
                if (user !== null) {
                    const { token } = createSessionToken();
                    const now = new Date();
                    await passwordResets.insertOne({
                        _id: hashToken(token),
                        userId: user._id,
                        createdAt: now.toISOString(),
                        expiresAt: new Date(now.getTime() + PASSWORD_RESET_DURATION_MS).toISOString(),
                        usedAt: null
                    });

                    sendMailInBackground(mailer, 'sendPasswordReset', {
                        to: user.email,
                        resetUrl: `${config.appOrigin}/reset-password/${token}`
                    });
                }
            }

            res.status(202).json({ ok: true });
        } catch (error) {
            next(error);
        }
    });

    router.post('/reset-password', rateLimiters.passwordReset, async (req, res, next) => {
        try {
            const body = req.body ?? {};
            const token = typeof body.token === 'string' ? body.token : '';
            const password = typeof body.password === 'string' ? body.password : '';
            const tokenHash = hashToken(token);

            if (!passwords.isValidPassword(password)) {
                throw new HttpError(400, 'Password must be 8-128 characters.');
            }
            if (tokenHash === null) {
                throw new HttpError(400, 'This reset link is invalid or has expired.');
            }

            const reset = await passwordResets.findOne({ _id: tokenHash });
            if (reset === null || reset.usedAt !== null) {
                throw new HttpError(400, 'This reset link is invalid or has expired.');
            }
            if (typeof reset.expiresAt !== 'string' || Date.parse(reset.expiresAt) <= Date.now()) {
                throw new HttpError(400, 'This reset link is invalid or has expired.');
            }

            // Burn the token first; if the update fails the user requests a new link, which is safer
            // than leaving a reusable token behind.
            const consumed = await passwordResets.replaceOne(
                { _id: tokenHash, usedAt: null },
                { ...reset, usedAt: new Date().toISOString() },
                { upsert: false }
            );
            if ((consumed.matchedCount ?? 0) === 0) {
                throw new HttpError(400, 'This reset link is invalid or has expired.');
            }

            const user = await users.findOne({ _id: reset.userId });
            if (user === null) {
                throw new HttpError(400, 'This reset link is invalid or has expired.');
            }

            await setPasswordHash(users, user, await passwords.hash(password));
            await passwordResets.deleteMany({ userId: user._id });
            await revokeUserSessions(sessions, user._id);

            res.json({ ok: true });
        } catch (error) {
            next(error);
        }
    });

    return router;
};
