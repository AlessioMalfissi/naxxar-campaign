import { createReducer, on } from '@ngrx/store';

import { ApiCallStatus } from '@core/models';
import * as AuthActions from '@store/auth/auth.actions';
import * as MapsActions from './maps.actions';
import { IMapsState, INITIAL_MAPS_STATE } from './maps.state';

const sortByName = <T extends { name: string }>(items: T[]): T[] =>
    [...items].toSorted((left, right) => left.name.localeCompare(right.name));

const replaceMap = (maps: IMapsState['maps'], map: IMapsState['maps'][number]): IMapsState['maps'] =>
    maps.map((existing) => (existing.id === map.id ? map : existing));

const updatePins = (
    maps: IMapsState['maps'],
    mapId: string,
    update: (pins: IMapsState['maps'][number]['pins']) => IMapsState['maps'][number]['pins']
): IMapsState['maps'] => maps.map((map) => (map.id === mapId ? { ...map, pins: update(map.pins) } : map));

export const mapsReducer = createReducer<IMapsState>(
    INITIAL_MAPS_STATE,

    on(MapsActions.loadMaps.request, (state): IMapsState => ({
        ...state,
        mapsStatus: ApiCallStatus.Pending,
        error: null
    })),

    on(MapsActions.loadMaps.success, (state, { maps }): IMapsState => {
        const selectedMapId =
            state.selectedMapId !== null && maps.some((map) => map.id === state.selectedMapId)
                ? state.selectedMapId
                : (maps[0]?.id ?? null);

        return { ...state, maps, mapsStatus: ApiCallStatus.Success, selectedMapId };
    }),

    on(MapsActions.loadMaps.failure, (state, { error }): IMapsState => ({
        ...state,
        mapsStatus: ApiCallStatus.Failed,
        error
    })),

    on(MapsActions.createMap.success, (state, { map }): IMapsState => ({
        ...state,
        maps: sortByName([...state.maps, map]),
        selectedMapId: map.id
    })),

    on(MapsActions.updateMap.success, (state, { map }): IMapsState => ({
        ...state,
        maps: sortByName(replaceMap(state.maps, map))
    })),

    on(MapsActions.deleteMap.success, (state, { id }): IMapsState => {
        const maps = state.maps.filter((map) => map.id !== id);
        const selectedMapId =
            state.selectedMapId === id || !maps.some((map) => map.id === state.selectedMapId)
                ? (maps[0]?.id ?? null)
                : state.selectedMapId;

        return { ...state, maps, selectedMapId };
    }),

    on(MapsActions.uploadMapImage.success, MapsActions.removeMapImage.success, (state, { map }): IMapsState => ({
        ...state,
        maps: replaceMap(state.maps, map)
    })),

    on(MapsActions.addPin.success, (state, { mapId, pin }): IMapsState => ({
        ...state,
        maps: updatePins(state.maps, mapId, (pins) => [...pins, pin])
    })),

    on(MapsActions.updatePin.success, (state, { mapId, pin }): IMapsState => ({
        ...state,
        maps: updatePins(state.maps, mapId, (pins) => pins.map((existing) => (existing.id === pin.id ? pin : existing)))
    })),

    on(MapsActions.deletePin.success, (state, { mapId, pinId }): IMapsState => ({
        ...state,
        maps: updatePins(state.maps, mapId, (pins) => pins.filter((pin) => pin.id !== pinId))
    })),

    on(MapsActions.selectMap, (state, { mapId }): IMapsState => ({ ...state, selectedMapId: mapId })),

    on(
        MapsActions.createMap.failure,
        MapsActions.updateMap.failure,
        MapsActions.deleteMap.failure,
        MapsActions.uploadMapImage.failure,
        MapsActions.removeMapImage.failure,
        MapsActions.addPin.failure,
        MapsActions.updatePin.failure,
        MapsActions.deletePin.failure,
        (state, { error }): IMapsState => ({ ...state, error })
    ),

    on(
        AuthActions.campaignActivated,
        AuthActions.logout.success,
        AuthActions.sessionExpired,
        AuthActions.resetPassword.success,
        (): IMapsState => ({ ...INITIAL_MAPS_STATE })
    )
);
