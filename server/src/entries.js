import { Router } from 'express';

import { assertCampaignDm, assertCampaignEntryEditor } from './campaign-access.js';
import { HttpError } from './http-error.js';
import { MAX_IMAGE_BYTES, parseImageDataUrl } from './image-data-url.js';
import { buildEntryQuery } from './query.js';
import {
    getAccessibleSectionIds,
    getCampaignSections,
    isSectionAccessible,
    isValidSectionForCampaign,
    supportsSectionImageForCampaign
} from './sections.js';
import { slugify } from './slugify.js';

export const buildEntryId = (campaignId, section, slug) => `${campaignId}:${section}:${slug}`;

export const MAX_ENTRY_IMAGE_BYTES = MAX_IMAGE_BYTES;

const toPublicId = (campaignId, storedId) => {
    const prefix = `${campaignId}:`;
    return storedId.startsWith(prefix) ? storedId.slice(prefix.length) : storedId;
};

export const toPublicEntry = (doc, campaignId) => {
    const { _id, campaignId: _campaignId, ...rest } = doc;
    return { id: toPublicId(campaignId, _id), ...rest };
};

export const toSummary = (entry) => {
    const { body, ...summary } = entry;
    return summary;
};

// Removes `:::dm ... :::` blocks. An unterminated block drops everything that follows so a missing
// closing marker cannot leak DM notes.
export const stripDmBlocks = (body) => {
    if (typeof body !== 'string') {
        return body;
    }

    const output = [];
    let insideDmBlock = false;

    for (const line of body.split('\n')) {
        const trimmed = line.trim();
        if (!insideDmBlock && /^:::dm\b/i.test(trimmed)) {
            insideDmBlock = true;
            continue;
        }
        if (insideDmBlock) {
            if (/^:::\s*$/.test(trimmed)) {
                insideDmBlock = false;
            }
            continue;
        }

        output.push(line);
    }

    if (insideDmBlock && output.length > 0 && output[output.length - 1] !== '') {
        output.push('');
    }

    return output.join('\n');
};

const parseTags = (raw) =>
    typeof raw === 'string' && raw.trim() !== ''
        ? raw
              .split(',')
              .map((tag) => tag.trim())
              .filter((tag) => tag !== '')
        : [];

const normalizeTags = (value) =>
    Array.isArray(value) ? value.filter((tag) => typeof tag === 'string' && tag.trim() !== '') : [];

const normalizeFields = (value) =>
    value !== null && typeof value === 'object' && !Array.isArray(value)
        ? Object.fromEntries(Object.entries(value).map(([key, fieldValue]) => [key, String(fieldValue)]))
        : {};

const normalizeVisibility = (value, fallback) => (value === 'dm' || value === 'revealed' ? value : fallback);

export const createEntriesRouter = (collection, { images } = {}) => {
    const router = Router();

    const campaignSections = (req) => getCampaignSections(req.campaign.doc);

    // Hidden sections are invisible to non-DMs: unknown and hidden sections look identical so the
    // existence of a hidden section is not leaked. DMs keep full access.
    const assertSectionAccess = (req, section) => {
        const sections = campaignSections(req);
        if (!isValidSectionForCampaign(sections, section)) {
            throw new HttpError(404, 'Section not found.');
        }
        if (!isSectionAccessible(sections, section, req.campaign.role)) {
            throw new HttpError(404, 'Section not found.');
        }

        return sections;
    };

    const findVisibleEntry = async (req, section, slug) => {
        assertSectionAccess(req, section);
        const campaignId = req.campaign.doc._id;
        const doc = await collection.findOne({ _id: buildEntryId(campaignId, section, slug) });
        if (doc === null) {
            throw new HttpError(404, 'Entry not found.');
        }
        if (req.campaign.role !== 'dm' && doc.visibility === 'dm') {
            throw new HttpError(404, 'Entry not found.');
        }

        return { campaignId, doc };
    };

    router.get('/', async (req, res, next) => {
        try {
            const campaignId = req.campaign.doc._id;
            const forPlayer = req.campaign.role !== 'dm';
            const requestedSection = typeof req.query.section === 'string' ? req.query.section : undefined;
            const sections = campaignSections(req);

            if (requestedSection !== undefined) {
                assertSectionAccess(req, requestedSection);
            }

            const filter = buildEntryQuery({
                section: requestedSection,
                status: typeof req.query.status === 'string' ? req.query.status : undefined,
                visibility: typeof req.query.visibility === 'string' ? req.query.visibility : undefined,
                tags: parseTags(req.query.tags),
                query: typeof req.query.query === 'string' ? req.query.query : undefined
            });

            filter.campaignId = campaignId;
            if (forPlayer) {
                // Never trust a client-supplied visibility filter to reveal DM entries.
                filter.visibility = { $ne: 'dm' };
                if (requestedSection === undefined) {
                    // Entries in hidden sections stay stored but are not returned to non-DMs.
                    filter.section = { $in: [...getAccessibleSectionIds(sections, req.campaign.role)] };
                }
            }

            const docs = await collection.find(filter).sort({ title: 1 }).toArray();
            res.json(docs.map((doc) => toSummary(toPublicEntry(doc, campaignId))));
        } catch (error) {
            next(error);
        }
    });

    router.get('/:section/:slug/image', async (req, res, next) => {
        try {
            const { section, slug } = req.params;
            const { doc } = await findVisibleEntry(req, section, slug);
            const image = await images.findOne({ _id: doc._id });
            if (image === null) {
                throw new HttpError(404, 'Image not found.');
            }

            const buffer = Buffer.from(image.data, 'base64');
            res.set('Content-Type', image.contentType);
            res.set('Content-Length', String(buffer.length));
            // Images follow entry visibility, so they must not be cached beyond the session check.
            res.set('Cache-Control', 'private, no-store');
            res.set('X-Content-Type-Options', 'nosniff');
            res.send(buffer);
        } catch (error) {
            next(error);
        }
    });

    router.get('/:section/:slug', async (req, res, next) => {
        try {
            const { section, slug } = req.params;
            const { campaignId, doc } = await findVisibleEntry(req, section, slug);
            if (req.campaign.role !== 'dm') {
                res.json({ ...toPublicEntry(doc, campaignId), body: stripDmBlocks(doc.body) });
                return;
            }

            res.json(toPublicEntry(doc, campaignId));
        } catch (error) {
            next(error);
        }
    });

    router.put('/:section/:slug/image', async (req, res, next) => {
        try {
            assertCampaignEntryEditor(req);
            const { section, slug } = req.params;
            const sections = assertSectionAccess(req, section);
            if (!supportsSectionImageForCampaign(sections, section)) {
                throw new HttpError(400, 'Images are not available for this section.');
            }

            const { campaignId, doc } = await findVisibleEntry(req, section, slug);
            const image = parseImageDataUrl((req.body ?? {}).image);
            const imageUpdatedAt = new Date().toISOString();

            await images.replaceOne(
                { _id: doc._id },
                {
                    _id: doc._id,
                    campaignId,
                    contentType: image.contentType,
                    data: image.data,
                    updatedAt: imageUpdatedAt
                },
                { upsert: true }
            );
            await collection.replaceOne({ _id: doc._id }, { ...doc, imageUpdatedAt });

            res.json({ id: toPublicId(campaignId, doc._id), imageUpdatedAt });
        } catch (error) {
            next(error);
        }
    });

    router.delete('/:section/:slug/image', async (req, res, next) => {
        try {
            assertCampaignEntryEditor(req);
            const { section, slug } = req.params;
            const sections = assertSectionAccess(req, section);
            if (!supportsSectionImageForCampaign(sections, section)) {
                throw new HttpError(400, 'Images are not available for this section.');
            }

            const { campaignId, doc } = await findVisibleEntry(req, section, slug);
            await images.deleteOne({ _id: doc._id });
            if (doc.imageUpdatedAt !== undefined) {
                await collection.replaceOne({ _id: doc._id }, { ...doc, imageUpdatedAt: null });
            }

            res.json({ id: toPublicId(campaignId, doc._id), imageUpdatedAt: null });
        } catch (error) {
            next(error);
        }
    });

    router.post('/', async (req, res, next) => {
        try {
            assertCampaignEntryEditor(req);
            const campaignId = req.campaign.doc._id;
            const body = req.body ?? {};
            const isDm = req.campaign.role === 'dm';

            const sections = campaignSections(req);
            if (!isValidSectionForCampaign(sections, body.section)) {
                throw new HttpError(400, 'A valid section is required.');
            }
            if (!isSectionAccessible(sections, body.section, req.campaign.role)) {
                throw new HttpError(404, 'Section not found.');
            }
            if (typeof body.title !== 'string' || body.title.trim().length < 2) {
                throw new HttpError(400, 'Title must be at least two characters.');
            }

            const visibility = normalizeVisibility(body.visibility, isDm ? 'dm' : 'revealed');
            if (!isDm && visibility === 'dm') {
                throw new HttpError(403, 'Only the DM can create DM-only entries.');
            }

            const title = body.title.trim();
            const slug = slugify(title);
            if (slug === '') {
                throw new HttpError(400, 'Title must contain at least one letter or number.');
            }

            const id = buildEntryId(campaignId, body.section, slug);
            const existing = await collection.findOne({ _id: id });
            if (existing !== null) {
                throw new HttpError(409, 'That name is already taken in this section.');
            }

            const now = new Date().toISOString();
            const entry = {
                _id: id,
                campaignId,
                section: body.section,
                slug,
                path: `assets/codex/${body.section}/${slug}.md`,
                title,
                status: typeof body.status === 'string' ? body.status : '',
                tags: normalizeTags(body.tags),
                favourite: false,
                visibility,
                author:
                    typeof body.author === 'string' && body.author.trim() !== ''
                        ? body.author.trim()
                        : isDm
                          ? 'DM'
                          : req.auth.user.displayName,
                updatedAt: now,
                fields: normalizeFields(body.fields),
                excerpt: '',
                imageUpdatedAt: null,
                body: `# ${title}\n\n`
            };

            await collection.insertOne(entry);
            res.status(201).json(toPublicEntry(entry, campaignId));
        } catch (error) {
            next(error);
        }
    });

    router.put('/:section/:slug', async (req, res, next) => {
        try {
            assertCampaignEntryEditor(req);
            const campaignId = req.campaign.doc._id;
            const isDm = req.campaign.role === 'dm';
            const { section, slug } = req.params;
            assertSectionAccess(req, section);
            const id = buildEntryId(campaignId, section, slug);
            const existing = await collection.findOne({ _id: id });
            if (existing === null) {
                throw new HttpError(404, 'Entry not found.');
            }
            if (!isDm && existing.visibility === 'dm') {
                throw new HttpError(404, 'Entry not found.');
            }

            const payload = req.body ?? {};
            const visibility = normalizeVisibility(payload.visibility, existing.visibility);
            if (!isDm && visibility === 'dm') {
                throw new HttpError(403, 'Only the DM can make an entry DM-only.');
            }

            let body = typeof payload.body === 'string' ? payload.body : existing.body;
            if (!isDm) {
                const visibleExistingBody = stripDmBlocks(existing.body);
                if (visibleExistingBody !== existing.body) {
                    // A Player+ receives the entry without its DM-only notes. Keep the stored notes
                    // when they save unchanged text, and refuse a text edit rather than destroy them.
                    if (typeof payload.body === 'string' && body !== visibleExistingBody) {
                        throw new HttpError(403, 'Only the DM can edit entries that contain DM-only notes.');
                    }
                    body = existing.body;
                } else if (stripDmBlocks(body) !== body) {
                    throw new HttpError(403, 'Only the DM can add DM-only notes.');
                }
            }

            const entry = {
                _id: id,
                campaignId,
                section,
                slug,
                path: existing.path,
                title:
                    typeof payload.title === 'string' && payload.title.trim() !== '' ? payload.title : existing.title,
                status: typeof payload.status === 'string' ? payload.status : existing.status,
                tags: payload.tags === undefined ? existing.tags : normalizeTags(payload.tags),
                favourite: typeof payload.favourite === 'boolean' ? payload.favourite : existing.favourite,
                visibility,
                author:
                    typeof payload.author === 'string' && payload.author.trim() !== ''
                        ? payload.author
                        : existing.author,
                updatedAt: new Date().toISOString(),
                fields: payload.fields === undefined ? existing.fields : normalizeFields(payload.fields),
                excerpt: typeof payload.excerpt === 'string' ? payload.excerpt : existing.excerpt,
                imageUpdatedAt: existing.imageUpdatedAt ?? null,
                body
            };

            await collection.replaceOne({ _id: id }, entry);
            res.json(toPublicEntry(entry, campaignId));
        } catch (error) {
            next(error);
        }
    });

    router.delete('/:section/:slug', async (req, res, next) => {
        try {
            assertCampaignDm(req);
            const campaignId = req.campaign.doc._id;
            const { section, slug } = req.params;
            const id = buildEntryId(campaignId, section, slug);
            await collection.deleteOne({ _id: id });
            await images.deleteOne({ _id: id });
            res.json({ id: `${section}:${slug}` });
        } catch (error) {
            next(error);
        }
    });

    return router;
};
