import { BreakpointObserver } from '@angular/cdk/layout';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ActivatedRoute, Router } from '@angular/router';
import { Store } from '@ngrx/store';
import { map } from 'rxjs';

import {
    CodexSection,
    findSectionIn,
    ICodexEntrySummary,
    ISectionDefinition,
    SectionFieldKind,
    SectionId
} from '@core/models';
import { CampaignContextService } from '@core/services/campaign-context.service';
import { formatEuropeanDate } from '@core/utils/date-format.util';
import { entryImageUrl } from '@core/utils/entry-image.util';
import { formatReferenceValue } from '@core/utils/entry-id.util';
import { TABLET_AND_BELOW_QUERY } from '@core/utils/viewport.util';
import { DataTableComponent } from '@shared/datatable/data-table.component';
import { IDataTableColumn, IDataTableRow } from '@shared/datatable/i-data-table';
import { selectActiveRole } from '@store/auth/auth.selectors';
import * as CodexActions from '@store/codex/codex.actions';
import {
    selectEntryTitles,
    selectFilters,
    selectIndexLoading,
    selectSectionEntries,
    selectSections,
    selectSectionsError,
    selectSectionsLoading,
    selectSectionsResolved,
    selectSectionTags
} from '@store/codex/codex.selectors';

const EMPTY_TITLES: Record<string, string> = {};

const EMPTY_DEFINITION: ISectionDefinition = {
    section: CodexSection.Npcs,
    label: 'Section',
    icon: 'label',
    statuses: [],
    fields: [],
    listColumns: [],
    supportsImage: false
};

type ListView = 'table' | 'cards';

@Component({
    selector: 'cdx-section-list',
    standalone: true,
    imports: [MatButtonModule, MatChipsModule, MatIconModule, MatTooltipModule, DataTableComponent],
    templateUrl: './section-list.component.html',
    styleUrl: './section-list.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class SectionListComponent {
    private readonly store = inject(Store);
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly campaignContext = inject(CampaignContextService);
    private readonly destroyRef = inject(DestroyRef);
    private readonly breakpointObserver = inject(BreakpointObserver);

    protected readonly view = signal<ListView>('table');
    protected readonly compactViewport = toSignal(
        this.breakpointObserver.observe(TABLET_AND_BELOW_QUERY).pipe(map((state) => state.matches)),
        { initialValue: false }
    );
    protected readonly effectiveView = computed<ListView>(() => (this.compactViewport() ? 'cards' : this.view()));
    protected readonly entries = toSignal(this.store.select(selectSectionEntries), { initialValue: [] });
    protected readonly tags = toSignal(this.store.select(selectSectionTags), { initialValue: [] });
    protected readonly filters = toSignal(this.store.select(selectFilters), {
        initialValue: { status: null, tags: [], query: '' }
    });
    protected readonly loading = toSignal(this.store.select(selectIndexLoading), { initialValue: false });
    protected readonly titles = toSignal(this.store.select(selectEntryTitles), { initialValue: EMPTY_TITLES });
    protected readonly section = signal<SectionId>(CodexSection.Npcs);
    protected readonly sections = toSignal(this.store.select(selectSections), { initialValue: [] });
    protected readonly sectionsLoading = toSignal(this.store.select(selectSectionsLoading), { initialValue: true });
    protected readonly sectionsResolved = toSignal(this.store.select(selectSectionsResolved), { initialValue: false });
    protected readonly sectionsError = toSignal(this.store.select(selectSectionsError), { initialValue: null });
    protected readonly role = toSignal(this.store.select(selectActiveRole), { initialValue: null });

    protected readonly definition = computed(() => findSectionIn(this.sections(), this.section()) ?? EMPTY_DEFINITION);

    protected readonly isHidden = computed(() => this.definition().hidden === true);

    protected readonly columns = computed<IDataTableColumn[]>(() => [
        { key: 'title', label: 'Title', width: '28%' },
        { key: 'status', label: 'Status', width: '12%' },
        ...this.definition().listColumns.map((key) => ({
            key,
            label: this.definition().fields.find((field) => field.key === key)?.label ?? key
        })),
        { key: 'tags', label: 'Tags' },
        { key: 'updated', label: 'Updated', width: '14%' }
    ]);

    protected readonly rows = computed<IDataTableRow[]>(() => {
        const definition = this.definition();
        const titles = this.titles();

        return this.entries().map((entry) => ({
            id: entry.id,
            chip: entry.status,
            tags: entry.tags,
            cells: {
                title: entry.title,
                updated: formatEuropeanDate(entry.updatedAt),
                ...definition.listColumns.reduce<Record<string, string>>((cells, key) => {
                    const value = entry.fields[key] ?? '';
                    const field = definition.fields.find((item) => item.key === key);
                    const formatted = this.formatFieldValue(field?.kind, value, titles);
                    return { ...cells, [key]: formatted === '' ? '—' : formatted };
                }, {})
            }
        }));
    });

    constructor() {
        this.route.paramMap
            .pipe(
                map((params) => params.get('section') as SectionId | null),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe((section) => {
                if (section === null) {
                    return;
                }

                this.section.set(section);
                this.store.dispatch(CodexActions.sectionOpened({ section }));
            });

        // A hidden section is a permission boundary for non-DMs. A DM can still open it directly
        // and sees the "Hidden section" banner in the template.
        effect(() => {
            if (!this.sectionsResolved()) {
                return;
            }

            const definition = findSectionIn(this.sections(), this.section());
            const hiddenForViewer = definition !== null && definition.hidden === true && this.role() !== 'dm';
            if (definition === null || hiddenForViewer) {
                this.goHome();
            }
        });
    }

    protected setView(view: ListView): void {
        this.view.set(view);
    }

    protected toggleStatus(status: string): void {
        const current = this.filters();
        this.store.dispatch(
            CodexActions.filtersChanged({
                ...current,
                status: current.status === status ? null : status
            })
        );
    }

    protected toggleTag(tag: string): void {
        const current = this.filters();
        this.store.dispatch(
            CodexActions.filtersChanged({
                ...current,
                tags: current.tags.includes(tag) ? current.tags.filter((item) => item !== tag) : [...current.tags, tag]
            })
        );
    }

    protected openEntry(id: string): void {
        const entry = this.entries().find((item) => item.id === id);
        const campaignSlug = this.campaignContext.slug();
        if (entry === undefined || campaignSlug === null) {
            return;
        }

        void this.router.navigate(['/campaigns', campaignSlug, entry.section, entry.slug]);
    }

    protected openSummary(entry: ICodexEntrySummary): void {
        this.openEntry(entry.id);
    }

    protected imageUrlFor(entry: ICodexEntrySummary): string | null {
        if (findSectionIn(this.sections(), entry.section)?.supportsImage !== true) {
            return null;
        }

        return entryImageUrl(this.campaignContext.baseUrl(), entry);
    }

    private goHome(): void {
        const campaignSlug = this.campaignContext.slug();
        if (campaignSlug === null) {
            return;
        }

        void this.router.navigate(['/campaigns', campaignSlug]);
    }

    private formatFieldValue(
        kind: SectionFieldKind | undefined,
        value: string,
        titles: Record<string, string>
    ): string {
        if (value === '') {
            return value;
        }
        if (kind === 'reference') {
            return formatReferenceValue(value, titles);
        }
        if (kind === 'date') {
            return formatEuropeanDate(value);
        }

        return value;
    }
}
