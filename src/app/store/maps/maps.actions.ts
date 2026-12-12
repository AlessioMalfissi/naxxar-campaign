import { createAction, props } from '@ngrx/store';

import {
    ICampaignMap,
    ICampaignMapChanges,
    ICampaignMapPin,
    ICampaignMapPinChanges,
    ICampaignMapPinInput
} from '@core/models';
import { createApiAction } from '../create-api-action';

const SOURCE = 'Maps';

export const loadMaps = createApiAction<Record<string, never>, { maps: ICampaignMap[] }>(SOURCE, 'load maps');

export const createMap = createApiAction<{ name: string; description?: string }, { map: ICampaignMap }>(
    SOURCE,
    'create map'
);

export const updateMap = createApiAction<{ id: string; changes: ICampaignMapChanges }, { map: ICampaignMap }>(
    SOURCE,
    'update map'
);

export const deleteMap = createApiAction<{ id: string }, { id: string }>(SOURCE, 'delete map');

export const uploadMapImage = createApiAction<{ id: string; image: string; thumbnail?: string }, { map: ICampaignMap }>(
    SOURCE,
    'upload map image'
);

export const removeMapImage = createApiAction<{ id: string }, { map: ICampaignMap }>(SOURCE, 'remove map image');

export const addPin = createApiAction<
    { mapId: string; pin: ICampaignMapPinInput },
    { mapId: string; pin: ICampaignMapPin }
>(SOURCE, 'add pin');

export const updatePin = createApiAction<
    { mapId: string; pinId: string; changes: ICampaignMapPinChanges },
    { mapId: string; pin: ICampaignMapPin }
>(SOURCE, 'update pin');

export const deletePin = createApiAction<{ mapId: string; pinId: string }, { mapId: string; pinId: string }>(
    SOURCE,
    'delete pin'
);

export const selectMap = createAction('[Maps] select map', props<{ mapId: string | null }>());
