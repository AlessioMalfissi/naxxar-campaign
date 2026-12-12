import { Action } from '@ngrx/store';

import { ApiCallStatus } from '@core/models';
import * as AuthActions from '@store/auth/auth.actions';
import { buildCampaignMap, buildMapPin } from '@testing/map.fixtures';
import * as MapsActions from './maps.actions';
import { mapsReducer } from './maps.reducer';
import { INITIAL_MAPS_STATE } from './maps.state';

const seededState = (maps = [buildCampaignMap()], selectedMapId: string | null = 'map-1') => ({
    ...INITIAL_MAPS_STATE,
    maps,
    mapsStatus: ApiCallStatus.Success,
    selectedMapId
});

describe('mapsReducer', () => {
    it('should mark maps as pending on request and clear the error', () => {
        // Arrange
        const withError = { ...INITIAL_MAPS_STATE, error: 'old' };

        // Act
        const state = mapsReducer(withError, MapsActions.loadMaps.request({}));

        // Assert
        expect(state.mapsStatus).toBe(ApiCallStatus.Pending);
        expect(state.error).toBeNull();
    });

    it('should store maps on load success and select the first map when none is selected', () => {
        // Arrange
        const maps = [
            buildCampaignMap({ id: 'map-b', name: 'Zebra' }),
            buildCampaignMap({ id: 'map-a', name: 'Ashfall' })
        ];

        // Act
        const state = mapsReducer(INITIAL_MAPS_STATE, MapsActions.loadMaps.success({ maps }));

        // Assert
        expect(state.maps).toEqual(maps);
        expect(state.mapsStatus).toBe(ApiCallStatus.Success);
        expect(state.selectedMapId).toBe('map-b');
    });

    it('should keep an existing selection when it is still present, and recover when it disappears', () => {
        // Arrange
        const first = mapsReducer(
            INITIAL_MAPS_STATE,
            MapsActions.loadMaps.success({
                maps: [buildCampaignMap({ id: 'map-a' }), buildCampaignMap({ id: 'map-b' })]
            })
        );

        // Act
        const retained = mapsReducer(
            first,
            MapsActions.loadMaps.success({
                maps: [buildCampaignMap({ id: 'map-a' }), buildCampaignMap({ id: 'map-b' })]
            })
        );
        const kept = mapsReducer(first, MapsActions.loadMaps.success({ maps: [buildCampaignMap({ id: 'map-b' })] }));
        const recovered = mapsReducer(
            { ...first, selectedMapId: 'missing' },
            MapsActions.loadMaps.success({ maps: [buildCampaignMap({ id: 'map-a' })] })
        );
        const empty = mapsReducer(first, MapsActions.loadMaps.success({ maps: [] }));

        // Assert
        expect(retained.selectedMapId).toBe('map-a');
        expect(kept.selectedMapId).toBe('map-b');
        expect(recovered.selectedMapId).toBe('map-a');
        expect(empty.selectedMapId).toBeNull();
    });

    it('should record the error when loading fails', () => {
        // Arrange
        const action = MapsActions.loadMaps.failure({ error: 'offline' });

        // Act
        const state = mapsReducer(INITIAL_MAPS_STATE, action);

        // Assert
        expect(state.mapsStatus).toBe(ApiCallStatus.Failed);
        expect(state.error).toBe('offline');
    });

    it('should insert a created map sorted by name and select it', () => {
        // Arrange
        const seeded = seededState([buildCampaignMap({ id: 'zzz', name: 'Zebra' })]);
        const created = buildCampaignMap({ id: 'aaa', name: 'Ashfall' });

        // Act
        const state = mapsReducer(seeded, MapsActions.createMap.success({ map: created }));

        // Assert
        expect(state.maps.map((map) => map.id)).toEqual(['aaa', 'zzz']);
        expect(state.selectedMapId).toBe('aaa');
    });

    it('should replace and re-sort a renamed map', () => {
        // Arrange
        const seeded = seededState([
            buildCampaignMap({ id: 'a', name: 'Ashfall' }),
            buildCampaignMap({ id: 'b', name: 'Cinderrow' })
        ]);
        const renamed = buildCampaignMap({ id: 'a', name: 'Zebra' });

        // Act
        const state = mapsReducer(seeded, MapsActions.updateMap.success({ map: renamed }));

        // Assert
        expect(state.maps.map((map) => map.id)).toEqual(['b', 'a']);
        expect(state.maps[1].name).toBe('Zebra');
    });

    it('should remove a deleted map and pick the next available map', () => {
        // Arrange
        const seeded = seededState([buildCampaignMap({ id: 'a' }), buildCampaignMap({ id: 'b' })]);
        const selectingB = mapsReducer(seeded, MapsActions.selectMap({ mapId: 'b' }));

        // Act
        const state = mapsReducer(selectingB, MapsActions.deleteMap.success({ id: 'b' }));
        const allGone = mapsReducer(
            { ...state, maps: [buildCampaignMap({ id: 'a' })], selectedMapId: 'a' },
            MapsActions.deleteMap.success({ id: 'a' })
        );

        // Assert
        expect(state.maps.map((map) => map.id)).toEqual(['a']);
        expect(state.selectedMapId).toBe('a');
        expect(allGone.maps).toEqual([]);
        expect(allGone.selectedMapId).toBeNull();
    });

    it('should keep the current selection when a different map is deleted', () => {
        // Arrange
        const seeded = seededState([buildCampaignMap({ id: 'a' }), buildCampaignMap({ id: 'b' })], 'a');

        // Act
        const state = mapsReducer(seeded, MapsActions.deleteMap.success({ id: 'b' }));

        // Assert
        expect(state.maps.map((map) => map.id)).toEqual(['a']);
        expect(state.selectedMapId).toBe('a');
    });

    it('should replace a map after its image is uploaded or removed', () => {
        // Arrange
        const seeded = seededState([buildCampaignMap({ id: 'map-1', imageUpdatedAt: null })]);
        const withImage = buildCampaignMap({ id: 'map-1', imageUpdatedAt: '2026-12-02T00:00:00.000Z' });

        // Act
        const uploaded = mapsReducer(seeded, MapsActions.uploadMapImage.success({ map: withImage }));
        const removed = mapsReducer(uploaded, MapsActions.removeMapImage.success({ map: buildCampaignMap() }));

        // Assert
        expect(uploaded.maps[0].imageUpdatedAt).toBe('2026-12-02T00:00:00.000Z');
        expect(removed.maps[0].imageUpdatedAt).toBeNull();
    });

    it('should append a created pin to its map only', () => {
        // Arrange
        const seeded = seededState([
            buildCampaignMap({ id: 'map-1', pins: [] }),
            buildCampaignMap({ id: 'map-2', pins: [buildMapPin({ id: 'other-pin' })] })
        ]);
        const pin = buildMapPin({ id: 'pin-2', label: 'Choirstep' });

        // Act
        const state = mapsReducer(seeded, MapsActions.addPin.success({ mapId: 'map-1', pin }));

        // Assert
        expect(state.maps[0].pins).toEqual([pin]);
        expect(state.maps[1].pins.map((candidate) => candidate.id)).toEqual(['other-pin']);
    });

    it('should replace an updated pin in its map', () => {
        // Arrange
        const seeded = seededState([
            buildCampaignMap({
                id: 'map-1',
                pins: [buildMapPin({ id: 'pin-1', label: 'Old' }), buildMapPin({ id: 'pin-2', label: 'Other' })]
            })
        ]);
        const updated = buildMapPin({ id: 'pin-1', label: 'New' });

        // Act
        const state = mapsReducer(seeded, MapsActions.updatePin.success({ mapId: 'map-1', pin: updated }));

        // Assert
        expect(state.maps[0].pins[0].label).toBe('New');
        expect(state.maps[0].pins[1].label).toBe('Other');
    });

    it('should filter a deleted pin out of its map', () => {
        // Arrange
        const seeded = seededState([
            buildCampaignMap({
                id: 'map-1',
                pins: [buildMapPin({ id: 'pin-1' }), buildMapPin({ id: 'pin-2' })]
            })
        ]);

        // Act
        const state = mapsReducer(seeded, MapsActions.deletePin.success({ mapId: 'map-1', pinId: 'pin-1' }));

        // Assert
        expect(state.maps[0].pins.map((pin) => pin.id)).toEqual(['pin-2']);
    });

    it('should select a map explicitly and ignore an unknown map when the list is loaded', () => {
        // Arrange
        const seeded = seededState([buildCampaignMap({ id: 'map-1' }), buildCampaignMap({ id: 'map-2' })]);

        // Act
        const selected = mapsReducer(seeded, MapsActions.selectMap({ mapId: 'map-2' }));
        const unknown = mapsReducer(selected, MapsActions.selectMap({ mapId: 'missing' }));

        // Assert
        expect(selected.selectedMapId).toBe('map-2');
        expect(unknown.selectedMapId).toBe('missing');
        expect(mapsReducer(seeded, MapsActions.selectMap({ mapId: null })).selectedMapId).toBeNull();
    });

    it.each([
        ['createMap', MapsActions.createMap.failure({ error: 'taken' })],
        ['updateMap', MapsActions.updateMap.failure({ error: 'taken' })],
        ['deleteMap', MapsActions.deleteMap.failure({ error: 'locked' })],
        ['uploadMapImage', MapsActions.uploadMapImage.failure({ error: 'too big' })],
        ['removeMapImage', MapsActions.removeMapImage.failure({ error: 'gone' })],
        ['addPin', MapsActions.addPin.failure({ error: 'bad pin' })],
        ['updatePin', MapsActions.updatePin.failure({ error: 'bad pin' })],
        ['deletePin', MapsActions.deletePin.failure({ error: 'gone' })]
    ] as Array<[string, Action]>)('should record the error when %s fails', (_label, action) => {
        // Act
        const state = mapsReducer(INITIAL_MAPS_STATE, action);

        // Assert
        expect(state.error).toBe((action as { error: string }).error);
    });

    it('should not mutate the previous state', () => {
        // Act
        const state = mapsReducer(INITIAL_MAPS_STATE, MapsActions.loadMaps.request({}));

        // Assert
        expect(state === INITIAL_MAPS_STATE).toBe(false);
        expect(INITIAL_MAPS_STATE.mapsStatus).toBe(ApiCallStatus.Idle);
    });

    it.each([
        ['campaignActivated', AuthActions.campaignActivated({ slug: 'other' })],
        ['logout.success', AuthActions.logout.success({})],
        ['sessionExpired', AuthActions.sessionExpired()],
        ['resetPassword.success', AuthActions.resetPassword.success({})]
    ] as Array<[string, Action]>)('should reset the maps on %s', (_label, action) => {
        // Arrange
        const populated = mapsReducer(INITIAL_MAPS_STATE, MapsActions.loadMaps.success({ maps: [buildCampaignMap()] }));

        // Act
        const state = mapsReducer(populated, action);

        // Assert
        expect(state).toEqual(INITIAL_MAPS_STATE);
    });
});
