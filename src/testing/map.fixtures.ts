import { ICampaignMap, ICampaignMapPin } from '@core/models';

export const buildMapPin = (overrides: Partial<ICampaignMapPin> = {}): ICampaignMapPin => ({
    id: 'pin-1',
    x: 25,
    y: 60,
    label: 'The Weighhouse',
    entryId: null,
    color: null,
    ...overrides
});

export const buildCampaignMap = (overrides: Partial<ICampaignMap> = {}): ICampaignMap => ({
    id: 'map-1',
    name: 'Ashfall',
    description: 'The city and its ash road.',
    imageUpdatedAt: null,
    thumbnailUpdatedAt: null,
    pins: [buildMapPin()],
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides
});
