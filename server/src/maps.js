import { randomUUID } from 'node:crypto';
import { Router } from 'express';

import { assertCampaignContentEditor } from './campaign-access.js';
import { HttpError } from './http-error.js';
import { parseImageDataUrl } from './image-data-url.js';

export const MAX_MAP_NAME_LENGTH = 80;
export const MAX_MAP_DESCRIPTION_LENGTH = 280;
export const MAX_PIN_LABEL_LENGTH = 120;
export const MAX_PIN_COUNT = 250;

// Maps are much larger than entry thumbnails: a world map can be a few thousand pixels wide, so the
// client downscales to 4096 px and the server accepts up to 12 MB before rejecting.
export const MAX_MAP_IMAGE_BYTES = 12 * 1024 * 1024;
export const MAX_MAP_THUMBNAIL_BYTES = 512 * 1024;

const ENTRY_ID_PATTERN = /^[a-z0-9-]+:[a-z0-9-]+$/;
const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;

const toPublicPin = (pin) => ({
    id: pin.id,
    x: pin.x,
    y: pin.y,
    label: pin.label,
    entryId: pin.entryId ?? null,
    color: pin.color ?? null
});

const toPublicMap = (doc) => ({
    id: doc._id,
    name: doc.name,
    description: doc.description ?? '',
    imageUpdatedAt: doc.imageUpdatedAt ?? null,
    thumbnailUpdatedAt: doc.thumbnailUpdatedAt ?? null,
    pins: (doc.pins ?? []).map(toPublicPin),
    updatedAt: doc.updatedAt
});

const normalizeDescription = (value) => {
    if (value === undefined || value === null) {
        return '';
    }
    if (typeof value !== 'string') {
        throw new HttpError(400, 'The description must be text.');
    }

    const description = value.trim();
    if (description.length > MAX_MAP_DESCRIPTION_LENGTH) {
        throw new HttpError(400, `Map descriptions must be ${MAX_MAP_DESCRIPTION_LENGTH} characters or fewer.`);
    }

    return description;
};

const normalizeName = (value) => {
    if (typeof value !== 'string') {
        throw new HttpError(400, 'Name is required.');
    }

    const name = value.trim();
    if (name === '') {
        throw new HttpError(400, 'Name is required.');
    }
    if (name.length > MAX_MAP_NAME_LENGTH) {
        throw new HttpError(400, `Map names must be ${MAX_MAP_NAME_LENGTH} characters or fewer.`);
    }

    return name;
};

const normalizeCoordinate = (value, axis) => {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100) {
        throw new HttpError(400, `Pin ${axis} must be a number between 0 and 100.`);
    }

    return value;
};

const normalizeLabel = (value) => {
    if (typeof value !== 'string') {
        throw new HttpError(400, 'Pin label is required.');
    }

    const label = value.trim();
    if (label === '') {
        throw new HttpError(400, 'Pin label is required.');
    }
    if (label.length > MAX_PIN_LABEL_LENGTH) {
        throw new HttpError(400, `Pin labels must be ${MAX_PIN_LABEL_LENGTH} characters or fewer.`);
    }

    return label;
};

// A link points at a codex entry as `section:slug`. When the entries collection is available the
// target must exist in this campaign, so a pin can never dangle at another campaign's lore.
const normalizeEntryId = async (value, campaignId, entries) => {
    if (value === undefined || value === null || value === '') {
        return null;
    }
    if (typeof value !== 'string' || !ENTRY_ID_PATTERN.test(value.trim())) {
        throw new HttpError(400, 'An entry link must be a section:slug id, e.g. npcs:vaelith-corrun.');
    }

    const entryId = value.trim();
    if (entries !== undefined && entries !== null) {
        const entry = await entries.findOne({ _id: `${campaignId}:${entryId}` });
        if (entry === null) {
            throw new HttpError(400, 'Entry not found.');
        }
    }

    return entryId;
};

const normalizeColor = (value) =>
    typeof value === 'string' && HEX_COLOR_PATTERN.test(value.trim()) ? value.trim() : null;

const updatedMap = (map, changes) => ({ ...map, ...changes, updatedAt: new Date().toISOString() });

export const createMapsRouter = (collection, { images, entries } = {}) => {
    const router = Router();

    const findMap = async (req, id) => {
        const map = await collection.findOne({ _id: id, campaignId: req.campaign.doc._id });
        if (map === null) {
            throw new HttpError(404, 'Map not found.');
        }

        return map;
    };

    const findPin = (map, pinId) => {
        const pin = (map.pins ?? []).find((candidate) => candidate.id === pinId);
        if (pin === undefined) {
            throw new HttpError(404, 'Pin not found.');
        }

        return pin;
    };

    router.get('/', async (req, res, next) => {
        try {
            const docs = await collection.find({ campaignId: req.campaign.doc._id }).sort({ name: 1 }).toArray();
            res.json(docs.map(toPublicMap));
        } catch (error) {
            next(error);
        }
    });

    router.post('/', async (req, res, next) => {
        try {
            assertCampaignContentEditor(req);
            const name = normalizeName((req.body ?? {}).name);
            const description = normalizeDescription((req.body ?? {}).description);
            const now = new Date().toISOString();
            const map = {
                _id: randomUUID(),
                campaignId: req.campaign.doc._id,
                name,
                description,
                imageUpdatedAt: null,
                thumbnailUpdatedAt: null,
                pins: [],
                createdAt: now,
                updatedAt: now
            };

            await collection.insertOne(map);
            res.status(201).json(toPublicMap(map));
        } catch (error) {
            next(error);
        }
    });

    router.get('/:id/image', async (req, res, next) => {
        try {
            const map = await findMap(req, req.params.id);
            const image = await images.findOne({ _id: map._id });
            if (image === null) {
                throw new HttpError(404, 'Image not found.');
            }

            const buffer = Buffer.from(image.data, 'base64');
            res.set('Content-Type', image.contentType);
            res.set('Content-Length', String(buffer.length));
            // A map image follows campaign membership, so it must not be cached beyond the session.
            res.set('Cache-Control', 'private, no-store');
            res.set('X-Content-Type-Options', 'nosniff');
            res.send(buffer);
        } catch (error) {
            next(error);
        }
    });

    router.put('/:id/image', async (req, res, next) => {
        try {
            assertCampaignContentEditor(req);
            const map = await findMap(req, req.params.id);
            const payload = req.body ?? {};
            const image = parseImageDataUrl(payload.image, {
                maxBytes: MAX_MAP_IMAGE_BYTES,
                tooLargeMessage: 'The map image must be 12 MB or smaller.'
            });
            // The client sends a downscaled card thumbnail alongside the full image. Without one the
            // full image doubles as its own thumbnail so the grid can always render something.
            const thumbnail =
                payload.thumbnail === undefined || payload.thumbnail === null
                    ? image
                    : parseImageDataUrl(payload.thumbnail, {
                          maxBytes: MAX_MAP_THUMBNAIL_BYTES,
                          tooLargeMessage: 'The map thumbnail must be 512 KB or smaller.'
                      });
            const imageUpdatedAt = new Date().toISOString();

            await images.replaceOne(
                { _id: map._id },
                {
                    _id: map._id,
                    campaignId: req.campaign.doc._id,
                    contentType: image.contentType,
                    data: image.data,
                    thumbnailContentType: thumbnail.contentType,
                    thumbnailData: thumbnail.data,
                    updatedAt: imageUpdatedAt
                },
                { upsert: true }
            );
            const updated = updatedMap(map, { imageUpdatedAt, thumbnailUpdatedAt: imageUpdatedAt });
            await collection.replaceOne({ _id: map._id }, updated);

            res.json(toPublicMap(updated));
        } catch (error) {
            next(error);
        }
    });

    router.get('/:id/thumbnail', async (req, res, next) => {
        try {
            const map = await findMap(req, req.params.id);
            const image = await images.findOne({ _id: map._id });
            if (image === null) {
                throw new HttpError(404, 'Image not found.');
            }

            const buffer = Buffer.from(image.thumbnailData ?? image.data, 'base64');
            res.set('Content-Type', image.thumbnailContentType ?? image.contentType);
            res.set('Content-Length', String(buffer.length));
            res.set('Cache-Control', 'private, no-store');
            res.set('X-Content-Type-Options', 'nosniff');
            res.send(buffer);
        } catch (error) {
            next(error);
        }
    });

    router.delete('/:id/image', async (req, res, next) => {
        try {
            assertCampaignContentEditor(req);
            const map = await findMap(req, req.params.id);
            await images.deleteOne({ _id: map._id });
            const updated = updatedMap(map, { imageUpdatedAt: null, thumbnailUpdatedAt: null });
            await collection.replaceOne({ _id: map._id }, updated);

            res.json(toPublicMap(updated));
        } catch (error) {
            next(error);
        }
    });

    router.post('/:id/pins', async (req, res, next) => {
        try {
            assertCampaignContentEditor(req);
            const map = await findMap(req, req.params.id);
            const payload = req.body ?? {};
            const pins = map.pins ?? [];
            if (pins.length >= MAX_PIN_COUNT) {
                throw new HttpError(400, `A map can hold at most ${MAX_PIN_COUNT} pins.`);
            }

            const pin = {
                id: randomUUID(),
                x: normalizeCoordinate(payload.x, 'x'),
                y: normalizeCoordinate(payload.y, 'y'),
                label: normalizeLabel(payload.label),
                entryId: await normalizeEntryId(payload.entryId, req.campaign.doc._id, entries),
                color: normalizeColor(payload.color)
            };

            const updated = updatedMap(map, { pins: [...pins, pin] });
            await collection.replaceOne({ _id: map._id }, updated);

            res.status(201).json(toPublicPin(pin));
        } catch (error) {
            next(error);
        }
    });

    router.patch('/:id/pins/:pinId', async (req, res, next) => {
        try {
            assertCampaignContentEditor(req);
            const map = await findMap(req, req.params.id);
            const existing = findPin(map, req.params.pinId);
            const payload = req.body ?? {};

            const pin = {
                id: existing.id,
                x: payload.x === undefined ? existing.x : normalizeCoordinate(payload.x, 'x'),
                y: payload.y === undefined ? existing.y : normalizeCoordinate(payload.y, 'y'),
                label: payload.label === undefined ? existing.label : normalizeLabel(payload.label),
                entryId:
                    payload.entryId === undefined
                        ? (existing.entryId ?? null)
                        : await normalizeEntryId(payload.entryId, req.campaign.doc._id, entries),
                color: payload.color === undefined ? (existing.color ?? null) : normalizeColor(payload.color)
            };

            const updated = updatedMap(map, {
                pins: (map.pins ?? []).map((candidate) => (candidate.id === pin.id ? pin : candidate))
            });
            await collection.replaceOne({ _id: map._id }, updated);

            res.json(toPublicPin(pin));
        } catch (error) {
            next(error);
        }
    });

    router.delete('/:id/pins/:pinId', async (req, res, next) => {
        try {
            assertCampaignContentEditor(req);
            const map = await findMap(req, req.params.id);
            const pinId = req.params.pinId;
            if ((map.pins ?? []).some((pin) => pin.id === pinId)) {
                const updated = updatedMap(map, { pins: map.pins.filter((pin) => pin.id !== pinId) });
                await collection.replaceOne({ _id: map._id }, updated);
            }

            res.json({ id: pinId });
        } catch (error) {
            next(error);
        }
    });

    router.get('/:id', async (req, res, next) => {
        try {
            res.json(toPublicMap(await findMap(req, req.params.id)));
        } catch (error) {
            next(error);
        }
    });

    router.patch('/:id', async (req, res, next) => {
        try {
            assertCampaignContentEditor(req);
            const map = await findMap(req, req.params.id);
            const payload = req.body ?? {};
            const name = payload.name === undefined ? map.name : normalizeName(payload.name);
            const description =
                payload.description === undefined ? (map.description ?? '') : normalizeDescription(payload.description);

            const updated = updatedMap(map, { name, description });
            await collection.replaceOne({ _id: map._id }, updated);

            res.json(toPublicMap(updated));
        } catch (error) {
            next(error);
        }
    });

    router.delete('/:id', async (req, res, next) => {
        try {
            assertCampaignContentEditor(req);
            const { id } = req.params;
            await collection.deleteOne({ _id: id, campaignId: req.campaign.doc._id });
            await images.deleteOne({ _id: id });
            res.json({ id });
        } catch (error) {
            next(error);
        }
    });

    return router;
};
