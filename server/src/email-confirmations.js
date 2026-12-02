import { createSessionToken, hashToken } from './sessions.js';

export const EMAIL_CONFIRMATION_DURATION_MS = 24 * 60 * 60 * 1000;

export const EMAIL_CONFIRMATION_PURPOSE = {
    signup: 'signup',
    emailChange: 'email-change'
};

export const emailConfirmationUrl = (config, token) => `${config.appOrigin}/confirm-email/${token}`;

// Only one live confirmation per purpose is useful; creating a new link invalidates the old one.
export const createEmailConfirmation = async (
    emailConfirmations,
    { userId, purpose, email, emailNormalized, now = new Date() }
) => {
    await emailConfirmations.deleteMany({ userId, purpose });

    const { token, tokenHash } = createSessionToken();
    const confirmation = {
        _id: tokenHash,
        userId,
        purpose,
        email: email.trim(),
        emailNormalized,
        createdAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + EMAIL_CONFIRMATION_DURATION_MS).toISOString(),
        usedAt: null
    };

    await emailConfirmations.insertOne(confirmation);
    return { token, confirmation };
};

export const findEmailConfirmation = async (emailConfirmations, token) => {
    const tokenHash = hashToken(token);
    if (tokenHash === null) {
        return null;
    }

    const confirmation = await emailConfirmations.findOne({ _id: tokenHash });
    if (confirmation === null || confirmation.usedAt !== null) {
        return null;
    }
    if (typeof confirmation.expiresAt !== 'string' || Date.parse(confirmation.expiresAt) <= Date.now()) {
        return null;
    }

    return confirmation;
};

export const consumeEmailConfirmation = async (emailConfirmations, confirmation) => {
    const result = await emailConfirmations.replaceOne(
        { _id: confirmation._id, usedAt: null },
        { ...confirmation, usedAt: new Date().toISOString() },
        { upsert: false }
    );

    return (result.matchedCount ?? 0) > 0;
};
