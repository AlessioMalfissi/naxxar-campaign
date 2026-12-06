import { randomUUID } from 'node:crypto';

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export const MAX_DISPLAY_NAME_LENGTH = 80;

export const normalizeEmail = (value) => (typeof value === 'string' ? value.trim().toLowerCase() : '');

export const isValidEmail = (value) => typeof value === 'string' && EMAIL_PATTERN.test(value.trim());

export const isValidDisplayName = (value) =>
    typeof value === 'string' && value.trim().length >= 1 && value.trim().length <= MAX_DISPLAY_NAME_LENGTH;

export const isEmailVerified = (user) => user.emailVerified !== false;

export const toPublicUser = (user) => ({
    id: user._id,
    email: user.email,
    displayName: user.displayName,
    emailVerified: isEmailVerified(user),
    hasPassword: typeof user.passwordHash === 'string' && user.passwordHash !== '',
    ...(typeof user.pendingEmail === 'string' && user.pendingEmail !== '' ? { pendingEmail: user.pendingEmail } : {}),
    // Omit the flag for normal accounts so existing auth payloads keep their shape.
    ...(user.isSuperAdmin === true ? { isSuperAdmin: true } : {})
});

export const findUserByEmail = (users, email) => users.findOne({ emailNormalized: normalizeEmail(email) });

export const findUserById = (users, id) => users.findOne({ _id: id });

export const createUser = async (
    users,
    {
        email,
        displayName,
        passwordHash = null,
        googleSub = null,
        emailVerified = true,
        privacyAcceptedAt = null,
        privacyPolicyVersion = null,
        now = new Date().toISOString()
    }
) => {
    const user = {
        _id: randomUUID(),
        email: email.trim(),
        emailNormalized: normalizeEmail(email),
        displayName: displayName.trim(),
        passwordHash,
        googleSub,
        emailVerified,
        privacyAcceptedAt,
        privacyPolicyVersion,
        createdAt: now,
        updatedAt: now
    };

    await users.insertOne(user);
    return user;
};

export const updateUser = async (users, user, changes) => {
    const updated = { ...user, ...changes, updatedAt: new Date().toISOString() };
    await users.replaceOne({ _id: user._id }, updated);
    return updated;
};

export const setGoogleSub = (users, user, googleSub) => updateUser(users, user, { googleSub });

export const setPasswordHash = (users, user, passwordHash) => updateUser(users, user, { passwordHash });

export const setDisplayName = (users, user, displayName) =>
    updateUser(users, user, { displayName: displayName.trim() });

export const setEmailVerified = (users, user, emailVerified = true) => updateUser(users, user, { emailVerified });
