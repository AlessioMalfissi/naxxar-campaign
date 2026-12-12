export interface ICampaignMapPin {
    id: string;
    x: number;
    y: number;
    label: string;
    // Public codex entry id (`section:slug`), or null when the pin is not linked.
    entryId: string | null;
    color: string | null;
}

export interface ICampaignMap {
    id: string;
    name: string;
    description: string;
    imageUpdatedAt: string | null;
    // Set when the card thumbnail was stored; older maps may only have a full image.
    thumbnailUpdatedAt: string | null;
    pins: ICampaignMapPin[];
    updatedAt: string;
    // Demo/guest mode only: inline artwork because the demo API cannot serve image endpoints.
    imageDataUrl?: string;
    thumbnailDataUrl?: string;
}

export interface ICampaignMapChanges {
    name?: string;
    description?: string;
}

export interface ICampaignMapPinInput {
    x: number;
    y: number;
    label: string;
    entryId?: string | null;
    color?: string | null;
}

export interface ICampaignMapPinChanges {
    x?: number;
    y?: number;
    label?: string;
    entryId?: string | null;
    color?: string | null;
}
