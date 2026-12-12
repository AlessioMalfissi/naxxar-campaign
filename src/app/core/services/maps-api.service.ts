import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, map, Observable, throwError } from 'rxjs';

import { toApiError } from '../errors/api-error';
import {
    ICampaignMap,
    ICampaignMapChanges,
    ICampaignMapPin,
    ICampaignMapPinChanges,
    ICampaignMapPinInput
} from '../models';
import { CampaignContextService } from './campaign-context.service';

@Injectable({ providedIn: 'root' })
export class MapsApiService {
    private readonly http = inject(HttpClient);
    private readonly campaignContext = inject(CampaignContextService);

    loadMaps(): Observable<ICampaignMap[]> {
        return this.http.get<ICampaignMap[]>(this.mapsUrl());
    }

    loadMap(id: string): Observable<ICampaignMap> {
        return this.http.get<ICampaignMap>(this.mapUrl(id));
    }

    createMap(name: string, description = ''): Observable<ICampaignMap> {
        return this.http
            .post<ICampaignMap>(this.mapsUrl(), { name, description })
            .pipe(catchError(this.toFriendlyError("Couldn't create the map. Retry.")));
    }

    updateMap(id: string, changes: ICampaignMapChanges): Observable<ICampaignMap> {
        return this.http
            .patch<ICampaignMap>(this.mapUrl(id), changes)
            .pipe(catchError(this.toFriendlyError("Couldn't update the map. Retry.")));
    }

    deleteMap(id: string): Observable<string> {
        return this.http.delete<{ id: string }>(this.mapUrl(id)).pipe(
            map(() => id),
            catchError(this.toFriendlyError("Couldn't delete the map. Retry."))
        );
    }

    uploadImage(id: string, image: string, thumbnail?: string): Observable<ICampaignMap> {
        return this.http
            .put<ICampaignMap>(`${this.mapUrl(id)}/image`, thumbnail === undefined ? { image } : { image, thumbnail })
            .pipe(catchError(this.toFriendlyError("Couldn't upload the map image. Retry.")));
    }

    removeImage(id: string): Observable<ICampaignMap> {
        return this.http
            .delete<ICampaignMap>(`${this.mapUrl(id)}/image`)
            .pipe(catchError(this.toFriendlyError("Couldn't remove the map image. Retry.")));
    }

    addPin(mapId: string, pin: ICampaignMapPinInput): Observable<ICampaignMapPin> {
        return this.http
            .post<ICampaignMapPin>(`${this.mapUrl(mapId)}/pins`, pin)
            .pipe(catchError(this.toFriendlyError("Couldn't add the pin. Retry.")));
    }

    updatePin(mapId: string, pinId: string, changes: ICampaignMapPinChanges): Observable<ICampaignMapPin> {
        return this.http
            .patch<ICampaignMapPin>(`${this.mapUrl(mapId)}/pins/${encodeURIComponent(pinId)}`, changes)
            .pipe(catchError(this.toFriendlyError("Couldn't update the pin. Retry.")));
    }

    deletePin(mapId: string, pinId: string): Observable<{ mapId: string; pinId: string }> {
        return this.http.delete<{ id: string }>(`${this.mapUrl(mapId)}/pins/${encodeURIComponent(pinId)}`).pipe(
            map(() => ({ mapId, pinId })),
            catchError(this.toFriendlyError("Couldn't delete the pin. Retry."))
        );
    }

    // The image timestamp doubles as a cache key, so a replacement image is never served stale.
    imageUrl(map: ICampaignMap): string {
        const version = encodeURIComponent(map.imageUpdatedAt ?? '');
        return `${this.mapUrl(map.id)}/image?v=${version}`;
    }

    // Cards load the small WebP thumbnail; maps without one fall back to the full image.
    thumbnailUrl(map: ICampaignMap): string {
        const version = encodeURIComponent(map.thumbnailUpdatedAt ?? map.imageUpdatedAt ?? '');
        const endpoint = map.thumbnailUpdatedAt === null ? 'image' : 'thumbnail';
        return `${this.mapUrl(map.id)}/${endpoint}?v=${version}`;
    }

    private mapsUrl(): string {
        return `${this.campaignContext.baseUrl()}/maps`;
    }

    private mapUrl(id: string): string {
        return `${this.mapsUrl()}/${encodeURIComponent(id)}`;
    }

    private toFriendlyError(defaultMessage: string) {
        return (error: unknown): Observable<never> => throwError(() => toApiError(error, defaultMessage));
    }
}
