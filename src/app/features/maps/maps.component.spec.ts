import { Dialog } from '@angular/cdk/dialog';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideMockActions } from '@ngrx/effects/testing';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { Action } from '@ngrx/store';
import { of, Subject } from 'rxjs';

import { MapsApiService } from '@core/services/maps-api.service';
import { ModalService } from '@shared/modal/modal.service';
import { selectCanEditCampaignContent } from '@store/codex/codex.selectors';
import * as MapsActions from '@store/maps/maps.actions';
import { selectMaps, selectMapsError, selectMapsLoading } from '@store/maps/maps.selectors';
import { buildCampaignMap, buildMapPin } from '@testing/map.fixtures';
import { MapViewerComponent } from './map-viewer.component';
import { MapsComponent } from './maps.component';

describe('MapsComponent', () => {
    let fixture: ComponentFixture<MapsComponent>;
    let component: MapsComponent;
    let store: MockStore;
    let actions$: Subject<Action>;
    let dialog: { open: jest.Mock };
    let modalService: { mapDetails: jest.Mock; confirm: jest.Mock };
    let mapsApi: { thumbnailUrl: jest.Mock };

    const map = buildCampaignMap({
        id: 'map-1',
        name: 'Ashfall',
        description: 'The city and its ash road.',
        imageUpdatedAt: '2026-12-02T00:00:00.000Z',
        thumbnailUpdatedAt: '2026-12-02T00:00:00.000Z',
        updatedAt: '2026-12-02T00:00:00.000Z',
        pins: [buildMapPin({ label: 'The Weighhouse' }), buildMapPin({ id: 'pin-2', label: 'The Choirstep' })]
    });

    const configure = async (canEdit = true) => {
        actions$ = new Subject<Action>();
        dialog = { open: jest.fn().mockReturnValue({ closed: new Subject() }) };
        modalService = {
            mapDetails: jest.fn().mockReturnValue(new Subject()),
            confirm: jest.fn().mockReturnValue(new Subject())
        };
        mapsApi = { thumbnailUrl: jest.fn().mockReturnValue('/api/campaigns/naxxar/maps/map-1/thumbnail?v=1') };

        await TestBed.configureTestingModule({
            imports: [MapsComponent, NoopAnimationsModule],
            providers: [
                provideMockStore({ initialState: {} }),
                provideMockActions(() => actions$),
                { provide: Dialog, useValue: dialog },
                { provide: ModalService, useValue: modalService },
                { provide: MapsApiService, useValue: mapsApi }
            ]
        }).compileComponents();

        store = TestBed.inject(MockStore);
        store.overrideSelector(selectMaps, [map]);
        store.overrideSelector(selectMapsLoading, false);
        store.overrideSelector(selectMapsError, null);
        store.overrideSelector(selectCanEditCampaignContent, canEdit);

        fixture = TestBed.createComponent(MapsComponent);
        component = fixture.componentInstance;
        store.refreshState();
    };

    const cards = (): HTMLElement[] => [
        ...(fixture.nativeElement.querySelectorAll('.cdx-map-card:not(.cdx-map-card-add)') as NodeListOf<HTMLElement>)
    ];

    it('should request the maps on init', async () => {
        // Arrange
        await configure();
        const dispatchSpy = jest.spyOn(store, 'dispatch');

        // Act
        component.ngOnInit();

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(MapsActions.loadMaps.request({}));
    });

    it('should render one card per map with its description, pins and updated date', async () => {
        // Arrange
        await configure();

        // Act
        fixture.detectChanges();
        const card = cards()[0];

        // Assert
        expect(cards().length).toBe(1);
        expect(card.textContent).toContain('Ashfall');
        expect(card.textContent).toContain('The city and its ash road.');
        expect(card.textContent).toContain('2 pins');
        expect(card.textContent).toContain('02/12/2026');
    });

    it('should load the thumbnail through the API for maps with an image', async () => {
        // Arrange
        await configure();

        // Act
        fixture.detectChanges();
        const image = cards()[0].querySelector('img') as HTMLImageElement;

        // Assert
        expect(mapsApi.thumbnailUrl).toHaveBeenCalledWith(map);
        expect(image.getAttribute('src')).toBe('/api/campaigns/naxxar/maps/map-1/thumbnail?v=1');
    });

    it('should fall back to the map icon when the map has no image', async () => {
        // Arrange
        await configure();
        store.overrideSelector(selectMaps, [buildCampaignMap({ imageUpdatedAt: null, thumbnailUpdatedAt: null })]);
        store.refreshState();

        // Act
        fixture.detectChanges();

        // Assert
        expect(cards()[0].querySelector('img')).toBeNull();
        expect(cards()[0].querySelector('mat-icon')!.textContent).toContain('map');
    });

    it('should fall back to the map icon when the thumbnail fails to load', async () => {
        // Arrange
        await configure();
        fixture.detectChanges();

        // Act
        cards()[0].querySelector('img')!.dispatchEvent(new Event('error'));
        fixture.detectChanges();

        // Assert
        expect(cards()[0].querySelector('img')).toBeNull();
        expect(cards()[0].querySelector('mat-icon')!.textContent).toContain('map');
    });

    it('should open the viewer for the clicked card', async () => {
        // Arrange
        await configure();
        fixture.detectChanges();

        // Act
        cards()[0].click();

        // Assert
        expect(dialog.open).toHaveBeenCalledWith(
            MapViewerComponent,
            expect.objectContaining({ data: { mapId: 'map-1' }, panelClass: 'cdx-map-viewer-panel' })
        );
    });

    it('should show the add card and card actions for editors', async () => {
        // Arrange
        await configure(true);

        // Act
        fixture.detectChanges();

        // Assert
        expect(fixture.nativeElement.querySelector('[data-help="maps-add"]')).not.toBeNull();
        expect(cards()[0].querySelector('[aria-label="Edit map details"]')).not.toBeNull();
        expect(cards()[0].querySelector('[aria-label="Delete map"]')).not.toBeNull();
    });

    it('should hide the add card and card actions from players', async () => {
        // Arrange
        await configure(false);

        // Act
        fixture.detectChanges();

        // Assert
        expect(fixture.nativeElement.querySelector('[data-help="maps-add"]')).toBeNull();
        expect(cards()[0].querySelector('[aria-label="Delete map"]')).toBeNull();
    });

    it('should tell players when the campaign has no maps', async () => {
        // Arrange
        await configure(false);
        store.overrideSelector(selectMaps, []);
        store.refreshState();

        // Act
        fixture.detectChanges();

        // Assert
        expect(fixture.nativeElement.textContent as string).toContain('No maps yet.');
    });

    it('should create a map from the add card and open it on success', async () => {
        // Arrange
        await configure();
        modalService.mapDetails.mockReturnValue(of({ name: 'Cinderrow', description: 'A border town.' }));
        fixture.detectChanges();
        const dispatchSpy = jest.spyOn(store, 'dispatch');

        // Act
        (fixture.nativeElement.querySelector('[data-help="maps-add"]') as HTMLElement).click();

        // Assert
        expect(modalService.mapDetails).toHaveBeenCalledWith(
            expect.objectContaining({ title: 'New map', confirmLabel: 'Create map' })
        );
        expect(dispatchSpy).toHaveBeenCalledWith(
            MapsActions.createMap.request({ name: 'Cinderrow', description: 'A border town.' })
        );

        // Act: the effect reports the new map
        const created = buildCampaignMap({ id: 'map-2', name: 'Cinderrow' });
        actions$.next(MapsActions.createMap.success({ map: created }));

        // Assert
        expect(dialog.open).toHaveBeenCalledWith(
            MapViewerComponent,
            expect.objectContaining({ data: { mapId: 'map-2' } })
        );
    });

    it('should dispatch an update with the edited details', async () => {
        // Arrange
        await configure();
        modalService.mapDetails.mockReturnValue(of({ name: 'Old Ashfall', description: 'Burned.' }));
        fixture.detectChanges();
        const dispatchSpy = jest.spyOn(store, 'dispatch');

        // Act
        cards()[0]
            .querySelector('[aria-label="Edit map details"]')!
            .dispatchEvent(new MouseEvent('click', { bubbles: true }));

        // Assert
        expect(modalService.mapDetails).toHaveBeenCalledWith(
            expect.objectContaining({ name: 'Ashfall', description: 'The city and its ash road.' })
        );
        expect(dispatchSpy).toHaveBeenCalledWith(
            MapsActions.updateMap.request({ id: 'map-1', changes: { name: 'Old Ashfall', description: 'Burned.' } })
        );
        expect(dialog.open).not.toHaveBeenCalled();
    });

    it('should dispatch a delete only after confirmation', async () => {
        // Arrange
        await configure();
        modalService.confirm.mockReturnValue(of(true));
        fixture.detectChanges();
        const dispatchSpy = jest.spyOn(store, 'dispatch');

        // Act
        cards()[0]
            .querySelector('[aria-label="Delete map"]')!
            .dispatchEvent(new MouseEvent('click', { bubbles: true }));

        // Assert
        expect(modalService.confirm).toHaveBeenCalledWith(
            expect.objectContaining({ title: 'Delete map?', danger: true })
        );
        expect(dispatchSpy).toHaveBeenCalledWith(MapsActions.deleteMap.request({ id: 'map-1' }));
    });

    it('should surface a load error', async () => {
        // Arrange
        await configure();
        store.overrideSelector(selectMapsError, "Couldn't load the maps. Retry.");
        store.refreshState();

        // Act
        fixture.detectChanges();

        // Assert
        expect((fixture.nativeElement.querySelector('[role="alert"]') as HTMLElement).textContent).toContain(
            "Couldn't load the maps. Retry."
        );
    });
});
