import { Dialog } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Store } from '@ngrx/store';
import { Actions, ofType } from '@ngrx/effects';
import { filter, take } from 'rxjs';

import { ICampaignMap } from '@core/models';
import { MapsApiService } from '@core/services/maps-api.service';
import { formatEuropeanDate } from '@core/utils/date-format.util';
import { ModalService } from '@shared/modal/modal.service';
import { selectCanEditCampaignContent } from '@store/codex/codex.selectors';
import * as MapsActions from '@store/maps/maps.actions';
import { selectMaps, selectMapsError, selectMapsLoading } from '@store/maps/maps.selectors';
import { IMapViewerData, MapViewerComponent } from './map-viewer.component';

@Component({
    selector: 'cdx-maps',
    standalone: true,
    imports: [MatButtonModule, MatIconModule, MatTooltipModule],
    templateUrl: './maps.component.html',
    styleUrl: './maps.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class MapsComponent implements OnInit {
    private readonly store = inject(Store);
    private readonly actions$ = inject(Actions);
    private readonly dialog = inject(Dialog);
    private readonly modalService = inject(ModalService);
    private readonly mapsApi = inject(MapsApiService);
    private readonly destroyRef = inject(DestroyRef);

    protected readonly maps = toSignal(this.store.select(selectMaps), { initialValue: [] });
    protected readonly loading = toSignal(this.store.select(selectMapsLoading), { initialValue: false });
    protected readonly error = toSignal(this.store.select(selectMapsError), { initialValue: null });
    protected readonly canEdit = toSignal(this.store.select(selectCanEditCampaignContent), { initialValue: false });
    // Thumbnails can fail (expired session, deleted image); those cards fall back to the map icon.
    protected readonly failedThumbnails = signal<ReadonlySet<string>>(new Set());

    ngOnInit(): void {
        this.store.dispatch(MapsActions.loadMaps.request({}));
    }

    protected thumbnailUrl(map: ICampaignMap): string {
        return map.thumbnailDataUrl ?? this.mapsApi.thumbnailUrl(map);
    }

    protected hasImage(map: ICampaignMap): boolean {
        return map.imageUpdatedAt !== null || map.imageDataUrl !== undefined;
    }

    protected onThumbnailError(mapId: string): void {
        this.failedThumbnails.update((failed) => new Set(failed).add(mapId));
    }

    protected updatedOn(map: ICampaignMap): string {
        return formatEuropeanDate(map.updatedAt);
    }

    protected openMap(map: ICampaignMap): void {
        this.dialog.open<unknown, IMapViewerData>(MapViewerComponent, {
            data: { mapId: map.id },
            width: '100vw',
            height: '100vh',
            maxWidth: '100vw',
            maxHeight: '100vh',
            panelClass: 'cdx-map-viewer-panel',
            ariaLabel: map.name
        });
    }

    protected createMap(): void {
        this.modalService
            .mapDetails({ title: 'New map', confirmLabel: 'Create map' })
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe((details) => {
                if (details === null) {
                    return;
                }

                // Open the new map immediately so the DM can upload the image in one flow.
                this.actions$
                    .pipe(
                        ofType(MapsActions.createMap.success),
                        filter(({ map }) => map.name === details.name),
                        take(1),
                        takeUntilDestroyed(this.destroyRef)
                    )
                    .subscribe(({ map }) => this.openMap(map));

                this.store.dispatch(
                    MapsActions.createMap.request({ name: details.name, description: details.description })
                );
            });
    }

    protected editMap(map: ICampaignMap, event: Event): void {
        event.stopPropagation();

        this.modalService
            .mapDetails({
                title: 'Edit map',
                confirmLabel: 'Save map',
                name: map.name,
                description: map.description
            })
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe((details) => {
                if (details !== null) {
                    this.store.dispatch(MapsActions.updateMap.request({ id: map.id, changes: details }));
                }
            });
    }

    protected deleteMap(map: ICampaignMap, event: Event): void {
        event.stopPropagation();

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
                }
            });
    }
}
