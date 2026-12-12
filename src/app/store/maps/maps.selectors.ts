import { createFeatureSelector, createSelector } from '@ngrx/store';

import { ApiCallStatus } from '@core/models';
import { IMapsState, MAPS_FEATURE_KEY } from './maps.state';

export const selectMapsState = createFeatureSelector<IMapsState>(MAPS_FEATURE_KEY);

export const selectMaps = createSelector(selectMapsState, (state) => state.maps);

export const selectMapsLoading = createSelector(selectMapsState, (state) => state.mapsStatus === ApiCallStatus.Pending);

export const selectMapsError = createSelector(selectMapsState, (state) => state.error);

export const selectSelectedMapId = createSelector(selectMapsState, (state) => state.selectedMapId);

export const selectSelectedMap = createSelector(
    selectMapsState,
    (state) => state.maps.find((map) => map.id === state.selectedMapId) ?? null
);

export const selectMapPins = createSelector(selectSelectedMap, (map) => map?.pins ?? []);

export const selectMapCount = createSelector(selectMaps, (maps) => maps.length);

export const selectHasMaps = createSelector(selectMaps, (maps) => maps.length > 0);
