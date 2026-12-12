import express from 'express';
import { join, resolve } from 'node:path';

import { createAuthRouter } from './auth.js';
import { createCampaignsRouter, createCampaignRouter } from './campaigns.js';
import { HttpError } from './http-error.js';
import { createInvitesRouter } from './invites.js';
import { passThroughRateLimiters } from './rate-limit.js';
import { loadSession, originCheck, requireAuth } from './sessions.js';

export const createApp = (
    {
        users,
        sessions,
        campaigns,
        memberships,
        invites,
        passwordResets,
        emailConfirmations,
        entries,
        entryImages,
        inventory,
        purses,
        combat,
        maps,
        mapImages
    },
    { config, passwords, google = null, mailer = null, combatLive = null, rateLimiters = passThroughRateLimiters } = {}
) => {
    if (config === undefined || config === null || typeof config.appOrigin !== 'string') {
        throw new Error('createApp requires a config with an appOrigin.');
    }
    if (passwords === undefined || passwords === null) {
        throw new Error('createApp requires a password service.');
    }

    const app = express();

    if (config.trustProxy) {
        app.set('trust proxy', config.trustProxy);
    }

    // Entry images travel as data URLs inside JSON, so the body limit is larger than the default.
    app.use(express.json({ limit: '16mb' }));
    app.use(originCheck(config.appOrigin));
    app.use(loadSession({ sessions, users }));

    app.get('/api/config', (req, res) => {
        res.set('Cache-Control', 'no-store');
        res.json({
            googleClientId: config.googleClientId ?? null,
            privacyContactEmail: config.privacyContactEmail ?? null,
            privacyControllerName: config.privacyControllerName ?? 'the operator of this Lore Codex deployment',
            privacyPolicyVersion: config.privacyPolicyVersion,
            privacyPolicyEffectiveDate: config.privacyPolicyEffectiveDate
        });
    });

    app.use(
        '/api/auth',
        createAuthRouter({
            users,
            sessions,
            passwordResets,
            emailConfirmations,
            passwords,
            google,
            mailer,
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
        })
    );
    app.use(
        '/api/invites',
        createInvitesRouter({
            invites,
            users,
            campaigns,
            memberships,
            sessions,
            passwords,
            emailConfirmations,
            google,
            mailer,
            config,
            rateLimiters,
            requireAuth
        })
    );
    app.use('/api/campaigns', requireAuth, createCampaignsRouter({ campaigns, memberships }));
    app.use(
        '/api/campaigns/:campaignSlug',
        requireAuth,
        createCampaignRouter({
            campaigns,
            memberships,
            invites,
            users,
            entries,
            entryImages,
            inventory,
            purses,
            combat,
            maps,
            mapImages,
            config,
            combatLive
        })
    );

    if (config.staticDir !== null && config.staticDir !== undefined) {
        const absoluteStaticDir = resolve(config.staticDir);
        app.use(express.static(absoluteStaticDir));
        app.get(/^(?!\/api\/).*/, (req, res) => {
            res.sendFile(join(absoluteStaticDir, 'index.html'));
        });
    }

    app.use((req, res) => {
        res.status(404).json({ error: 'Not found.' });
    });

    // Express only recognizes this as error-handling middleware because it declares 4 params.
    app.use((error, req, res, next) => {
        const status = error instanceof HttpError ? error.status : error?.type === 'entity.too.large' ? 413 : 500;
        if (status === 500) {
            console.error(error);
        }

        const message =
            status === 500 ? 'Something went wrong.' : status === 413 ? 'That request is too large.' : error.message;
        res.status(status).json({ error: message });
    });

    return app;
};
