import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, map, Observable, throwError } from 'rxjs';

import { toApiError } from '../errors/api-error';
import {
    ICodexEntrySummary,
    ISectionDefinition,
    ISectionDraft,
    SectionId
} from '../models';
import { toEntrySummary } from '../utils/front-matter.util';
import { CampaignContextService } from './campaign-context.service';

export interface ISectionsResponse {
    sections: ISectionDefinition[];
    updatedAt: string | null;
}

@Injectable({ providedIn: 'root' })
export class SectionsApiService {
    private readonly http = inject(HttpClient);
    private readonly campaignContext = inject(CampaignContextService);

    loadSections(): Observable<ISectionsResponse> {
        return this.http
            .get<{ sections: ISectionDefinition[]; updatedAt?: string | null }>(this.sectionsUrl())
            .pipe(
                map((response) => ({
                    sections: response.sections,
                    updatedAt: response.updatedAt ?? null
                })),
                catchError(this.toFriendlyError("Couldn't load the sections. Retry."))
            );
    }

    createSection(draft: ISectionDraft): Observable<ISectionsResponse> {
        return this.http
            .post<{ sections: ISectionDefinition[]; updatedAt?: string | null }>(this.sectionsUrl(), draft)
            .pipe(
                map((response) => ({
                    sections: response.sections,
                    updatedAt: response.updatedAt ?? null
                })),
                catchError(this.toFriendlyError("Couldn't create the section. Retry."))
            );
    }

    updateSection(sectionId: SectionId, changes: Partial<ISectionDraft>): Observable<ISectionsResponse> {
        return this.http
            .patch<{ sections: ISectionDefinition[]; updatedAt?: string | null }>(
                `${this.sectionsUrl()}/${encodeURIComponent(sectionId)}`,
                changes
            )
            .pipe(
                map((response) => ({
                    sections: response.sections,
                    updatedAt: response.updatedAt ?? null
                })),
                catchError(this.toFriendlyError("Couldn't save the section. Retry."))
            );
    }

    deleteSection(
        sectionId: SectionId,
        force = false
    ): Observable<{ sections: ISectionDefinition[]; deletedEntries: number; updatedAt: string | null }> {
        const url = `${this.sectionsUrl()}/${encodeURIComponent(sectionId)}${force ? '?force=true' : ''}`;

        return this.http
            .delete<{ sections: ISectionDefinition[]; deletedEntries: number; updatedAt?: string | null }>(url)
            .pipe(
                map((response) => ({
                    sections: response.sections,
                    deletedEntries: response.deletedEntries,
                    updatedAt: response.updatedAt ?? null
                })),
                catchError(this.toFriendlyError("Couldn't delete the section. Retry."))
            );
    }

    reorderSections(order: SectionId[]): Observable<ISectionsResponse> {
        return this.http
            .put<{ sections: ISectionDefinition[]; updatedAt?: string | null }>(`${this.sectionsUrl()}/order`, { order })
            .pipe(
                map((response) => ({
                    sections: response.sections,
                    updatedAt: response.updatedAt ?? null
                })),
                catchError(this.toFriendlyError("Couldn't reorder the sections. Retry."))
            );
    }

    loadParty(): Observable<ICodexEntrySummary[]> {
        return this.http
            .get<Record<string, unknown>[]>(`${this.campaignContext.baseUrl()}/party`)
            .pipe(map((entries) => entries.map((entry) => toEntrySummary(entry))));
    }

    private sectionsUrl(): string {
        return `${this.campaignContext.baseUrl()}/sections`;
    }

    private toFriendlyError(defaultMessage: string) {
        return (error: unknown): Observable<never> => throwError(() => toApiError(error, defaultMessage));
    }
}
