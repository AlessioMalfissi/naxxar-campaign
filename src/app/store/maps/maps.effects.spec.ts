import { TestBed } from '@angular/core/testing';
import { provideMockActions } from '@ngrx/effects/testing';
import { Action } from '@ngrx/store';
import { Observable, of, ReplaySubject, throwError } from 'rxjs';

import { MapsApiService } from '@core/services/maps-api.service';
import { buildCampaignMap, buildMapPin } from '@testing/map.fixtures';
import * as MapsActions from './maps.actions';
import { MapsEffects } from './maps.effects';

describe('MapsEffects', () => {
    let actions$: ReplaySubject<Action>;
    let effects: MapsEffects;
    let mapsApi: jest.Mocked<
        Pick<
            MapsApiService,
            | 'loadMaps'
            | 'loadMap'
            | 'createMap'
            | 'updateMap'
            | 'deleteMap'
            | 'uploadImage'
            | 'removeImage'
            | 'addPin'
            | 'updatePin'
            | 'deletePin'
        >
    >;

    const dispatched = <T>(source: Observable<T>): Promise<T> =>
        new Promise<T>((resolve) => source.subscribe((action) => resolve(action)));

    beforeEach(() => {
        // Arrange
        actions$ = new ReplaySubject<Action>(1);
        mapsApi = {
            loadMaps: jest.fn(),
            loadMap: jest.fn(),
            createMap: jest.fn(),
            updateMap: jest.fn(),
            deleteMap: jest.fn(),
            uploadImage: jest.fn(),
            removeImage: jest.fn(),
            addPin: jest.fn(),
            updatePin: jest.fn(),
            deletePin: jest.fn()
        };

        TestBed.configureTestingModule({
            providers: [MapsEffects, provideMockActions(() => actions$), { provide: MapsApiService, useValue: mapsApi }]
        });

        effects = TestBed.inject(MapsEffects);
    });

    it('should map loaded maps onto a success action', async () => {
        // Arrange
        const maps = [buildCampaignMap()];
        mapsApi.loadMaps.mockReturnValue(of(maps));
        actions$.next(MapsActions.loadMaps.request({}));

        // Act
        const result = await dispatched(effects.loadMaps$);

        // Assert
        expect(result).toEqual(MapsActions.loadMaps.success({ maps }));
    });

    it('should map a load error onto a failure action', async () => {
        // Arrange
        mapsApi.loadMaps.mockReturnValue(throwError(() => new Error('offline')));
        actions$.next(MapsActions.loadMaps.request({}));

        // Act
        const result = await dispatched(effects.loadMaps$);

        // Assert
        expect(result).toEqual(MapsActions.loadMaps.failure({ error: "Couldn't load the maps. Retry." }));
    });

    it('should request a map to be created with its name', async () => {
        // Arrange
        const map = buildCampaignMap({ name: 'Cinderrow' });
        mapsApi.createMap.mockReturnValue(of(map));
        actions$.next(MapsActions.createMap.request({ name: 'Cinderrow', description: 'A border town.' }));

        // Act
        const result = await dispatched(effects.createMap$);

        // Assert
        expect(mapsApi.createMap).toHaveBeenCalledWith('Cinderrow', 'A border town.');
        expect(result).toEqual(MapsActions.createMap.success({ map }));
    });

    it('should surface the create error message', async () => {
        // Arrange
        mapsApi.createMap.mockReturnValue(throwError(() => new Error('bad name')));
        actions$.next(MapsActions.createMap.request({ name: '' }));

        // Act
        const result = await dispatched(effects.createMap$);

        // Assert
        expect(result).toEqual(MapsActions.createMap.failure({ error: 'bad name' }));
    });

    it('should request a rename with the id and name', async () => {
        // Arrange
        const map = buildCampaignMap({ name: 'Old Ashfall' });
        mapsApi.updateMap.mockReturnValue(of(map));
        actions$.next(MapsActions.updateMap.request({ id: map.id, changes: { name: 'Old Ashfall' } }));

        // Act
        const result = await dispatched(effects.updateMap$);

        // Assert
        expect(mapsApi.updateMap).toHaveBeenCalledWith(map.id, { name: 'Old Ashfall' });
        expect(result).toEqual(MapsActions.updateMap.success({ map }));
    });

    it('should surface the rename error message', async () => {
        // Arrange
        mapsApi.updateMap.mockReturnValue(throwError(() => new Error('gone')));
        actions$.next(MapsActions.updateMap.request({ id: 'map-1', changes: { name: 'Nope' } }));

        // Act
        const result = await dispatched(effects.updateMap$);

        // Assert
        expect(result).toEqual(MapsActions.updateMap.failure({ error: 'gone' }));
    });

    it('should confirm a map deletion', async () => {
        // Arrange
        mapsApi.deleteMap.mockReturnValue(of('map-1'));
        actions$.next(MapsActions.deleteMap.request({ id: 'map-1' }));

        // Act
        const result = await dispatched(effects.deleteMap$);

        // Assert
        expect(result).toEqual(MapsActions.deleteMap.success({ id: 'map-1' }));
    });

    it('should surface the map delete error message', async () => {
        // Arrange
        mapsApi.deleteMap.mockReturnValue(throwError(() => new Error('locked')));
        actions$.next(MapsActions.deleteMap.request({ id: 'map-1' }));

        // Act
        const result = await dispatched(effects.deleteMap$);

        // Assert
        expect(result).toEqual(MapsActions.deleteMap.failure({ error: 'locked' }));
    });

    it('should upload a map image', async () => {
        // Arrange
        const map = buildCampaignMap({ imageUpdatedAt: '2026-12-02T00:00:00.000Z' });
        mapsApi.uploadImage.mockReturnValue(of(map));
        actions$.next(
            MapsActions.uploadMapImage.request({
                id: 'map-1',
                image: 'data:image/png;base64,abc',
                thumbnail: 'data:image/webp;base64,thumb'
            })
        );

        // Act
        const result = await dispatched(effects.uploadMapImage$);

        // Assert
        expect(mapsApi.uploadImage).toHaveBeenCalledWith(
            'map-1',
            'data:image/png;base64,abc',
            'data:image/webp;base64,thumb'
        );
        expect(result).toEqual(MapsActions.uploadMapImage.success({ map }));
    });

    it('should surface the image upload error message', async () => {
        // Arrange
        mapsApi.uploadImage.mockReturnValue(throwError(() => new Error('too big')));
        actions$.next(MapsActions.uploadMapImage.request({ id: 'map-1', image: 'nope' }));

        // Act
        const result = await dispatched(effects.uploadMapImage$);

        // Assert
        expect(result).toEqual(MapsActions.uploadMapImage.failure({ error: 'too big' }));
    });

    it('should remove a map image', async () => {
        // Arrange
        const map = buildCampaignMap();
        mapsApi.removeImage.mockReturnValue(of(map));
        actions$.next(MapsActions.removeMapImage.request({ id: 'map-1' }));

        // Act
        const result = await dispatched(effects.removeMapImage$);

        // Assert
        expect(mapsApi.removeImage).toHaveBeenCalledWith('map-1');
        expect(result).toEqual(MapsActions.removeMapImage.success({ map }));
    });

    it('should surface the image removal error message', async () => {
        // Arrange
        mapsApi.removeImage.mockReturnValue(throwError(() => new Error('gone')));
        actions$.next(MapsActions.removeMapImage.request({ id: 'map-1' }));

        // Act
        const result = await dispatched(effects.removeMapImage$);

        // Assert
        expect(result).toEqual(MapsActions.removeMapImage.failure({ error: 'gone' }));
    });

    it('should add a pin with its map id and payload', async () => {
        // Arrange
        const pin = buildMapPin({ id: 'pin-2' });
        mapsApi.addPin.mockReturnValue(of(pin));
        actions$.next(MapsActions.addPin.request({ mapId: 'map-1', pin: { x: 10, y: 20, label: 'A', entryId: null } }));

        // Act
        const result = await dispatched(effects.addPin$);

        // Assert
        expect(mapsApi.addPin).toHaveBeenCalledWith('map-1', { x: 10, y: 20, label: 'A', entryId: null });
        expect(result).toEqual(MapsActions.addPin.success({ mapId: 'map-1', pin }));
    });

    it('should surface the add-pin error message', async () => {
        // Arrange
        mapsApi.addPin.mockReturnValue(throwError(() => new Error('bad pin')));
        actions$.next(MapsActions.addPin.request({ mapId: 'map-1', pin: { x: 1, y: 1, label: 'A' } }));

        // Act
        const result = await dispatched(effects.addPin$);

        // Assert
        expect(result).toEqual(MapsActions.addPin.failure({ error: 'bad pin' }));
    });

    it('should update a pin with the map id, pin id and changes', async () => {
        // Arrange
        const pin = buildMapPin({ label: 'New' });
        mapsApi.updatePin.mockReturnValue(of(pin));
        actions$.next(MapsActions.updatePin.request({ mapId: 'map-1', pinId: 'pin-1', changes: { label: 'New' } }));

        // Act
        const result = await dispatched(effects.updatePin$);

        // Assert
        expect(mapsApi.updatePin).toHaveBeenCalledWith('map-1', 'pin-1', { label: 'New' });
        expect(result).toEqual(MapsActions.updatePin.success({ mapId: 'map-1', pin }));
    });

    it('should surface the update-pin error message', async () => {
        // Arrange
        mapsApi.updatePin.mockReturnValue(throwError(() => new Error('gone')));
        actions$.next(MapsActions.updatePin.request({ mapId: 'map-1', pinId: 'pin-1', changes: { x: 2 } }));

        // Act
        const result = await dispatched(effects.updatePin$);

        // Assert
        expect(result).toEqual(MapsActions.updatePin.failure({ error: 'gone' }));
    });

    it('should confirm a pin deletion', async () => {
        // Arrange
        mapsApi.deletePin.mockReturnValue(of({ mapId: 'map-1', pinId: 'pin-1' }));
        actions$.next(MapsActions.deletePin.request({ mapId: 'map-1', pinId: 'pin-1' }));

        // Act
        const result = await dispatched(effects.deletePin$);

        // Assert
        expect(result).toEqual(MapsActions.deletePin.success({ mapId: 'map-1', pinId: 'pin-1' }));
    });

    it('should surface the delete-pin error message', async () => {
        // Arrange
        mapsApi.deletePin.mockReturnValue(throwError(() => new Error('gone')));
        actions$.next(MapsActions.deletePin.request({ mapId: 'map-1', pinId: 'pin-1' }));

        // Act
        const result = await dispatched(effects.deletePin$);

        // Assert
        expect(result).toEqual(MapsActions.deletePin.failure({ error: 'gone' }));
    });
});
