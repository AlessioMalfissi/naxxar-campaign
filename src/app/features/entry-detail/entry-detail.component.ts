import {
    ChangeDetectionStrategy,
    Component,
    computed,
    DestroyRef,
    effect,
    ElementRef,
    inject,
    signal,
    viewChild
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ActivatedRoute, Router } from '@angular/router';
import { Store } from '@ngrx/store';
import { filter, map } from 'rxjs';

import {
    CodexSection,
    EntryVisibility,
    findSectionIn,
    ICodexEntry,
    ISectionDefinition,
    SaveStatus,
    SectionFieldKind,
    SectionId,
    ViewMode
} from '@core/models';
import { CodexApiService } from '@core/services/codex-api.service';
import { MarkdownExportService } from '@core/services/markdown-export.service';
import { MarkdownCommand } from '@core/services/markdown-command.service';
import { MarkdownRendererService } from '@core/services/markdown-renderer.service';
import { CampaignContextService } from '@core/services/campaign-context.service';
import { formatEuropeanDate, formatEuropeanDateTime } from '@core/utils/date-format.util';
import { entryImageUrl, prepareEntryImage } from '@core/utils/entry-image.util';
import { buildEntryId, formatReferenceValue, parseEntryId } from '@core/utils/entry-id.util';
import { ICreateEntryResult } from '@shared/modal/i-modal';
import { ModalService } from '@shared/modal/modal.service';
import { selectActiveRole } from '@store/auth/auth.selectors';
import * as CodexActions from '@store/codex/codex.actions';
import {
    selectCanEditEntries,
    selectEntryLoading,
    selectEntryTitles,
    selectOpenEntry,
    selectPlayerMode,
    selectReferencedEntries,
    selectReferencingEntries,
    selectSections,
    selectSectionsResolved,
    selectVisibleSections
} from '@store/codex/codex.selectors';
import * as EditorActions from '@store/editor/editor.actions';
import {
    selectDraftBody,
    selectIsDirty,
    selectLastSavedAt,
    selectLastSavedBy,
    selectSaveStatus,
    selectShowEditor,
    selectShowPreview,
    selectViewMode
} from '@store/editor/editor.selectors';

const EMPTY_TITLES: Record<string, string> = {};
import { MarkdownEditorComponent } from './markdown-editor.component';
import { MarkdownToolbarComponent } from './markdown-toolbar.component';

@Component({
    selector: 'cdx-entry-detail',
    standalone: true,
    imports: [
        MatButtonModule,
        MatChipsModule,
        MatIconModule,
        MatMenuModule,
        MatTooltipModule,
        MarkdownEditorComponent,
        MarkdownToolbarComponent
    ],
    templateUrl: './entry-detail.component.html',
    styleUrl: './entry-detail.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class EntryDetailComponent {
    private readonly store = inject(Store);
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly renderer = inject(MarkdownRendererService);
    private readonly campaignContext = inject(CampaignContextService);
    private readonly codexApi = inject(CodexApiService);
    private readonly exportService = inject(MarkdownExportService);
    private readonly modalService = inject(ModalService);
    private readonly destroyRef = inject(DestroyRef);

    protected readonly saveStatuses = SaveStatus;
    protected readonly viewModes = ViewMode;

    protected readonly entry = toSignal(this.store.select(selectOpenEntry), { initialValue: null });
    protected readonly draftBody = toSignal(this.store.select(selectDraftBody), { initialValue: '' });
    protected readonly saveStatus = toSignal(this.store.select(selectSaveStatus), {
        initialValue: SaveStatus.Idle
    });
    protected readonly viewMode = toSignal(this.store.select(selectViewMode), { initialValue: ViewMode.Edit });
    protected readonly showEditor = toSignal(this.store.select(selectShowEditor), { initialValue: true });
    protected readonly showPreview = toSignal(this.store.select(selectShowPreview), { initialValue: false });
    protected readonly isDirty = toSignal(this.store.select(selectIsDirty), { initialValue: false });
    protected readonly playerMode = toSignal(this.store.select(selectPlayerMode), { initialValue: false });
    protected readonly role = toSignal(this.store.select(selectActiveRole), { initialValue: null });
    protected readonly canEditEntries = toSignal(this.store.select(selectCanEditEntries), { initialValue: false });
    protected readonly canEditEntry = computed(() => {
        const entry = this.entry();
        if (entry === null || !this.canEditEntries()) {
            return false;
        }

        return this.role() === 'dm' || entry.visibility !== EntryVisibility.Dm;
    });
    protected readonly canDeleteEntry = computed(() => this.canEditEntry() && this.role() === 'dm');
    protected readonly sections = toSignal(this.store.select(selectSections), { initialValue: [] });
    protected readonly sectionsResolved = toSignal(this.store.select(selectSectionsResolved), { initialValue: false });
    protected readonly visibleSections = toSignal(this.store.select(selectVisibleSections), { initialValue: [] });
    protected readonly section = signal<SectionId>(CodexSection.Npcs);
    // The loaded entry is authoritative once it arrives; the route section is the fallback while the
    // request is in flight.
    protected readonly definition = computed<ISectionDefinition | null>(() =>
        findSectionIn(this.sections(), this.entry()?.section ?? this.section())
    );
    protected readonly isHidden = computed(() => this.definition()?.hidden === true);
    protected readonly supportsImage = computed(() => this.definition()?.supportsImage === true);
    protected readonly canEditImage = computed(() => this.canEditEntry() && this.supportsImage());
    protected readonly imageUrl = computed(() => {
        const entry = this.entry();
        if (entry === null || !this.supportsImage()) {
            return null;
        }

        return entryImageUrl(this.campaignContext.baseUrl(), entry);
    });
    protected readonly imageBusy = signal(false);
    protected readonly imageError = signal<string | null>(null);
    protected readonly loading = toSignal(this.store.select(selectEntryLoading), { initialValue: false });
    protected readonly lastSavedAt = toSignal(this.store.select(selectLastSavedAt), { initialValue: null });
    protected readonly lastSavedBy = toSignal(this.store.select(selectLastSavedBy), { initialValue: null });
    protected readonly referencingEntries = toSignal(this.store.select(selectReferencingEntries), {
        initialValue: []
    });
    protected readonly referencedEntries = toSignal(this.store.select(selectReferencedEntries), {
        initialValue: []
    });

    private readonly titles = toSignal(this.store.select(selectEntryTitles), { initialValue: EMPTY_TITLES });
    private readonly editor = viewChild(MarkdownEditorComponent);
    private readonly imageInput = viewChild<ElementRef<HTMLInputElement>>('imageInput');

    protected readonly sectionLabel = computed<string>(() => this.definition()?.label ?? '');

    protected readonly statusOptions = computed<string[]>(() => this.definition()?.statuses ?? []);

    protected readonly fields = computed(() => {
        const entry = this.entry();
        const definition = this.definition();
        if (entry === null || definition === null) {
            return [];
        }

        return definition.fields
            .map((field) => ({
                label: field.label,
                value: this.displayFieldValue(field.kind, entry.fields[field.key] ?? '')
            }))
            .filter((field) => field.value !== '');
    });

    protected readonly renderedHtml = computed<string>(() =>
        this.renderer.render(this.draftBody(), {
            titles: this.titles(),
            showDmBlocks: !this.playerMode(),
            campaignSlug: this.campaignContext.slug(),
            visibleSectionIds: this.playerMode()
                ? this.visibleSections().map((section) => section.section)
                : null
        })
    );

    protected readonly activeCommands = signal<MarkdownCommand[]>([]);

    constructor() {
        this.route.paramMap
            .pipe(
                map((params) => {
                    const section = params.get('section') as SectionId | null;
                    const slug = params.get('slug');
                    return section === null || slug === null ? null : { section, id: buildEntryId(section, slug) };
                }),
                filter((value): value is { section: SectionId; id: string } => value !== null),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe(({ section, id }) => {
                this.section.set(section);
                this.store.dispatch(CodexActions.loadEntry.request({ id }));
            });

        // The server refuses hidden sections to non-DMs. Redirect before a failed load leaves the
        // user on an empty reading pane.
        effect(() => {
            if (!this.sectionsResolved()) {
                return;
            }

            const definition = this.definition();
            if (definition === null || (definition.hidden === true && this.role() !== 'dm')) {
                this.goHome();
            }
        });
    }

    protected onBodyChanged(body: string): void {
        this.store.dispatch(EditorActions.bodyChanged({ body }));
    }

    protected onCommand(command: MarkdownCommand): void {
        this.editor()?.applyCommand(command);
    }

    protected onActiveCommands(commands: MarkdownCommand[]): void {
        this.activeCommands.set(commands);
    }

    protected onViewMode(viewMode: ViewMode): void {
        this.store.dispatch(EditorActions.viewModeChanged({ viewMode }));
    }

    protected onEntryLink(entryId: string): void {
        const reference = parseEntryId(entryId);
        const campaignSlug = this.campaignContext.slug();
        if (reference === null || campaignSlug === null) {
            return;
        }

        void this.router.navigate(['/campaigns', campaignSlug, reference.section, reference.slug]);
    }

    protected save(): void {
        this.store.dispatch(EditorActions.saveRequested());
    }

    protected cancel(): void {
        if (!this.isDirty()) {
            return;
        }

        this.modalService
            .confirm({
                title: 'Discard changes?',
                message: 'Your unsaved edits to this entry will be lost.',
                confirmLabel: 'Discard',
                danger: true
            })
            .pipe(
                filter((confirmed) => confirmed),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe(() => this.store.dispatch(EditorActions.changesDiscarded()));
    }

    protected onStatusChanged(status: string): void {
        const entry = this.entry();
        if (entry === null || status === entry.status) {
            return;
        }

        this.store.dispatch(CodexActions.saveEntry.request({ entry: { ...entry, status, body: this.draftBody() } }));
    }

    protected editEntry(): void {
        const entry = this.entry();
        if (entry === null) {
            return;
        }

        const definition = this.definition();
        if (definition === null) {
            return;
        }

        this.modalService
            .editEntry({
                title: `Edit ${entry.title}`,
                statuses: definition.statuses,
                fields: definition.fields,
                confirmLabel: 'Save changes',
                canSetDmVisibility: this.role() === 'dm',
                values: {
                    title: entry.title,
                    status: entry.status,
                    tags: entry.tags,
                    visibility: entry.visibility,
                    fields: entry.fields
                }
            })
            .pipe(
                filter((result): result is ICreateEntryResult => result !== null),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe((result) => {
                this.store.dispatch(
                    CodexActions.saveEntry.request({
                        entry: {
                            ...entry,
                            title: result.title,
                            status: result.status,
                            tags: result.tags,
                            visibility: result.visibility,
                            fields: result.fields,
                            body: this.draftBody()
                        }
                    })
                );
            });
    }

    protected toggleFavourite(): void {
        const entry = this.entry();
        if (entry === null) {
            return;
        }

        this.store.dispatch(CodexActions.favouriteToggled({ id: entry.id }));
    }

    protected exportMarkdown(): void {
        const entry = this.entry();
        if (entry === null) {
            return;
        }

        this.exportService.download({ ...entry, body: this.draftBody() } as ICodexEntry);
    }

    protected chooseImage(): void {
        this.imageInput()?.nativeElement.click();
    }

    protected onImageSelected(event: Event): void {
        const input = event.target as HTMLInputElement;
        const file = input.files?.[0] ?? null;
        input.value = '';

        const entry = this.entry();
        if (file === null || entry === null || !this.canEditImage()) {
            return;
        }

        this.imageBusy.set(true);
        this.imageError.set(null);
        prepareEntryImage(file)
            .then((image) => {
                this.codexApi
                    .uploadEntryImage(entry.id, image)
                    .pipe(takeUntilDestroyed(this.destroyRef))
                    .subscribe({
                        next: ({ id, imageUpdatedAt }) => {
                            this.store.dispatch(CodexActions.entryImageChanged({ id, imageUpdatedAt }));
                            this.imageBusy.set(false);
                        },
                        error: (error: Error) => {
                            this.imageError.set(error.message);
                            this.imageBusy.set(false);
                        }
                    });
            })
            .catch((error: unknown) => {
                this.imageError.set(
                    error instanceof Error ? error.message : "Couldn't read that image. Try another file."
                );
                this.imageBusy.set(false);
            });
    }

    protected removeImage(): void {
        const entry = this.entry();
        if (entry === null || !this.canEditImage()) {
            return;
        }

        this.imageBusy.set(true);
        this.imageError.set(null);
        this.codexApi
            .removeEntryImage(entry.id)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
                next: ({ id, imageUpdatedAt }) => {
                    this.store.dispatch(CodexActions.entryImageChanged({ id, imageUpdatedAt }));
                    this.imageBusy.set(false);
                },
                error: (error: Error) => {
                    this.imageError.set(error.message);
                    this.imageBusy.set(false);
                }
            });
    }

    protected deleteEntry(): void {
        const entry = this.entry();
        if (entry === null) {
            return;
        }

        this.modalService
            .confirm({
                title: `Delete ${entry.title}?`,
                message: 'The entry is removed from the codex. Exported markdown files are not affected.',
                confirmLabel: 'Delete',
                danger: true
            })
            .pipe(
                filter((confirmed) => confirmed),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe(() => {
                this.store.dispatch(CodexActions.deleteEntry.request({ id: entry.id }));
                const campaignSlug = this.campaignContext.slug();
                if (campaignSlug !== null) {
                    void this.router.navigate(['/campaigns', campaignSlug, entry.section]);
                }
            });
    }

    protected isDmOnly(): boolean {
        return this.entry()?.visibility === EntryVisibility.Dm;
    }

    private goHome(): void {
        const campaignSlug = this.campaignContext.slug();
        if (campaignSlug === null) {
            return;
        }

        void this.router.navigate(['/campaigns', campaignSlug]);
    }

    protected savedLabel(): string {
        const savedAt = this.lastSavedAt();
        if (savedAt === null) {
            return '';
        }

        return `Saved ${this.relativeTime(savedAt)} · edited by ${this.lastSavedBy() ?? 'DM'}`;
    }

    protected savedTooltip(): string {
        const savedAt = this.lastSavedAt();
        return savedAt === null ? '' : formatEuropeanDateTime(savedAt);
    }

    private displayFieldValue(kind: SectionFieldKind, value: string): string {
        if (value === '') {
            return value;
        }
        if (kind === 'reference') {
            return formatReferenceValue(value, this.titles());
        }
        if (kind === 'date') {
            return formatEuropeanDate(value);
        }

        return value;
    }

    private relativeTime(isoDate: string): string {
        const minutes = Math.round((Date.now() - new Date(isoDate).getTime()) / 60000);

        if (minutes < 1) {
            return 'just now';
        }
        if (minutes < 60) {
            return `${minutes} min ago`;
        }
        if (minutes < 1440) {
            return `${Math.round(minutes / 60)} h ago`;
        }

        return `on ${formatEuropeanDateTime(isoDate)}`;
    }
}
