import { CdkDragDrop, DragDropModule, moveItemInArray } from '@angular/cdk/drag-drop';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Router } from '@angular/router';
import { Store } from '@ngrx/store';
import { filter } from 'rxjs';

import { ISectionDefinition, ISectionDraft, ISectionField, SectionFieldKind, SectionId } from '@core/models';
import { CampaignContextService } from '@core/services/campaign-context.service';
import { SECTION_ICON_OPTIONS, ISectionIconOption } from '@shared/icon-picker/icon-options';
import { ModalService } from '@shared/modal/modal.service';
import * as CodexActions from '@store/codex/codex.actions';
import {
    selectCanManageSections,
    selectSections,
    selectSectionsError,
    selectSectionsLoading,
    selectSectionCounts
} from '@store/codex/codex.selectors';

const EMPTY_COUNTS: Record<string, number> = {};
const FIELD_KINDS: readonly SectionFieldKind[] = ['text', 'reference', 'date'];

const fieldKeyFromLabel = (label: string): string => {
    const words = label
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()
        .split(' ')
        .filter((word) => word !== '');

    if (words.length === 0) {
        return '';
    }

    const key = words
        .map((word, index) => (index === 0 ? word : word.charAt(0).toUpperCase() + word.slice(1)))
        .join('');

    return /^[a-z]/.test(key) ? key.slice(0, 40) : '';
};

@Component({
    selector: 'cdx-section-settings',
    standalone: true,
    imports: [
        DragDropModule,
        MatButtonModule,
        MatChipsModule,
        MatFormFieldModule,
        MatIconModule,
        MatInputModule,
        MatSlideToggleModule,
        MatTooltipModule
    ],
    templateUrl: './section-settings.component.html',
    styleUrl: './section-settings.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class SectionSettingsComponent implements OnInit {
    private readonly store = inject(Store);
    private readonly router = inject(Router);
    private readonly campaignContext = inject(CampaignContextService);
    private readonly modalService = inject(ModalService);
    private readonly destroyRef = inject(DestroyRef);

    protected readonly sections = toSignal(this.store.select(selectSections), { initialValue: [] });
    protected readonly counts = toSignal(this.store.select(selectSectionCounts), { initialValue: EMPTY_COUNTS });
    protected readonly loading = toSignal(this.store.select(selectSectionsLoading), { initialValue: true });
    protected readonly error = toSignal(this.store.select(selectSectionsError), { initialValue: null });
    protected readonly canManage = toSignal(this.store.select(selectCanManageSections), { initialValue: false });

    protected readonly fieldKinds = FIELD_KINDS;
    protected readonly iconOptions = SECTION_ICON_OPTIONS;
    protected readonly maxSections = 30;

    protected readonly editing = signal(false);
    protected readonly editingId = signal<SectionId | null>(null);
    protected readonly draftLabel = signal('');
    protected readonly draftIcon = signal('label');
    protected readonly draftStatuses = signal<string[]>([]);
    protected readonly draftFields = signal<ISectionField[]>([]);
    protected readonly draftListColumns = signal<string[]>([]);
    protected readonly draftSupportsImage = signal(false);
    protected readonly draftHidden = signal(false);

    protected readonly iconSearch = signal('');
    protected readonly statusInput = signal('');

    protected readonly filteredIcons = computed<readonly ISectionIconOption[]>(() => {
        const query = this.iconSearch().trim().toLowerCase();
        if (query === '') {
            return this.iconOptions;
        }

        return this.iconOptions.filter(
            (option) => option.name.includes(query) || option.label.toLowerCase().includes(query)
        );
    });

    protected readonly isEditingCustom = computed(() => this.editingId() !== null);

    protected readonly visibleCount = computed(
        () => this.sections().filter((section) => section.hidden !== true).length
    );

    // Hiding or deleting the last visible section is rejected by the server. Disabling the control
    // keeps the slide toggle from drifting out of sync with the rejected request.
    protected canHide(section: ISectionDefinition): boolean {
        return section.hidden === true || this.visibleCount() > 1;
    }

    ngOnInit(): void {
        this.store.dispatch(CodexActions.loadSections.request({}));
    }

    protected startCreate(): void {
        this.editingId.set(null);
        this.draftLabel.set('');
        this.draftIcon.set('label');
        this.draftStatuses.set([]);
        this.draftFields.set([]);
        this.draftListColumns.set([]);
        this.draftSupportsImage.set(false);
        this.draftHidden.set(false);
        this.iconSearch.set('');
        this.statusInput.set('');
        this.editing.set(true);
    }

    protected startEdit(section: ISectionDefinition): void {
        this.editingId.set(section.section);
        this.draftLabel.set(section.label);
        this.draftIcon.set(section.icon);
        this.draftStatuses.set([...section.statuses]);
        this.draftFields.set(section.fields.map((field) => ({ ...field })));
        this.draftListColumns.set([...section.listColumns]);
        this.draftSupportsImage.set(section.supportsImage);
        this.draftHidden.set(section.hidden === true);
        this.iconSearch.set('');
        this.statusInput.set('');
        this.editing.set(true);
    }

    protected cancelEdit(): void {
        this.editing.set(false);
        this.editingId.set(null);
    }

    protected selectIcon(icon: string): void {
        this.draftIcon.set(icon);
    }

    protected addStatus(): void {
        const status = this.statusInput().trim();
        if (status === '' || this.draftStatuses().includes(status)) {
            this.statusInput.set('');
            return;
        }

        this.draftStatuses.update((statuses) => [...statuses, status]);
        this.statusInput.set('');
    }

    protected removeStatus(status: string): void {
        this.draftStatuses.update((statuses) => statuses.filter((item) => item !== status));
    }

    protected addField(): void {
        this.draftFields.update((fields) => [...fields, { key: '', label: '', kind: 'text' }]);
    }

    protected updateFieldLabel(index: number, label: string): void {
        this.draftFields.update((fields) =>
            fields.map((field, position) => {
                if (position !== index) {
                    return field;
                }

                const wasAutoKey = field.key === '' || field.key === fieldKeyFromLabel(field.label);
                return { ...field, label, key: wasAutoKey ? fieldKeyFromLabel(label) : field.key };
            })
        );
    }

    protected updateFieldKey(index: number, key: string): void {
        this.draftFields.update((fields) =>
            fields.map((field, position) => (position === index ? { ...field, key } : field))
        );
    }

    protected updateFieldKind(index: number, kind: SectionFieldKind): void {
        this.draftFields.update((fields) =>
            fields.map((field, position) => (position === index ? { ...field, kind } : field))
        );
    }

    protected removeField(index: number): void {
        this.draftFields.update((fields) => fields.filter((_field, position) => position !== index));
    }

    protected toggleColumn(key: string): void {
        if (key === '') {
            return;
        }

        this.draftListColumns.update((columns) => {
            if (columns.includes(key)) {
                return columns.filter((item) => item !== key);
            }

            // The server caps list columns at four; refuse the fifth in the UI instead of failing the
            // whole save.
            return columns.length >= 4 ? columns : [...columns, key];
        });
    }

    protected isColumnSelected(key: string): boolean {
        return this.draftListColumns().includes(key);
    }

    protected save(): void {
        const draft: ISectionDraft = {
            label: this.draftLabel().trim(),
            icon: this.draftIcon(),
            statuses: this.draftStatuses(),
            fields: this.draftFields().filter((field) => field.key.trim() !== '' && field.label.trim() !== ''),
            listColumns: this.draftListColumns().filter((key) => this.draftFields().some((field) => field.key === key)),
            supportsImage: this.draftSupportsImage(),
            hidden: this.draftHidden()
        };

        const sectionId = this.editingId();
        if (sectionId === null) {
            this.store.dispatch(CodexActions.createSection.request({ draft }));
        } else {
            this.store.dispatch(CodexActions.updateSection.request({ sectionId, changes: draft }));
        }

        this.cancelEdit();
    }

    protected toggleHidden(section: ISectionDefinition): void {
        if (!this.canHide(section)) {
            return;
        }

        this.store.dispatch(
            CodexActions.updateSection.request({
                sectionId: section.section,
                changes: { hidden: section.hidden !== true }
            })
        );
    }

    protected move(index: number, direction: -1 | 1): void {
        const target = index + direction;
        if (target < 0 || target >= this.sections().length) {
            return;
        }

        const order = this.sections().map((section) => section.section);
        moveItemInArray(order, index, target);
        this.store.dispatch(CodexActions.reorderSections.request({ order }));
    }

    protected drop(event: CdkDragDrop<ISectionDefinition[]>): void {
        if (event.previousIndex === event.currentIndex) {
            return;
        }

        const order = this.sections().map((section) => section.section);
        moveItemInArray(order, event.previousIndex, event.currentIndex);
        this.store.dispatch(CodexActions.reorderSections.request({ order }));
    }

    protected countFor(section: ISectionDefinition): number {
        return this.counts()[section.section] ?? 0;
    }

    protected deleteSection(section: ISectionDefinition): void {
        if (!this.canHide(section)) {
            return;
        }

        const count = this.countFor(section);
        const message =
            count === 0
                ? `Delete the custom section "${section.label}"?`
                : `"${section.label}" contains ${count} ${count === 1 ? 'entry' : 'entries'}. Deleting the section also deletes them.`;

        this.modalService
            .confirm({
                title: `Delete ${section.label}?`,
                message,
                confirmLabel: count === 0 ? 'Delete' : 'Delete section and entries',
                danger: true
            })
            .pipe(
                filter((confirmed) => confirmed),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe(() => {
                this.store.dispatch(
                    CodexActions.deleteSection.request({ sectionId: section.section, force: count > 0 })
                );
            });
    }

    protected openCampaign(): void {
        const slug = this.campaignContext.slug();
        if (slug !== null) {
            void this.router.navigate(['/campaigns', slug]);
        }
    }
}
