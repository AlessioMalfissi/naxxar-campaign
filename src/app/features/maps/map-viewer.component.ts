import { DialogRef, DIALOG_DATA } from '@angular/cdk/dialog';
import {
    AfterViewInit,
    ChangeDetectionStrategy,
    Component,
    computed,
    DestroyRef,
    ElementRef,
    HostListener,
    inject,
    OnDestroy,
    signal,
    viewChild
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Router } from '@angular/router';
import { Store } from '@ngrx/store';

import { ICampaignMap, ICampaignMapPin, ICodexEntrySummary } from '@core/models';
import { CampaignContextService } from '@core/services/campaign-context.service';
import { MapsApiService } from '@core/services/maps-api.service';
import { prepareMapImage } from '@core/utils/map-image.util';
import { fitTransform, IMapSize, IMapTransform, percentWithin, zoomAroundPoint } from '@core/utils/map-view.util';
import { ModalService } from '@shared/modal/modal.service';
import { selectCanEditCampaignContent, selectVisibleEntries } from '@store/codex/codex.selectors';
import * as MapsActions from '@store/maps/maps.actions';
import { selectMaps } from '@store/maps/maps.selectors';

export interface IMapViewerData {
    mapId: string;
}

const ZOOM_STEP = 1.25;
const WHEEL_STEP = 1.15;
const DEFAULT_PIN_LABEL = 'New pin';
const NARROW_VIEWPORT = '(max-width: 720px)';
export const DEFAULT_PIN_COLOR = '#97C459';
export const PIN_COLOR_PRESETS = ['#97C459', '#B4B2A9', '#E0A458', '#D96C6C', '#7FA6D9', '#C99BE8'] as const;

const isNarrowViewport = (): boolean =>
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia(NARROW_VIEWPORT).matches;

@Component({
    selector: 'cdx-map-viewer',
    standalone: true,
    imports: [
        ReactiveFormsModule,
        MatButtonModule,
        MatFormFieldModule,
        MatIconModule,
        MatInputModule,
        MatMenuModule,
        MatSelectModule,
        MatTooltipModule
    ],
    templateUrl: './map-viewer.component.html',
    styleUrl: './map-viewer.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class MapViewerComponent implements AfterViewInit, OnDestroy {
    protected readonly data = inject<IMapViewerData>(DIALOG_DATA);
    private readonly dialogRef = inject(DialogRef);
    private readonly store = inject(Store);
    private readonly modalService = inject(ModalService);
    private readonly mapsApi = inject(MapsApiService);
    private readonly campaignContext = inject(CampaignContextService);
    private readonly router = inject(Router);
    private readonly destroyRef = inject(DestroyRef);

    private readonly viewportRef = viewChild.required<ElementRef<HTMLElement>>('viewport');
    private readonly imageRef = viewChild<ElementRef<HTMLImageElement>>('image');
    private readonly toolbarImageInput = viewChild<ElementRef<HTMLInputElement>>('toolbarImageInput');

    protected readonly maps = toSignal(this.store.select(selectMaps), { initialValue: [] });
    protected readonly map = computed(() => this.maps().find((candidate) => candidate.id === this.data.mapId) ?? null);
    protected readonly canEdit = toSignal(this.store.select(selectCanEditCampaignContent), { initialValue: false });
    protected readonly entries = toSignal(this.store.select(selectVisibleEntries), { initialValue: [] });

    protected readonly transform = signal<IMapTransform>({ zoom: 1, x: 0, y: 0 });
    protected readonly dragging = signal(false);
    // On phones the pin list would cover the map, so it starts collapsed behind the toolbar toggle.
    protected readonly pinsOpen = signal(!isNarrowViewport());
    protected readonly placingPin = signal(false);
    // Non-null while an existing pin is being edited; placement and editing share one form.
    protected readonly editingPin = signal<ICampaignMapPin | null>(null);
    protected readonly imageError = signal<string | null>(null);
    protected readonly pinLabel = new FormControl<string>('', { nonNullable: true });
    protected readonly pinEntryId = new FormControl<string>('', { nonNullable: true });
    protected readonly pinEntrySearch = new FormControl<string>('', { nonNullable: true });
    protected readonly pinColor = new FormControl<string>(DEFAULT_PIN_COLOR, { nonNullable: true });
    protected readonly pinColorPresets = PIN_COLOR_PRESETS;

    protected readonly formOpen = computed(() => this.placingPin() || this.editingPin() !== null);

    protected readonly zoomPercent = computed(() => Math.round(this.transform().zoom * 100));
    protected readonly stageTransform = computed(() => {
        const { zoom, x, y } = this.transform();
        return `translate(${x}px, ${y}px) scale(${zoom})`;
    });

    private naturalSize: IMapSize | null = null;
    private dragStart: { pointerX: number; pointerY: number; x: number; y: number } | null = null;
    private wheelHandler: ((event: WheelEvent) => void) | null = null;
    private viewportElement: HTMLElement | null = null;

    ngAfterViewInit(): void {
        const viewport = this.viewportRef().nativeElement;
        this.viewportElement = viewport;
        this.wheelHandler = (event: WheelEvent) => {
            if (this.hasImage() === false) {
                return;
            }

            event.preventDefault();
            const rect = viewport.getBoundingClientRect();
            const factor = event.deltaY < 0 ? WHEEL_STEP : 1 / WHEEL_STEP;
            this.transform.update((current) =>
                zoomAroundPoint(current, { x: event.clientX - rect.left, y: event.clientY - rect.top }, factor)
            );
        };
        viewport.addEventListener('wheel', this.wheelHandler, { passive: false });
    }

    ngOnDestroy(): void {
        if (this.viewportElement !== null && this.wheelHandler !== null) {
            this.viewportElement.removeEventListener('wheel', this.wheelHandler);
        }
    }

    @HostListener('window:keydown', ['$event'])
    protected onKeydown(event: KeyboardEvent): void {
        const target = event.target;
        if (
            target instanceof HTMLElement &&
            (target.isContentEditable ||
                target.closest('input, textarea, .cdx-viewer-pin-form, .mat-mdc-select-panel') !== null)
        ) {
            return;
        }

        if (event.key === '+' || event.key === '=') {
            event.preventDefault();
            this.zoomBy(ZOOM_STEP);
        } else if (event.key === '-' || event.key === '_') {
            event.preventDefault();
            this.zoomBy(1 / ZOOM_STEP);
        } else if (event.key === '0') {
            event.preventDefault();
            this.fitToScreen();
        }
    }

    protected hasImage(): boolean {
        const map = this.map();
        return map !== null && (map.imageUpdatedAt !== null || map.imageDataUrl !== undefined);
    }

    protected imageSrc(map: ICampaignMap): string {
        return map.imageDataUrl ?? this.mapsApi.imageUrl(map);
    }

    protected onImageLoad(): void {
        const image = this.imageRef()?.nativeElement;
        if (image === undefined) {
            return;
        }

        this.naturalSize = { width: image.naturalWidth, height: image.naturalHeight };
        this.fitToScreen();
    }

    protected onImageError(): void {
        this.imageError.set("Couldn't load the map image. Try uploading it again.");
    }

    protected fitToScreen(): void {
        if (this.naturalSize === null) {
            return;
        }

        const rect = this.viewportRef().nativeElement.getBoundingClientRect();
        this.transform.set(fitTransform(this.naturalSize, { width: rect.width, height: rect.height }));
    }

    protected zoomBy(factor: number): void {
        const rect = this.viewportRef().nativeElement.getBoundingClientRect();
        const centre = { x: rect.width / 2, y: rect.height / 2 };
        this.transform.update((current) => zoomAroundPoint(current, centre, factor));
    }

    protected onPointerDown(event: PointerEvent): void {
        if (this.placingPin() || event.button !== 0 || !this.hasImage()) {
            return;
        }

        this.dragStart = {
            pointerX: event.clientX,
            pointerY: event.clientY,
            x: this.transform().x,
            y: this.transform().y
        };
        this.dragging.set(true);
        this.viewportRef().nativeElement.setPointerCapture(event.pointerId);
    }

    protected onPointerMove(event: PointerEvent): void {
        if (this.dragStart === null) {
            return;
        }

        this.transform.update((current) => ({
            ...current,
            x: this.dragStart!.x + (event.clientX - this.dragStart!.pointerX),
            y: this.dragStart!.y + (event.clientY - this.dragStart!.pointerY)
        }));
    }

    protected onPointerUp(event: PointerEvent): void {
        this.dragStart = null;
        this.dragging.set(false);
        const viewport = this.viewportRef().nativeElement;
        if (viewport.hasPointerCapture(event.pointerId)) {
            viewport.releasePointerCapture(event.pointerId);
        }
    }

    protected onViewportClick(event: MouseEvent): void {
        if (!this.placingPin() || !this.canEdit()) {
            return;
        }

        const image = this.imageRef()?.nativeElement;
        if (image === undefined) {
            return;
        }

        const rect = image.getBoundingClientRect();
        const point = percentWithin(
            { x: event.clientX - rect.left, y: event.clientY - rect.top },
            { width: rect.width, height: rect.height }
        );
        const map = this.map();
        if (map === null) {
            return;
        }

        this.store.dispatch(
            MapsActions.addPin.request({
                mapId: map.id,
                pin: {
                    x: point.x,
                    y: point.y,
                    label: this.resolvePinLabel(),
                    entryId: this.pinEntryId.value === '' ? null : this.pinEntryId.value,
                    color: this.pinColor.value
                }
            })
        );

        this.resetPinForm();
    }

    protected onPinClick(pin: ICampaignMapPin, event: MouseEvent): void {
        event.stopPropagation();
        // While placing, a click is aimed at the map rather than at the pin under the cursor.
        if (this.placingPin() || pin.entryId === null) {
            return;
        }

        const slug = this.campaignContext.slug();
        const [section, entrySlug] = pin.entryId.split(':');
        if (slug === null || section === undefined || entrySlug === undefined) {
            return;
        }

        this.dialogRef.close();
        void this.router.navigate(['/campaigns', slug, section, entrySlug]);
    }

    protected togglePinPlacement(): void {
        if (this.placingPin()) {
            this.resetPinForm();
            return;
        }

        this.editingPin.set(null);
        this.pinLabel.setValue('');
        this.pinEntryId.setValue('');
        this.pinEntrySearch.setValue('');
        this.pinColor.setValue(DEFAULT_PIN_COLOR);
        this.placingPin.set(true);
    }

    protected startEditPin(pin: ICampaignMapPin): void {
        if (isNarrowViewport()) {
            this.pinsOpen.set(false);
        }

        this.placingPin.set(false);
        this.editingPin.set(pin);
        this.pinLabel.setValue(pin.label);
        this.pinEntryId.setValue(pin.entryId ?? '');
        this.pinEntrySearch.setValue('');
        this.pinColor.setValue(pin.color ?? DEFAULT_PIN_COLOR);
    }

    protected savePin(): void {
        const map = this.map();
        const pin = this.editingPin();
        if (map === null || pin === null) {
            return;
        }

        this.store.dispatch(
            MapsActions.updatePin.request({
                mapId: map.id,
                pinId: pin.id,
                changes: {
                    label: this.resolvePinLabel(),
                    entryId: this.pinEntryId.value === '' ? null : this.pinEntryId.value,
                    color: this.pinColor.value
                }
            })
        );
        this.resetPinForm();
    }

    protected resetPinForm(): void {
        this.placingPin.set(false);
        this.editingPin.set(null);
        this.pinLabel.setValue('');
        this.pinEntryId.setValue('');
        this.pinEntrySearch.setValue('');
    }

    protected choosePinColor(color: string): void {
        this.pinColor.setValue(color);
    }

    /** A blank label takes the linked entry's title, so placing a pin needs only the entry. */
    protected resolvePinLabel(): string {
        const typed = this.pinLabel.value.trim();
        if (typed !== '') {
            return typed;
        }

        const entryId = this.pinEntryId.value;
        return this.entries().find((entry) => entry.id === entryId)?.title ?? DEFAULT_PIN_LABEL;
    }

    /** The overflow menu reuses the hidden toolbar input so mobile keeps a single file picker. */
    protected openImagePicker(): void {
        this.toolbarImageInput()?.nativeElement.click();
    }

    /** Filters the link picker by title or tag while always keeping the current selection visible. */
    protected filteredEntries(): readonly ICodexEntrySummary[] {
        const term = this.pinEntrySearch.value.trim().toLowerCase();
        if (term === '') {
            return this.entries();
        }

        const selectedId = this.pinEntryId.value;
        return this.entries().filter(
            (entry) =>
                entry.id === selectedId ||
                entry.id.toLowerCase().includes(term) ||
                entry.title.toLowerCase().includes(term) ||
                entry.tags.some((tag) => tag.toLowerCase().includes(term))
        );
    }

    protected isPinColor(color: string): boolean {
        return this.pinColor.value.toLowerCase() === color.toLowerCase();
    }

    protected removePin(pin: ICampaignMapPin): void {
        const map = this.map();
        if (map === null) {
            return;
        }

        this.modalService
            .confirm({
                title: 'Delete pin?',
                message: `Remove the pin "${pin.label}"?`,
                confirmLabel: 'Delete pin',
                danger: true
            })
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe((confirmed) => {
                if (confirmed) {
                    this.store.dispatch(MapsActions.deletePin.request({ mapId: map.id, pinId: pin.id }));
                }
            });
    }

    protected editDetails(): void {
        const map = this.map();
        if (map === null) {
            return;
        }

        this.modalService
            .mapDetails({
                title: 'Edit map',
                confirmLabel: 'Save map',
                name: map.name,
                description: map.description
            })
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe((result) => {
                if (result !== null) {
                    this.store.dispatch(MapsActions.updateMap.request({ id: map.id, changes: result }));
                }
            });
    }

    protected deleteMap(): void {
        const map = this.map();
        if (map === null) {
            return;
        }

        this.modalService
            .confirm({
                title: 'Delete map?',
                message: `Delete "${map.name}" and all of its pins? This cannot be undone.`,
                confirmLabel: 'Delete map',
                danger: true
            })
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe((confirmed) => {
                if (confirmed) {
                    this.store.dispatch(MapsActions.deleteMap.request({ id: map.id }));
                    this.dialogRef.close();
                }
            });
    }

    protected removeImage(): void {
        const map = this.map();
        if (map === null) {
            return;
        }

        this.modalService
            .confirm({
                title: 'Remove map image?',
                message: 'The map and its pins stay, but the background image is deleted.',
                confirmLabel: 'Remove image',
                danger: true
            })
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe((confirmed) => {
                if (confirmed) {
                    this.naturalSize = null;
                    this.store.dispatch(MapsActions.removeMapImage.request({ id: map.id }));
                }
            });
    }

    protected async onImageSelected(event: Event): Promise<void> {
        this.imageError.set(null);

        const input = event.target as HTMLInputElement | null;
        const file = input?.files?.[0] ?? null;
        const map = this.map();
        if (file === null || map === null) {
            return;
        }

        try {
            const prepared = await prepareMapImage(file);
            this.naturalSize = null;
            this.store.dispatch(
                MapsActions.uploadMapImage.request({ id: map.id, image: prepared.image, thumbnail: prepared.thumbnail })
            );
        } catch (error) {
            this.imageError.set(error instanceof Error ? error.message : `Choose an image smaller than 10 MB.`);
        } finally {
            if (input !== null) {
                input.value = '';
            }
        }
    }

    protected close(): void {
        this.dialogRef.close();
    }
}
