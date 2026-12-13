import { inject, Injectable } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import { catchError, map, of, switchMap, withLatestFrom } from 'rxjs';

import { toApiError } from '@core/errors/api-error';
import { CodexApiService } from '@core/services/codex-api.service';
import { SectionsApiService } from '@core/services/sections-api.service';
import * as CodexActions from './codex.actions';
import { selectCodexState } from './codex.selectors';

const statusOf = (error: unknown): number | undefined => {
    const apiError = toApiError(error, '');
    return apiError.status === 0 ? undefined : apiError.status;
};

@Injectable()
export class CodexEffects {
    private readonly actions$ = inject(Actions);
    private readonly store = inject(Store);
    private readonly codexApi = inject(CodexApiService);
    private readonly sectionsApi = inject(SectionsApiService);

    readonly loadIndex$ = createEffect(() =>
        this.actions$.pipe(
            ofType(CodexActions.loadIndex.request),
            switchMap(() =>
                this.codexApi.loadIndex().pipe(
                    map((entries) => CodexActions.loadIndex.success({ entries })),
                    catchError(() =>
                        of(CodexActions.loadIndex.failure({ error: "Couldn't load the codex index. Retry." }))
                    )
                )
            )
        )
    );

    readonly loadEntry$ = createEffect(() =>
        this.actions$.pipe(
            ofType(CodexActions.loadEntry.request),
            withLatestFrom(this.store.select(selectCodexState)),
            switchMap(([{ id }, state]) => {
                const summary = state.entries.find((entry) => entry.id === id);
                if (summary === undefined) {
                    return of(CodexActions.loadEntry.failure({ error: 'That entry no longer exists.' }));
                }

                return this.codexApi.loadEntry(summary).pipe(
                    map((entry) => CodexActions.loadEntry.success({ entry })),
                    catchError(() => of(CodexActions.loadEntry.failure({ error: "Couldn't load that entry. Retry." })))
                );
            })
        )
    );

    readonly saveEntry$ = createEffect(() =>
        this.actions$.pipe(
            ofType(CodexActions.saveEntry.request),
            switchMap(({ entry }) =>
                this.codexApi.saveEntry(entry).pipe(
                    map((saved) => CodexActions.saveEntry.success({ entry: saved })),
                    catchError((error: Error) => of(CodexActions.saveEntry.failure({ error: error.message })))
                )
            )
        )
    );

    readonly createEntry$ = createEffect(() =>
        this.actions$.pipe(
            ofType(CodexActions.createEntry.request),
            switchMap(({ section, title, status, tags, visibility, fields }) =>
                this.codexApi.createEntry(section, title, status, tags, visibility, fields).pipe(
                    map((entry) => CodexActions.createEntry.success({ entry })),
                    catchError((error: Error) => of(CodexActions.createEntry.failure({ error: error.message })))
                )
            )
        )
    );

    readonly deleteEntry$ = createEffect(() =>
        this.actions$.pipe(
            ofType(CodexActions.deleteEntry.request),
            switchMap(({ id }) =>
                this.codexApi.deleteEntry(id).pipe(
                    map((deletedId) => CodexActions.deleteEntry.success({ id: deletedId })),
                    catchError(() =>
                        of(CodexActions.deleteEntry.failure({ error: "Couldn't delete that entry. Retry." }))
                    )
                )
            )
        )
    );

    readonly loadSections$ = createEffect(() =>
        this.actions$.pipe(
            ofType(CodexActions.loadSections.request),
            switchMap(() =>
                this.sectionsApi.loadSections().pipe(
                    map(({ sections, updatedAt }) => CodexActions.loadSections.success({ sections, updatedAt })),
                    catchError((error: unknown) =>
                        of(
                            CodexActions.loadSections.failure({
                                error: "Couldn't load the sections. Retry.",
                                status: statusOf(error)
                            })
                        )
                    )
                )
            )
        )
    );

    readonly createSection$ = createEffect(() =>
        this.actions$.pipe(
            ofType(CodexActions.createSection.request),
            switchMap(({ draft }) =>
                this.sectionsApi.createSection(draft).pipe(
                    map(({ sections, updatedAt }) => CodexActions.createSection.success({ sections, updatedAt })),
                    catchError((error: unknown) =>
                        of(
                            CodexActions.createSection.failure({
                                error: toApiError(error, "Couldn't create the section. Retry.").message,
                                status: statusOf(error)
                            })
                        )
                    )
                )
            )
        )
    );

    readonly updateSection$ = createEffect(() =>
        this.actions$.pipe(
            ofType(CodexActions.updateSection.request),
            switchMap(({ sectionId, changes }) =>
                this.sectionsApi.updateSection(sectionId, changes).pipe(
                    map(({ sections, updatedAt }) => CodexActions.updateSection.success({ sections, updatedAt })),
                    catchError((error: unknown) =>
                        of(
                            CodexActions.updateSection.failure({
                                error: toApiError(error, "Couldn't save the section. Retry.").message,
                                status: statusOf(error)
                            })
                        )
                    )
                )
            )
        )
    );

    readonly deleteSection$ = createEffect(() =>
        this.actions$.pipe(
            ofType(CodexActions.deleteSection.request),
            switchMap(({ sectionId, force }) =>
                this.sectionsApi.deleteSection(sectionId, force).pipe(
                    map(({ sections, deletedEntries, updatedAt }) =>
                        CodexActions.deleteSection.success({
                            sectionId,
                            sections,
                            deletedEntries,
                            updatedAt
                        })
                    ),
                    catchError((error: unknown) =>
                        of(
                            CodexActions.deleteSection.failure({
                                error: toApiError(error, "Couldn't delete the section. Retry.").message,
                                status: statusOf(error)
                            })
                        )
                    )
                )
            )
        )
    );

    readonly reorderSections$ = createEffect(() =>
        this.actions$.pipe(
            ofType(CodexActions.reorderSections.request),
            switchMap(({ order }) =>
                this.sectionsApi.reorderSections(order).pipe(
                    map(({ sections, updatedAt }) => CodexActions.reorderSections.success({ sections, updatedAt })),
                    catchError((error: unknown) =>
                        of(
                            CodexActions.reorderSections.failure({
                                error: toApiError(error, "Couldn't reorder the sections. Retry.").message,
                                status: statusOf(error)
                            })
                        )
                    )
                )
            )
        )
    );

    readonly loadParty$ = createEffect(() =>
        this.actions$.pipe(
            ofType(CodexActions.loadParty.request),
            switchMap(() =>
                this.sectionsApi.loadParty().pipe(
                    map((party) => CodexActions.loadParty.success({ party })),
                    catchError(() => of(CodexActions.loadParty.failure({ error: "Couldn't load the party. Retry." })))
                )
            )
        )
    );
}
