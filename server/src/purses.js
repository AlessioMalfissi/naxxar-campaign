import { Router } from 'express';

import { assertCampaignContentEditor } from './campaign-access.js';
import { HttpError } from './http-error.js';

const normalizeGold = (value) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : null;
};

const toPublicPurse = (doc) => ({ owner: doc.owner ?? doc._id, gold: doc.gold });

export const createPursesRouter = (collection) => {
    const router = Router();

    router.get('/', async (req, res, next) => {
        try {
            const docs = await collection.find({ campaignId: req.campaign.doc._id }).toArray();
            res.json(docs.map(toPublicPurse));
        } catch (error) {
            next(error);
        }
    });

    router.put('/:owner', async (req, res, next) => {
        try {
            assertCampaignContentEditor(req);
            const { owner } = req.params;
            const gold = normalizeGold((req.body ?? {}).gold);
            if (gold === null) {
                throw new HttpError(400, 'Gold must be a non-negative number.');
            }

            const purse = {
                _id: `${req.campaign.doc._id}:${owner}`,
                campaignId: req.campaign.doc._id,
                owner,
                gold,
                updatedAt: new Date().toISOString()
            };
            await collection.replaceOne({ _id: purse._id }, purse, { upsert: true });
            res.json(toPublicPurse(purse));
        } catch (error) {
            next(error);
        }
    });

    return router;
};
