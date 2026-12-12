import { DialogRef, DIALOG_DATA } from '@angular/cdk/dialog';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Router } from '@angular/router';
import { provideMockActions } from '@ngrx/effects/testing';
import { provideMockStore, MockStore } from '@ngrx/store/testing';
import { of, Subject } from 'rxjs';

import { CampaignContextService } from '@core/services/campaign-context.service';
import { MapsApiService } from '@core/services/maps-api.service';
import { prepareMapImage } from '@core/utils/map-image.util';
import { ModalService } from '@shared/modal/modal.service';
import { selectCanEditCampaignContent, selectVisibleEntries } from '@store/codex/codex.selectors';
import * as MapsActions from '@store/maps/maps.actions';
import { selectMaps } from '@store/maps/maps.selectors';
import { buildSummary } from '@testing/entry.fixtures';
import { buildCampaignMap, buildMapPin } from '@testing/map.fixtures';
import { MapViewerComponent } from './map-viewer.component';

jest.mock('@core/utils/map-image.util', () => ({
    MAX_MAP_IMAGE_BYTES: 10 * 1024 * 1024,
    prepareMapImage: jest.fn()
}));

const prepareMapImageMock = prepareMapImage as jest.Mock;

const rect = (width: number, height: number, left = 0, top = 0): DOMRect =>
    ({ width, height, left, top, right: width, bottom: height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;

describe('MapViewerComponent', () => {
    let fixture: ComponentFixture<MapViewerComponent>;
    let component: MapViewerComponent;
    let store: MockStore;
    let dialogRef: { close: jest.Mock };
    let modalService: { confirm: jest.Mock; mapDetails: jest.Mock };
    let router: { navigate: jest.Mock };
    let viewport: HTMLElement;
    let image: HTMLImageElement;

    const map = buildCampaignMap({
        id: 'map-1',
        name: 'Ashfall',
        description: 'The city and its ash road.',
        imageUpdatedAt: '2026-12-02T00:00:00.000Z',
        thumbnailUpdatedAt: '2026-12-02T00:00:00.000Z',
        pins: [buildMapPin({ label: 'The Weighhouse', entryId: 'places:ashfall-city' })]
    });

    beforeAll(() => {
        (globalThis as unknown as { PointerEvent: unknown }).PointerEvent = MouseEvent;
        Object.defineProperty(HTMLElement.prototype, 'setPointerCapture', { value: jest.fn(), configurable: true });
        Object.defineProperty(HTMLElement.prototype, 'releasePointerCapture', { value: jest.fn(), configurable: true });
        Object.defineProperty(HTMLElement.prototype, 'hasPointerCapture', { value: () => true, configurable: true });
    });

    const configure = async (canEdit = true, overrides: Partial<typeof map> = {}) => {
        dialogRef = { close: jest.fn() };
        modalService = {
            confirm: jest.fn().mockReturnValue(new Subject()),
            mapDetails: jest.fn().mockReturnValue(new Subject())
        };
        router = { navigate: jest.fn() };

        await TestBed.configureTestingModule({
            imports: [MapViewerComponent, NoopAnimationsModule],
            providers: [
                provideMockStore({ initialState: {} }),
                provideMockActions(() => new Subject()),
                { provide: DialogRef, useValue: dialogRef },
                { provide: DIALOG_DATA, useValue: { mapId: 'map-1' } },
                { provide: ModalService, useValue: modalService },
                { provide: MapsApiService, useValue: { imageUrl: () => '/api/maps/map-1/image?v=1' } },
                { provide: CampaignContextService, useValue: { slug: () => 'naxxar' } },
                { provide: Router, useValue: router }
            ]
        }).compileComponents();

        store = TestBed.inject(MockStore);
        store.overrideSelector(selectMaps, [{ ...map, ...overrides }]);
        store.overrideSelector(selectCanEditCampaignContent, canEdit);
        store.overrideSelector(selectVisibleEntries, []);

        fixture = TestBed.createComponent(MapViewerComponent);
        component = fixture.componentInstance;
        store.refreshState();
        fixture.detectChanges();

        viewport = fixture.nativeElement.querySelector('.cdx-viewer-viewport');
        jest.spyOn(viewport, 'getBoundingClientRect').mockReturnValue(rect(1000, 800));
        image = fixture.nativeElement.querySelector('.cdx-viewer-image');
        if (image !== null) {
            Object.defineProperty(image, 'naturalWidth', { value: 500, configurable: true });
            Object.defineProperty(image, 'naturalHeight', { value: 400, configurable: true });
            jest.spyOn(image, 'getBoundingClientRect').mockReturnValue(rect(500, 400));
            image.dispatchEvent(new Event('load'));
            fixture.detectChanges();
        }
    };

    afterEach(() => {
        jest.clearAllMocks();
        prepareMapImageMock.mockReset();
    });

    it('should render the map title, description, image and pins', async () => {
        // Act
        await configure();

        // Assert
        expect((fixture.nativeElement.querySelector('.cdx-viewer-title') as HTMLElement).textContent).toContain(
            'Ashfall'
        );
        expect(fixture.nativeElement.textContent as string).toContain('The city and its ash road.');
        expect(image.getAttribute('src')).toBe('/api/maps/map-1/image?v=1');
        expect((fixture.nativeElement.querySelectorAll('.cdx-viewer-pin') as NodeListOf<HTMLElement>).length).toBe(1);
    });

    it('should fit the map to the viewport when the image loads', async () => {
        // Act
        await configure();

        // Assert
        expect(component['transform']().zoom).toBeCloseTo(1.92);
        expect(component['transform']().x).toBeCloseTo(20);
        expect(component['transform']().y).toBeCloseTo(16);
        expect((fixture.nativeElement.querySelector('[data-help="maps-zoom"]') as HTMLElement).textContent).toContain(
            '192%'
        );
    });

    it('should zoom in and out with the toolbar buttons', async () => {
        // Arrange
        await configure();

        // Act
        (fixture.nativeElement.querySelector('[aria-label="Zoom in"]') as HTMLElement).click();
        fixture.detectChanges();

        // Assert
        expect(component['transform']().zoom).toBeCloseTo(2.4);
        expect((fixture.nativeElement.querySelector('[data-help="maps-zoom"]') as HTMLElement).textContent).toContain(
            '240%'
        );

        // Act
        (fixture.nativeElement.querySelector('[aria-label="Zoom out"]') as HTMLElement).click();

        // Assert
        expect(component['transform']().zoom).toBeCloseTo(1.92);
    });

    it('should clamp zoom at the maximum', async () => {
        // Arrange
        await configure();

        // Act
        component['zoomBy'](1000);

        // Assert
        expect(component['transform']().zoom).toBe(8);
    });

    it('should zoom with the wheel around the cursor', async () => {
        // Arrange
        await configure();
        const before = component['transform']();

        // Act
        viewport.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, clientX: 500, clientY: 400 }));

        // Assert
        expect(component['transform']().zoom).toBeGreaterThan(before.zoom);
    });

    it('should zoom with + and reset with 0 on the keyboard', async () => {
        // Arrange
        await configure();

        // Act
        window.dispatchEvent(new KeyboardEvent('keydown', { key: '+' }));
        const zoomed = component['transform']().zoom;
        window.dispatchEvent(new KeyboardEvent('keydown', { key: '0' }));

        // Assert
        expect(zoomed).toBeCloseTo(2.4);
        expect(component['transform']().zoom).toBeCloseTo(1.92);
    });

    it('should pan while dragging the map', async () => {
        // Arrange
        await configure();
        const start = component['transform']();

        // Act
        viewport.dispatchEvent(new MouseEvent('pointerdown', { clientX: 100, clientY: 100, button: 0 }));
        viewport.dispatchEvent(new MouseEvent('pointermove', { clientX: 160, clientY: 130 }));
        viewport.dispatchEvent(new MouseEvent('pointerup', { clientX: 160, clientY: 130 }));

        // Assert
        expect(component['transform']().x).toBeCloseTo(start.x + 60);
        expect(component['transform']().y).toBeCloseTo(start.y + 30);
        expect(component['dragging']()).toBe(false);
    });

    it('should place a pin at the clicked percentage of the image', async () => {
        // Arrange
        await configure();
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        (fixture.nativeElement.querySelector('[aria-label="Place pin"]') as HTMLElement).click();
        fixture.detectChanges();

        // Act
        viewport.dispatchEvent(new MouseEvent('click', { clientX: 250, clientY: 100 }));

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(
            MapsActions.addPin.request({
                mapId: 'map-1',
                pin: { x: 50, y: 25, label: 'New pin', entryId: null, color: '#97C459' }
            })
        );
        expect(component['placingPin']()).toBe(false);
    });

    it('should name a new pin after its linked entry when the label is empty', async () => {
        // Arrange
        await configure();
        store.overrideSelector(selectVisibleEntries, [
            buildSummary({ id: 'places:ashfall-city', title: 'Ashfall City' })
        ]);
        store.refreshState();
        fixture.detectChanges();
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        (fixture.nativeElement.querySelector('[aria-label="Place pin"]') as HTMLElement).click();
        fixture.detectChanges();

        // Act
        component['pinEntryId'].setValue('places:ashfall-city');
        viewport.dispatchEvent(new MouseEvent('click', { clientX: 250, clientY: 100 }));

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(
            MapsActions.addPin.request({
                mapId: 'map-1',
                pin: { x: 50, y: 25, label: 'Ashfall City', entryId: 'places:ashfall-city', color: '#97C459' }
            })
        );
    });

    it('should not open a linked entry while placing a pin', async () => {
        // Arrange
        await configure();
        (fixture.nativeElement.querySelector('[aria-label="Place pin"]') as HTMLElement).click();
        fixture.detectChanges();

        // Act
        (fixture.nativeElement.querySelector('.cdx-viewer-pin') as HTMLElement).click();

        // Assert
        expect(router.navigate).not.toHaveBeenCalled();
        expect(dialogRef.close).not.toHaveBeenCalled();
        expect(component['placingPin']()).toBe(true);
    });

    it('should edit a pin label, link and colour', async () => {
        // Arrange
        await configure();
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        (fixture.nativeElement.querySelector('[aria-label="Edit pin"]') as HTMLElement).click();
        fixture.detectChanges();

        // Act
        component['pinLabel'].setValue('The Old Weighhouse');
        component['pinEntryId'].setValue('npcs:vaelith-corrun');
        component['pinColor'].setValue('#D96C6C');
        (fixture.nativeElement.querySelectorAll('.cdx-viewer-pin-form-actions button')[0] as HTMLElement).click();

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(
            MapsActions.updatePin.request({
                mapId: 'map-1',
                pinId: 'pin-1',
                changes: {
                    label: 'The Old Weighhouse',
                    entryId: 'npcs:vaelith-corrun',
                    color: '#D96C6C'
                }
            })
        );
        expect(component['editingPin']()).toBeNull();
    });

    it('should prefill the form when editing an existing pin', async () => {
        // Arrange
        await configure();

        // Act
        (fixture.nativeElement.querySelector('[aria-label="Edit pin"]') as HTMLElement).click();
        fixture.detectChanges();

        // Assert
        expect(component['pinLabel'].value).toBe('The Weighhouse');
        expect(component['pinEntryId'].value).toBe('places:ashfall-city');
        expect(component['pinColor'].value).toBe('#97C459');
        expect(component['formOpen']()).toBe(true);
    });

    it('should name an edited pin after its entry when the label is cleared', async () => {
        // Arrange
        await configure();
        store.overrideSelector(selectVisibleEntries, [
            buildSummary({ id: 'places:ashfall-city', title: 'Ashfall City' })
        ]);
        store.refreshState();
        fixture.detectChanges();
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        (fixture.nativeElement.querySelector('[aria-label="Edit pin"]') as HTMLElement).click();
        fixture.detectChanges();

        // Act
        component['pinLabel'].setValue('   ');
        (fixture.nativeElement.querySelectorAll('.cdx-viewer-pin-form-actions button')[0] as HTMLElement).click();

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(
            MapsActions.updatePin.request({
                mapId: 'map-1',
                pinId: 'pin-1',
                changes: {
                    label: 'Ashfall City',
                    entryId: 'places:ashfall-city',
                    color: '#97C459'
                }
            })
        );
    });

    it('should filter the entry picker by title or tag and keep the selection', async () => {
        // Arrange
        await configure();
        store.overrideSelector(selectVisibleEntries, [
            buildSummary({ id: 'places:ashfall-city', title: 'Ashfall City', tags: ['city'] }),
            buildSummary({ id: 'npcs:vaelith-corrun', title: 'Vaelith Corrun', tags: ['villain'] })
        ]);
        store.refreshState();
        fixture.detectChanges();
        (fixture.nativeElement.querySelector('[aria-label="Place pin"]') as HTMLElement).click();
        component['pinEntryId'].setValue('npcs:vaelith-corrun');

        // Act
        component['pinEntrySearch'].setValue('city');
        const filtered = component['filteredEntries']();

        // Assert
        expect(filtered.map((entry) => entry.title)).toEqual(['Ashfall City', 'Vaelith Corrun']);

        // Act: a search that matches only the other entry still keeps the selected link visible.
        component['pinEntrySearch'].setValue('villain');

        // Assert
        expect(component['filteredEntries']().map((entry) => entry.title)).toEqual(['Vaelith Corrun']);

        // Act: entry ids are searchable too.
        component['pinEntryId'].setValue('');
        component['pinEntrySearch'].setValue('places:');

        // Assert
        expect(component['filteredEntries']().map((entry) => entry.title)).toEqual(['Ashfall City']);
    });

    it('should apply a preset colour to the pin form', async () => {
        // Arrange
        await configure();
        (fixture.nativeElement.querySelector('[aria-label="Place pin"]') as HTMLElement).click();
        fixture.detectChanges();

        // Act
        (fixture.nativeElement.querySelector('[aria-label="Use colour #D96C6C"]') as HTMLElement).click();

        // Assert
        expect(component['pinColor'].value).toBe('#D96C6C');
    });

    it('should navigate to a linked entry and close the viewer', async () => {
        // Arrange
        await configure();

        // Act
        (fixture.nativeElement.querySelector('.cdx-viewer-pin') as HTMLElement).click();

        // Assert
        expect(dialogRef.close).toHaveBeenCalled();
        expect(router.navigate).toHaveBeenCalledWith(['/campaigns', 'naxxar', 'places', 'ashfall-city']);
    });

    it('should delete the map after confirmation and close', async () => {
        // Arrange
        await configure();
        modalService.confirm.mockReturnValue(of(true));
        const dispatchSpy = jest.spyOn(store, 'dispatch');

        // Act
        (fixture.nativeElement.querySelector('[aria-label="Delete map"]') as HTMLElement).click();

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(MapsActions.deleteMap.request({ id: 'map-1' }));
        expect(dialogRef.close).toHaveBeenCalled();
    });

    it('should upload the prepared image and thumbnail', async () => {
        // Arrange
        await configure();
        prepareMapImageMock.mockResolvedValue({
            image: 'data:image/webp;base64,full',
            thumbnail: 'data:image/webp;base64,thumb'
        });
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        const input = { files: [{ type: 'image/png', size: 10 }], value: 'chosen' } as unknown as HTMLInputElement;

        // Act
        await component['onImageSelected']({ target: input } as unknown as Event);

        // Assert
        expect(prepareMapImageMock).toHaveBeenCalledWith(input.files![0]);
        expect(dispatchSpy).toHaveBeenCalledWith(
            MapsActions.uploadMapImage.request({
                id: 'map-1',
                image: 'data:image/webp;base64,full',
                thumbnail: 'data:image/webp;base64,thumb'
            })
        );
        expect(input.value).toBe('');
    });

    it('should show the preparation error when the upload is rejected locally', async () => {
        // Arrange
        await configure();
        prepareMapImageMock.mockRejectedValue(new Error('Choose an image smaller than 10 MB.'));
        const input = {
            files: [{ type: 'image/png', size: 20 * 1024 * 1024 }],
            value: 'chosen'
        } as unknown as HTMLInputElement;

        // Act
        await component['onImageSelected']({ target: input } as unknown as Event);
        fixture.detectChanges();

        // Assert
        expect((fixture.nativeElement.querySelector('.cdx-viewer-error') as HTMLElement).textContent).toContain(
            'Choose an image smaller than 10 MB.'
        );
    });

    it('should remove the image after confirmation', async () => {
        // Arrange
        await configure();
        modalService.confirm.mockReturnValue(of(true));
        const dispatchSpy = jest.spyOn(store, 'dispatch');

        // Act
        (fixture.nativeElement.querySelector('[aria-label="Remove image"]') as HTMLElement).click();

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(MapsActions.removeMapImage.request({ id: 'map-1' }));
    });

    it('should open the toolbar file picker from the overflow menu action', async () => {
        // Arrange
        await configure();
        const input = fixture.nativeElement.querySelector('.cdx-viewer-upload input[type="file"]') as HTMLInputElement;
        const clickSpy = jest.spyOn(input, 'click');

        // Act
        component['openImagePicker']();

        // Assert
        expect(clickSpy).toHaveBeenCalled();
    });

    it('should start with the pin list closed on narrow screens', async () => {
        // Arrange
        const originalMatchMedia = window.matchMedia;
        window.matchMedia = jest.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia;

        try {
            // Act
            await configure();

            // Assert
            expect(component['pinsOpen']()).toBe(false);
            expect(fixture.nativeElement.querySelector('.cdx-viewer-pins')).toBeNull();
        } finally {
            window.matchMedia = originalMatchMedia;
        }
    });

    it('should hide editing controls from players', async () => {
        // Act
        await configure(false);

        // Assert
        expect(fixture.nativeElement.querySelector('[aria-label="Delete map"]')).toBeNull();
        expect(fixture.nativeElement.querySelector('[aria-label="Place pin"]')).toBeNull();
        expect(fixture.nativeElement.querySelector('.cdx-viewer-upload')).toBeNull();
    });

    it('should show an upload call to action when the map has no image', async () => {
        // Act
        await configure(true, { imageUpdatedAt: null, thumbnailUpdatedAt: null });

        // Assert
        expect(fixture.nativeElement.querySelector('.cdx-viewer-empty')).not.toBeNull();
        expect(fixture.nativeElement.textContent as string).toContain('No image for this map yet.');
    });
});
