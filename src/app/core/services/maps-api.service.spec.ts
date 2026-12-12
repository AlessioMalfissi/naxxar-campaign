import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { ICampaignMap, ICampaignMapPin } from '@core/models';
import { buildCampaignMap, buildMapPin } from '@testing/map.fixtures';
import { CampaignContextService } from './campaign-context.service';
import { MapsApiService } from './maps-api.service';

describe('MapsApiService', () => {
    let service: MapsApiService;
    let httpMock: HttpTestingController;
    let campaignSlug = 'naxxar';

    beforeEach(() => {
        // Arrange
        campaignSlug = 'naxxar';
        TestBed.configureTestingModule({
            providers: [
                provideHttpClient(),
                provideHttpClientTesting(),
                {
                    provide: CampaignContextService,
                    useValue: { baseUrl: () => `/api/campaigns/${campaignSlug}` }
                }
            ]
        });
        service = TestBed.inject(MapsApiService);
        httpMock = TestBed.inject(HttpTestingController);
    });

    afterEach(() => {
        httpMock.verify();
    });

    it('should list maps', () => {
        // Arrange
        let maps: ICampaignMap[] = [];
        service.loadMaps().subscribe((result) => (maps = result));

        // Act
        httpMock.expectOne('/api/campaigns/naxxar/maps').flush([buildCampaignMap()]);

        // Assert
        expect(maps.length).toBe(1);
        expect(maps[0].name).toBe('Ashfall');
    });

    it('should load a single map', () => {
        // Arrange
        let map: ICampaignMap | null = null;

        // Act
        service.loadMap('map-1').subscribe((result) => (map = result));
        httpMock.expectOne('/api/campaigns/naxxar/maps/map-1').flush(buildCampaignMap());

        // Assert
        expect(map!.id).toBe('map-1');
    });

    it('should POST a new map', () => {
        // Arrange
        let created: ICampaignMap | null = null;

        // Act
        service.createMap('Cinderrow', 'A border town.').subscribe((result) => (created = result));
        const request = httpMock.expectOne('/api/campaigns/naxxar/maps');
        expect(request.request.method).toBe('POST');
        expect(request.request.body).toEqual({ name: 'Cinderrow', description: 'A border town.' });
        request.flush(buildCampaignMap({ id: 'map-2', name: 'Cinderrow' }));

        // Assert
        expect(created!.name).toBe('Cinderrow');
    });

    it('should surface the server error message when creating fails', () => {
        // Arrange
        let error: Error | null = null;

        // Act
        service.createMap('').subscribe({ error: (thrown: Error) => (error = thrown) });
        httpMock
            .expectOne('/api/campaigns/naxxar/maps')
            .flush({ error: 'Name is required.' }, { status: 400, statusText: 'Bad Request' });

        // Assert
        expect(error!.message).toBe('Name is required.');
    });

    it('should PATCH a map name and description', () => {
        // Arrange
        let updated: ICampaignMap | null = null;

        // Act
        service
            .updateMap('map-1', { name: 'Old Ashfall', description: 'Rebuilt after the fire.' })
            .subscribe((result) => (updated = result));
        const request = httpMock.expectOne('/api/campaigns/naxxar/maps/map-1');
        expect(request.request.method).toBe('PATCH');
        expect(request.request.body).toEqual({ name: 'Old Ashfall', description: 'Rebuilt after the fire.' });
        request.flush(buildCampaignMap({ name: 'Old Ashfall', description: 'Rebuilt after the fire.' }));

        // Assert
        expect(updated!.name).toBe('Old Ashfall');
        expect(updated!.description).toBe('Rebuilt after the fire.');
    });

    it('should DELETE a map by id', () => {
        // Arrange
        let deletedId = '';

        // Act
        service.deleteMap('map-1').subscribe((result) => (deletedId = result));
        const request = httpMock.expectOne('/api/campaigns/naxxar/maps/map-1');
        expect(request.request.method).toBe('DELETE');
        request.flush({ id: 'map-1' });

        // Assert
        expect(deletedId).toBe('map-1');
    });

    it('should PUT a data URL image and return the updated map', () => {
        // Arrange
        let updated: ICampaignMap | null = null;
        const image = 'data:image/png;base64,abc';

        // Act
        service.uploadImage('map-1', image).subscribe((result) => (updated = result));
        const request = httpMock.expectOne('/api/campaigns/naxxar/maps/map-1/image');
        expect(request.request.method).toBe('PUT');
        expect(request.request.body).toEqual({ image });
        request.flush(buildCampaignMap({ imageUpdatedAt: '2026-12-02T00:00:00.000Z' }));

        // Assert
        expect(updated!.imageUpdatedAt).toBe('2026-12-02T00:00:00.000Z');
    });

    it('should PUT the full image together with its card thumbnail', () => {
        // Arrange
        let updated: ICampaignMap | null = null;
        const image = 'data:image/webp;base64,full';
        const thumbnail = 'data:image/webp;base64,thumb';

        // Act
        service.uploadImage('map-1', image, thumbnail).subscribe((result) => (updated = result));
        const request = httpMock.expectOne('/api/campaigns/naxxar/maps/map-1/image');
        expect(request.request.body).toEqual({ image, thumbnail });
        request.flush(
            buildCampaignMap({
                imageUpdatedAt: '2026-12-02T00:00:00.000Z',
                thumbnailUpdatedAt: '2026-12-02T00:00:00.000Z'
            })
        );

        // Assert
        expect(updated!.thumbnailUpdatedAt).toBe('2026-12-02T00:00:00.000Z');
    });

    it('should DELETE a map image and return the updated map', () => {
        // Arrange
        let updated: ICampaignMap | null = null;

        // Act
        service.removeImage('map-1').subscribe((result) => (updated = result));
        const request = httpMock.expectOne('/api/campaigns/naxxar/maps/map-1/image');
        expect(request.request.method).toBe('DELETE');
        request.flush(buildCampaignMap());

        // Assert
        expect(updated!.imageUpdatedAt).toBeNull();
    });

    it('should surface the server error message when an image upload fails', () => {
        // Arrange
        let error: Error | null = null;

        // Act
        service.uploadImage('map-1', 'nope').subscribe({ error: (thrown: Error) => (error = thrown) });
        httpMock
            .expectOne('/api/campaigns/naxxar/maps/map-1/image')
            .flush(
                { error: 'The image must be a PNG, JPEG, WebP or GIF file.' },
                { status: 400, statusText: 'Bad Request' }
            );

        // Assert
        expect(error!.message).toBe('The image must be a PNG, JPEG, WebP or GIF file.');
    });

    it('should POST a pin with the supplied fields', () => {
        // Arrange
        let created: ICampaignMapPin | null = null;

        // Act
        service
            .addPin('map-1', { x: 10, y: 20, label: 'Choirstep', entryId: 'npcs:vaelith-corrun', color: '#123456' })
            .subscribe((result) => (created = result));
        const request = httpMock.expectOne('/api/campaigns/naxxar/maps/map-1/pins');
        expect(request.request.method).toBe('POST');
        expect(request.request.body).toEqual({
            x: 10,
            y: 20,
            label: 'Choirstep',
            entryId: 'npcs:vaelith-corrun',
            color: '#123456'
        });
        request.flush(buildMapPin({ id: 'pin-2', label: 'Choirstep' }));

        // Assert
        expect(created!.label).toBe('Choirstep');
    });

    it('should PATCH a pin with only the changed fields', () => {
        // Arrange
        let updated: ICampaignMapPin | null = null;

        // Act
        service
            .updatePin('map-1', 'pin-1', { label: 'Renamed', entryId: null })
            .subscribe((result) => (updated = result));
        const request = httpMock.expectOne('/api/campaigns/naxxar/maps/map-1/pins/pin-1');
        expect(request.request.method).toBe('PATCH');
        expect(request.request.body).toEqual({ label: 'Renamed', entryId: null });
        request.flush(buildMapPin({ label: 'Renamed', entryId: null }));

        // Assert
        expect(updated!.label).toBe('Renamed');
        expect(updated!.entryId).toBeNull();
    });

    it('should DELETE a pin and return both ids', () => {
        // Arrange
        let deleted: { mapId: string; pinId: string } | null = null;

        // Act
        service.deletePin('map-1', 'pin-1').subscribe((result) => (deleted = result));
        const request = httpMock.expectOne('/api/campaigns/naxxar/maps/map-1/pins/pin-1');
        expect(request.request.method).toBe('DELETE');
        request.flush({ id: 'pin-1' });

        // Assert
        expect(deleted).toEqual({ mapId: 'map-1', pinId: 'pin-1' });
    });

    it('should surface the server error message when a pin update fails', () => {
        // Arrange
        let error: Error | null = null;

        // Act
        service.updatePin('map-1', 'pin-1', { x: 5 }).subscribe({ error: (thrown: Error) => (error = thrown) });
        httpMock
            .expectOne('/api/campaigns/naxxar/maps/map-1/pins/pin-1')
            .flush({ error: 'Pin not found.' }, { status: 404, statusText: 'Not Found' });

        // Assert
        expect(error!.message).toBe('Pin not found.');
    });

    it('should fall back to a generic message when deleting a pin fails without a server message', () => {
        // Arrange
        let error: Error | null = null;

        // Act
        service.deletePin('map-1', 'pin-1').subscribe({ error: (thrown: Error) => (error = thrown) });
        httpMock
            .expectOne('/api/campaigns/naxxar/maps/map-1/pins/pin-1')
            .flush(null, { status: 500, statusText: 'Server Error' });

        // Assert
        expect(error!.message).toBe("Couldn't delete the pin. Retry.");
    });

    it('should build a cache-busting image URL from the map timestamp', () => {
        // Act
        const url = service.imageUrl(buildCampaignMap({ id: 'map 1', imageUpdatedAt: '2026-12-02T10:00:00.000Z' }));

        // Assert
        expect(url).toBe('/api/campaigns/naxxar/maps/map%201/image?v=2026-12-02T10%3A00%3A00.000Z');
    });

    it('should leave the image version empty when the map has no image timestamp', () => {
        // Act
        const url = service.imageUrl(buildCampaignMap({ id: 'map-1', imageUpdatedAt: null }));

        // Assert
        expect(url).toBe('/api/campaigns/naxxar/maps/map-1/image?v=');
    });

    it('should point cards at the thumbnail endpoint when one exists', () => {
        // Act
        const url = service.thumbnailUrl(
            buildCampaignMap({
                id: 'map-1',
                imageUpdatedAt: '2026-12-02T10:00:00.000Z',
                thumbnailUpdatedAt: '2026-12-03T10:00:00.000Z'
            })
        );

        // Assert
        expect(url).toBe('/api/campaigns/naxxar/maps/map-1/thumbnail?v=2026-12-03T10%3A00%3A00.000Z');
    });

    it('should fall back to the full image when a map has no thumbnail', () => {
        // Act
        const url = service.thumbnailUrl(
            buildCampaignMap({ id: 'map-1', imageUpdatedAt: '2026-12-02T10:00:00.000Z', thumbnailUpdatedAt: null })
        );

        // Assert
        expect(url).toBe('/api/campaigns/naxxar/maps/map-1/image?v=2026-12-02T10%3A00%3A00.000Z');
    });

    it('should read the campaign slug for every request', () => {
        // Arrange
        campaignSlug = 'other';

        // Act
        service.loadMaps().subscribe();
        const request = httpMock.expectOne('/api/campaigns/other/maps');

        // Assert
        expect(request.request.method).toBe('GET');
        request.flush([]);
    });
});
