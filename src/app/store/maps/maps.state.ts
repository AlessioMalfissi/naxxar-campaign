import { ApiCallStatus, ICampaignMap } from '@core/models';

export const MAPS_FEATURE_KEY = 'maps';

export interface IMapsState {
    maps: ICampaignMap[];
    mapsStatus: ApiCallStatus;
    selectedMapId: string | null;
    error: string | null;
}

export const INITIAL_MAPS_STATE: IMapsState = {
    maps: [],
    mapsStatus: ApiCallStatus.Idle,
    selectedMapId: null,
    error: null
};
