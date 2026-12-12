import { ApiCallStatus } from '@core/models';
import { buildCampaignMap } from '@testing/map.fixtures';
import {
    selectHasMaps,
    selectMapCount,
    selectMapPins,
    selectMaps,
    selectMapsError,
    selectMapsLoading,
    selectSelectedMap,
    selectSelectedMapId
} from './maps.selectors';
import { IMapsState, INITIAL_MAPS_STATE } from './maps.state';

const buildState = (overrides: Partial<IMapsState> = {}): IMapsState => ({
    ...INITIAL_MAPS_STATE,
    ...overrides
});

describe('mapsSelectors', () => {
    it('should expose the map list and error', () => {
        // Arrange
        const maps = [buildCampaignMap()];
        const state = buildState({ maps, error: 'offline' });

        // Act
        const projected = {
            maps: selectMaps.projector(state),
            error: selectMapsError.projector(state)
        };

        // Assert
        expect(projected.maps).toEqual(maps);
        expect(projected.error).toBe('offline');
    });

    it('should report loading while the call is pending', () => {
        // Arrange
        const state = buildState({ mapsStatus: ApiCallStatus.Pending });

        // Act
        const loading = selectMapsLoading.projector(state);

        // Assert
        expect(loading).toBe(true);
    });

    it('should expose the selected map id and resolve it against the list', () => {
        // Arrange
        const maps = [buildCampaignMap({ id: 'a' }), buildCampaignMap({ id: 'b' })];
        const state = buildState({ maps, selectedMapId: 'b' });

        // Act
        const selectedId = selectSelectedMapId.projector(state);
        const selected = selectSelectedMap.projector(state);

        // Assert
        expect(selectedId).toBe('b');
        expect(selected!.id).toBe('b');
    });

    it('should return null when nothing is selected or the selection is missing', () => {
        // Arrange
        const maps = [buildCampaignMap({ id: 'a' })];

        // Act
        const none = selectSelectedMap.projector(buildState({ maps, selectedMapId: null }));
        const missing = selectSelectedMap.projector(buildState({ maps, selectedMapId: 'gone' }));

        // Assert
        expect(none).toBeNull();
        expect(missing).toBeNull();
    });

    it('should expose the selected map pins, defaulting to an empty list', () => {
        // Arrange
        const pins = buildCampaignMap({ pins: [] }).pins;

        // Act
        const empty = selectMapPins.projector(null);
        const selected = selectMapPins.projector(buildCampaignMap());

        // Assert
        expect(empty).toEqual([]);
        expect(selected.length).toBe(1);
        expect(pins).toEqual([]);
    });

    it('should count maps and pins and report whether any maps exist', () => {
        // Arrange
        const maps = [buildCampaignMap({ id: 'a', pins: [] }), buildCampaignMap({ id: 'b', pins: [] })];

        // Act
        const mapCount = selectMapCount.projector(maps);
        const hasMaps = selectHasMaps.projector(maps);
        const noMaps = selectHasMaps.projector([]);

        // Assert
        expect(mapCount).toBe(2);
        expect(hasMaps).toBe(true);
        expect(noMaps).toBe(false);
    });
});
