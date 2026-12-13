import { Router } from 'express';

import { assertCampaignDm } from './campaign-access.js';
import { HttpError } from './http-error.js';
import {
    MAX_SECTIONS,
    assertAtLeastOneVisible,
    getCampaignSections,
    getSectionConfigForWrite,
    normalizeCustomSectionUpdate,
    normalizeHiddenValue,
    normalizeNewCustomSection,
    normalizeOrder,
    saveSectionConfig
} from './sections.js';

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const requireBody = (req) => {
    const body = req.body;
    if (!isPlainObject(body)) {
        throw new HttpError(400, 'A section is required.');
    }
    return body;
};

const bodyKeys = (body) => Object.keys(body);

// Built-in definitions are immutable: the only campaign-level change allowed is hiding or showing
// them. Rejecting unknown keys keeps an API client from renaming a built-in section.
const assertOnlyHiddenChange = (body, section) => {
    if (!section.locked) {
        return;
    }

    const allowed = new Set(['hidden']);
    const rejected = bodyKeys(body).filter((key) => !allowed.has(key) && body[key] !== undefined);
    if (rejected.length > 0) {
        throw new HttpError(400, 'Built-in sections can only be hidden or shown.');
    }
};

const findSection = (sections, sectionId) => {
    const section = sections.find((candidate) => candidate.section === sectionId);
    if (section === undefined) {
        throw new HttpError(404, 'Section not found.');
    }
    return section;
};

const withoutSection = (hidden, sectionId) => hidden.filter((id) => id !== sectionId);

export const createCampaignSectionsRouter = ({ campaigns, entries, entryImages }) => {
    const router = Router({ mergeParams: true });

    const persist = async (req, config) => {
        const sectionConfig = await saveSectionConfig(campaigns, req.campaign.doc, config);
        return {
            sections: getCampaignSections({ ...req.campaign.doc, sectionConfig }),
            updatedAt: sectionConfig.updatedAt
        };
    };

    router.get('/', (req, res) => {
        const sections = getCampaignSections(req.campaign.doc);
        const isDm = req.campaign.role === 'dm';
        res.json({
            sections: isDm ? sections : sections.filter((section) => section.hidden !== true),
            updatedAt: getSectionConfigForWrite(req.campaign.doc).updatedAt
        });
    });

    router.post('/', async (req, res, next) => {
        try {
            assertCampaignDm(req);
            const body = requireBody(req);
            const sections = getCampaignSections(req.campaign.doc);
            if (sections.length >= MAX_SECTIONS) {
                throw new HttpError(400, `A campaign can have at most ${MAX_SECTIONS} sections.`);
            }

            const existingIds = new Set(sections.map((section) => section.section));
            const custom = normalizeNewCustomSection(body, existingIds);

            const config = getSectionConfigForWrite(req.campaign.doc);
            config.custom.push(custom);
            config.order.push(custom.section);
            if (body.hidden === true) {
                config.hidden = [...withoutSection(config.hidden, custom.section), custom.section];
            } else {
                config.hidden = withoutSection(config.hidden, custom.section);
            }

            const { sections: updated, updatedAt } = await persist(req, config);
            res.status(201).json({
                section: updated.find((section) => section.section === custom.section) ?? null,
                sections: updated,
                updatedAt
            });
        } catch (error) {
            next(error);
        }
    });

    router.patch('/:sectionId', async (req, res, next) => {
        try {
            assertCampaignDm(req);
            const body = requireBody(req);
            const sections = getCampaignSections(req.campaign.doc);
            const target = findSection(sections, req.params.sectionId);
            assertOnlyHiddenChange(body, target);

            const config = getSectionConfigForWrite(req.campaign.doc);

            if (target.custom === true) {
                const updatedCustom = normalizeCustomSectionUpdate(body, target);
                config.custom = config.custom.map((section) =>
                    section.section === target.section ? updatedCustom : section
                );
            }

            if (body.hidden !== undefined) {
                const hidden = normalizeHiddenValue(body.hidden);
                const nextHidden = hidden
                    ? [...withoutSection(config.hidden, target.section), target.section]
                    : withoutSection(config.hidden, target.section);
                assertAtLeastOneVisible(
                    new Set(config.order),
                    nextHidden
                );
                config.hidden = nextHidden;
            }

            const { sections: updated, updatedAt } = await persist(req, config);
            res.json({
                section: updated.find((section) => section.section === target.section) ?? null,
                sections: updated,
                updatedAt
            });
        } catch (error) {
            next(error);
        }
    });

    router.delete('/:sectionId', async (req, res, next) => {
        try {
            assertCampaignDm(req);
            const sections = getCampaignSections(req.campaign.doc);
            const target = findSection(sections, req.params.sectionId);

            if (target.custom !== true) {
                throw new HttpError(400, 'Built-in sections can only be hidden.');
            }

            const campaignId = req.campaign.doc._id;
            const stored = await entries.find({ campaignId, section: target.section }).toArray();
            const force = req.query.force === 'true';
            if (stored.length > 0 && !force) {
                res.status(409).json({
                    error: `This section contains ${stored.length} ${stored.length === 1 ? 'entry' : 'entries'}.`,
                    entryCount: stored.length
                });
                return;
            }

            const config = getSectionConfigForWrite(req.campaign.doc);
            config.custom = config.custom.filter((section) => section.section !== target.section);
            config.order = config.order.filter((id) => id !== target.section);
            config.hidden = withoutSection(config.hidden, target.section);
            assertAtLeastOneVisible(new Set(config.order), config.hidden);

            if (stored.length > 0) {
                const ids = stored.map((entry) => entry._id);
                await entries.deleteMany({ _id: { $in: ids } });
                await entryImages.deleteMany({ _id: { $in: ids } });
            }

            const { sections: updated, updatedAt } = await persist(req, config);
            res.json({
                sectionId: target.section,
                deletedEntries: stored.length,
                sections: updated,
                updatedAt
            });
        } catch (error) {
            next(error);
        }
    });

    router.put('/order', async (req, res, next) => {
        try {
            assertCampaignDm(req);
            const body = requireBody(req);
            const sections = getCampaignSections(req.campaign.doc);
            const allIds = new Set(sections.map((section) => section.section));
            const config = getSectionConfigForWrite(req.campaign.doc);

            config.order = normalizeOrder(body.order, allIds);
            assertAtLeastOneVisible(new Set(config.order), config.hidden);

            const { sections: updated, updatedAt } = await persist(req, config);
            res.json({ sections: updated, updatedAt });
        } catch (error) {
            next(error);
        }
    });

    return router;
};
