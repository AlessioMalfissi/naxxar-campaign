import { inject, Injectable } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, map, of, switchMap } from 'rxjs';

import { MapsApiService } from '@core/services/maps-api.service';
import * as MapsActions from './maps.actions';

@Injectable()
export class MapsEffects {
    private readonly actions$ = inject(Actions);
    private readonly mapsApi = inject(MapsApiService);

    readonly loadMaps$ = createEffect(() =>
        this.actions$.pipe(
            ofType(MapsActions.loadMaps.request),
            switchMap(() =>
                this.mapsApi.loadMaps().pipe(
                    map((maps) => MapsActions.loadMaps.success({ maps })),
                    catchError(() => of(MapsActions.loadMaps.failure({ error: "Couldn't load the maps. Retry." })))
                )
            )
        )
    );

    readonly createMap$ = createEffect(() =>
        this.actions$.pipe(
            ofType(MapsActions.createMap.request),
            switchMap(({ name, description }) =>
                this.mapsApi.createMap(name, description).pipe(
                    map((map) => MapsActions.createMap.success({ map })),
                    catchError((error: Error) => of(MapsActions.createMap.failure({ error: error.message })))
                )
            )
        )
    );

    readonly updateMap$ = createEffect(() =>
        this.actions$.pipe(
            ofType(MapsActions.updateMap.request),
            switchMap(({ id, changes }) =>
                this.mapsApi.updateMap(id, changes).pipe(
                    map((map) => MapsActions.updateMap.success({ map })),
                    catchError((error: Error) => of(MapsActions.updateMap.failure({ error: error.message })))
                )
            )
        )
    );

    readonly deleteMap$ = createEffect(() =>
        this.actions$.pipe(
            ofType(MapsActions.deleteMap.request),
            switchMap(({ id }) =>
                this.mapsApi.deleteMap(id).pipe(
                    map((deletedId) => MapsActions.deleteMap.success({ id: deletedId })),
                    catchError((error: Error) => of(MapsActions.deleteMap.failure({ error: error.message })))
                )
            )
        )
    );

    readonly uploadMapImage$ = createEffect(() =>
        this.actions$.pipe(
            ofType(MapsActions.uploadMapImage.request),
            switchMap(({ id, image, thumbnail }) =>
                this.mapsApi.uploadImage(id, image, thumbnail).pipe(
                    map((map) => MapsActions.uploadMapImage.success({ map })),
                    catchError((error: Error) => of(MapsActions.uploadMapImage.failure({ error: error.message })))
                )
            )
        )
    );

    readonly removeMapImage$ = createEffect(() =>
        this.actions$.pipe(
            ofType(MapsActions.removeMapImage.request),
            switchMap(({ id }) =>
                this.mapsApi.removeImage(id).pipe(
                    map((map) => MapsActions.removeMapImage.success({ map })),
                    catchError((error: Error) => of(MapsActions.removeMapImage.failure({ error: error.message })))
                )
            )
        )
    );

    readonly addPin$ = createEffect(() =>
        this.actions$.pipe(
            ofType(MapsActions.addPin.request),
            switchMap(({ mapId, pin }) =>
                this.mapsApi.addPin(mapId, pin).pipe(
                    map((created) => MapsActions.addPin.success({ mapId, pin: created })),
                    catchError((error: Error) => of(MapsActions.addPin.failure({ error: error.message })))
                )
            )
        )
    );

    readonly updatePin$ = createEffect(() =>
        this.actions$.pipe(
            ofType(MapsActions.updatePin.request),
            switchMap(({ mapId, pinId, changes }) =>
                this.mapsApi.updatePin(mapId, pinId, changes).pipe(
                    map((pin) => MapsActions.updatePin.success({ mapId, pin })),
                    catchError((error: Error) => of(MapsActions.updatePin.failure({ error: error.message })))
                )
            )
        )
    );

    readonly deletePin$ = createEffect(() =>
        this.actions$.pipe(
            ofType(MapsActions.deletePin.request),
            switchMap(({ mapId, pinId }) =>
                this.mapsApi.deletePin(mapId, pinId).pipe(
                    map((deleted) => MapsActions.deletePin.success(deleted)),
                    catchError((error: Error) => of(MapsActions.deletePin.failure({ error: error.message })))
                )
            )
        )
    );
}
