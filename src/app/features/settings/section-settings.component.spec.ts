import { CdkDragDrop } from '@angular/cdk/drag-drop';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { of } from 'rxjs';

import { DEFAULT_SECTION_DEFINITIONS, ISectionDefinition } from '@core/models';
import { CampaignContextService } from '@core/services/campaign-context.service';
import { ModalService } from '@shared/modal/modal.service';
import * as CodexActions from '@store/codex/codex.actions';
import {
    selectCanManageSections,
    selectSections,
    selectSectionsError,
    selectSectionsLoading,
    selectSectionCounts
} from '@store/codex/codex.selectors';
import { SectionSettingsComponent } from './section-settings.component';

const CUSTOM: ISectionDefinition = {
    section: 'factions',
    label: 'Factions',
    icon: 'flag',
    statuses: ['Active', 'Defunct'],
    fields: [
        { key: 'goal', label: 'Goal', kind: 'text' },
        { key: 'base', label: 'Base', kind: 'reference' },
        { key: 'founded', label: 'Founded', kind: 'date' }
    ],
    listColumns: ['goal'],
    supportsImage: true,
    custom: true,
    hidden: false
};

const SECTIONS: ISectionDefinition[] = [...DEFAULT_SECTION_DEFINITIONS, CUSTOM];

describe('SectionSettingsComponent', () => {
    let fixture: ComponentFixture<SectionSettingsComponent>;
    let component: SectionSettingsComponent;
    let store: MockStore;
    let dispatchSpy: jest.SpyInstance;
    let router: { navigate: jest.Mock };
    let modalService: { confirm: jest.Mock };

    const create = async (overrides: Partial<Record<'sections' | 'manage' | 'error' | 'loading', unknown>> = {}) => {
        await TestBed.configureTestingModule({
            imports: [SectionSettingsComponent, NoopAnimationsModule],
            providers: [
                provideRouter([]),
                provideMockStore({ initialState: {} }),
                { provide: Router, useValue: router },
                { provide: ModalService, useValue: modalService },
                { provide: CampaignContextService, useValue: { slug: () => 'naxxar' } }
            ]
        }).compileComponents();

        store = TestBed.inject(MockStore);
        store.overrideSelector(selectSections, (overrides.sections as ISectionDefinition[]) ?? SECTIONS);
        store.overrideSelector(selectSectionCounts, { npcs: 3, factions: 2 });
        store.overrideSelector(selectSectionsLoading, (overrides.loading as boolean) ?? false);
        store.overrideSelector(selectSectionsError, (overrides.error as string | null) ?? null);
        store.overrideSelector(selectCanManageSections, (overrides.manage as boolean) ?? true);
        dispatchSpy = jest.spyOn(store, 'dispatch');

        fixture = TestBed.createComponent(SectionSettingsComponent);
        component = fixture.componentInstance;
        fixture.detectChanges();
    };

    beforeEach(() => {
        router = { navigate: jest.fn().mockResolvedValue(true) };
        modalService = { confirm: jest.fn().mockReturnValue(of(true)) };
    });

    it('should load the section list on init', async () => {
        // Act
        await create();

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(CodexActions.loadSections.request({}));
    });

    it('should render a row for every section and badge built-ins and custom ones', async () => {
        // Act
        await create();

        // Assert
        const rows: NodeListOf<HTMLElement> = fixture.nativeElement.querySelectorAll('.cdx-settings-row');
        expect(rows.length).toBe(SECTIONS.length);
        expect(fixture.nativeElement.textContent).toContain('Built-in');
        expect(fixture.nativeElement.textContent).toContain('Custom');
        expect(fixture.nativeElement.querySelectorAll('.cdx-settings-delete').length).toBe(1);
    });

    it('should place the custom actions before the shared row controls', async () => {
        // Act
        await create();
        const rows = [...fixture.nativeElement.querySelectorAll('.cdx-settings-row')] as HTMLElement[];
        const customRow = rows[rows.length - 1];
        const builtInRow = rows[0];
        const actions = customRow.querySelector('.cdx-settings-actions') as HTMLElement;
        const lead = customRow.querySelector('.cdx-settings-row-lead') as HTMLElement;
        const controls = customRow.querySelector('.cdx-settings-row-controls') as HTMLElement;
        const actionLabels = [...actions.querySelectorAll('button')].map((button) => button.getAttribute('aria-label'));
        const count = customRow.querySelector('.cdx-settings-row-count') as HTMLElement;
        const visible = customRow.querySelector('.cdx-settings-visible') as HTMLElement;
        const moveUp = customRow.querySelector('[aria-label="Move up"]') as HTMLElement;

        // Assert
        expect(actionLabels).toEqual(['Edit Factions', 'Delete Factions']);
        expect(lead.contains(actions)).toBe(true);
        expect(controls.contains(count)).toBe(true);
        expect(controls.contains(visible)).toBe(true);
        expect(controls.contains(moveUp)).toBe(true);
        expect(actions.compareDocumentPosition(count) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(actions.compareDocumentPosition(visible) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(actions.compareDocumentPosition(moveUp) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(builtInRow.querySelector('.cdx-settings-actions') === null).toBe(true);
    });

    it('should warn a non-DM instead of offering section management', async () => {
        // Act
        await create({ manage: false });

        // Assert
        expect(fixture.nativeElement.querySelector('.cdx-settings-error').textContent).toContain(
            'Only the Dungeon Master'
        );
    });

    it('should show a server error', async () => {
        // Act
        await create({ error: 'Sections are offline' });

        // Assert
        expect(fixture.nativeElement.querySelector('.cdx-settings-error').textContent).toContain(
            'Sections are offline'
        );
    });

    it('should start a blank custom draft', async () => {
        // Arrange
        await create();

        // Act
        component['startCreate']();

        // Assert
        expect(component['editing']()).toBe(true);
        expect(component['editingId']()).toBeNull();
        expect(component['draftLabel']()).toBe('');
        expect(component['draftIcon']()).toBe('label');
        expect(component['draftStatuses']()).toEqual([]);
    });

    it('should copy a custom section into the editor', async () => {
        // Arrange
        await create();

        // Act
        component['startEdit'](CUSTOM);

        // Assert
        expect(component['editingId']()).toBe('factions');
        expect(component['draftLabel']()).toBe('Factions');
        expect(component['draftFields']()).toEqual(CUSTOM.fields);
        expect(component['draftListColumns']()).toEqual(['goal']);
    });

    it('should create a custom section with only complete fields and valid columns', async () => {
        // Arrange
        await create();
        component['startCreate']();
        component['draftLabel'].set('Factions');
        component['selectIcon']('flag');
        component['statusInput'].set('Active');
        component['addStatus']();
        component['addField']();
        component['updateFieldLabel'](0, 'Goal');
        component['addField']();
        component['updateFieldLabel'](1, '  ');
        component['toggleColumn']('goal');
        component['toggleColumn']('');
        component['draftSupportsImage'].set(true);

        // Act
        component['save']();

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(
            CodexActions.createSection.request({
                draft: {
                    label: 'Factions',
                    icon: 'flag',
                    statuses: ['Active'],
                    fields: [{ key: 'goal', label: 'Goal', kind: 'text' }],
                    listColumns: ['goal'],
                    supportsImage: true,
                    hidden: false
                }
            })
        );
        expect(component['editing']()).toBe(false);
    });

    it('should update an existing custom section', async () => {
        // Arrange
        await create();
        component['startEdit'](CUSTOM);
        component['draftLabel'].set('The Factions');

        // Act
        component['save']();

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(
            CodexActions.updateSection.request({
                sectionId: 'factions',
                changes: expect.objectContaining({ label: 'The Factions', icon: 'flag' })
            })
        );
    });

    it('should ignore blank and duplicate statuses', async () => {
        // Arrange
        await create();
        component['statusInput'].set('   ');

        // Act
        component['addStatus']();

        // Assert
        expect(component['draftStatuses']()).toEqual([]);

        // Arrange
        component['draftStatuses'].set(['Active']);
        component['statusInput'].set('Active');

        // Act
        component['addStatus']();

        // Assert
        expect(component['draftStatuses']()).toEqual(['Active']);
    });

    it('should remove a status', async () => {
        // Arrange
        await create();
        component['draftStatuses'].set(['Active', 'Defunct']);

        // Act
        component['removeStatus']('Active');

        // Assert
        expect(component['draftStatuses']()).toEqual(['Defunct']);
    });

    it('should keep a manually edited field key when the label changes', async () => {
        // Arrange
        await create();
        component['startCreate']();
        component['addField']();
        component['updateFieldLabel'](0, 'Goal');
        component['updateFieldKey'](0, 'objective');

        // Act
        component['updateFieldLabel'](0, 'Main goal');

        // Assert
        expect(component['draftFields']()[0]).toEqual({ key: 'objective', label: 'Main goal', kind: 'text' });
    });

    it('should remove a field and support changing its kind', async () => {
        // Arrange
        await create();
        component['startEdit'](CUSTOM);

        // Act
        component['updateFieldKind'](0, 'date');
        component['removeField'](0);

        // Assert
        expect(component['draftFields']()).toEqual([
            { key: 'base', label: 'Base', kind: 'reference' },
            { key: 'founded', label: 'Founded', kind: 'date' }
        ]);
    });

    it('should deselect a column that is already selected', async () => {
        // Arrange
        await create();
        component['startEdit'](CUSTOM);

        // Act
        component['toggleColumn']('goal');

        // Assert
        expect(component['isColumnSelected']('goal') ?? false).toBe(false);
    });

    it('should stop at four list columns', async () => {
        // Arrange
        await create();
        component['draftFields'].set([
            { key: 'a', label: 'A', kind: 'text' },
            { key: 'b', label: 'B', kind: 'text' },
            { key: 'c', label: 'C', kind: 'text' },
            { key: 'd', label: 'D', kind: 'text' },
            { key: 'e', label: 'E', kind: 'text' }
        ]);
        component['draftListColumns'].set(['a', 'b', 'c', 'd']);

        // Act
        component['toggleColumn']('e');

        // Assert
        expect(component['draftListColumns']()).toEqual(['a', 'b', 'c', 'd']);
    });

    it('should filter the icon picker by name and label', async () => {
        // Arrange
        await create();

        // Act
        component['iconSearch'].set('flag');

        // Assert
        expect(component['filteredIcons']().some((icon) => icon.name === 'flag')).toBe(true);

        // Act
        component['iconSearch'].set('zzzz');

        // Assert
        expect(component['filteredIcons']().length).toBe(0);
    });

    it('should toggle a section between visible and hidden', async () => {
        // Arrange
        await create();

        // Act
        component['toggleHidden'](CUSTOM);

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(
            CodexActions.updateSection.request({ sectionId: 'factions', changes: { hidden: true } })
        );

        // Act
        component['toggleHidden']({ ...CUSTOM, hidden: true });

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(
            CodexActions.updateSection.request({ sectionId: 'factions', changes: { hidden: false } })
        );
    });

    it('should not hide or delete the last visible section', async () => {
        // Arrange
        await create({ sections: [{ ...CUSTOM }] });
        const toggle: HTMLButtonElement = fixture.nativeElement.querySelector('[role="switch"]');
        const remove: HTMLButtonElement = fixture.nativeElement.querySelector('.cdx-settings-delete');

        // Act
        component['toggleHidden'](CUSTOM);
        component['deleteSection'](CUSTOM);

        // Assert
        expect(component['canHide'](CUSTOM)).toBe(false);
        expect(toggle.disabled).toBe(true);
        expect(remove.disabled).toBe(true);
        expect(dispatchSpy).not.toHaveBeenCalledWith(
            CodexActions.updateSection.request({ sectionId: 'factions', changes: { hidden: true } })
        );
        expect(modalService.confirm).not.toHaveBeenCalled();
    });

    it('should allow hiding a section while another one stays visible', async () => {
        // Arrange
        await create();

        // Act / Assert
        expect(component['canHide'](CUSTOM)).toBe(true);
    });

    it('should move a section up with the arrow buttons', async () => {
        // Arrange
        await create();

        // Act
        component['move'](1, -1);

        // Assert
        const order = SECTIONS.map((section) => section.section);
        [order[0], order[1]] = [order[1], order[0]];
        expect(dispatchSpy).toHaveBeenCalledWith(CodexActions.reorderSections.request({ order }));
    });

    it('should ignore moves past either end', async () => {
        // Arrange
        await create();

        // Act
        component['move'](0, -1);
        component['move'](SECTIONS.length - 1, 1);

        // Assert
        expect(
            dispatchSpy.mock.calls.some(([action]) => action.type === CodexActions.reorderSections.request.type)
        ).toBe(false);
    });

    it('should reorder on drop and ignore a no-op drop', async () => {
        // Arrange
        await create();

        // Act
        component['drop']({ previousIndex: 0, currentIndex: 1 } as CdkDragDrop<ISectionDefinition[]>);

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(
            CodexActions.reorderSections.request({
                order: ['players', 'npcs', 'places', 'organizations', 'story', 'rules', 'factions']
            })
        );

        // Arrange
        dispatchSpy.mockClear();

        // Act
        component['drop']({ previousIndex: 2, currentIndex: 2 } as CdkDragDrop<ISectionDefinition[]>);

        // Assert
        expect(dispatchSpy).not.toHaveBeenCalled();
    });

    it('should count the entries of a section', async () => {
        // Arrange
        await create();

        // Act / Assert
        expect(component['countFor'](CUSTOM)).toBe(2);
        expect(component['countFor']({ ...CUSTOM, section: 'empty' })).toBe(0);
    });

    it('should delete an empty custom section without force', async () => {
        // Arrange
        await create();
        store.overrideSelector(selectSectionCounts, {});
        store.refreshState();
        fixture.detectChanges();

        // Act
        component['deleteSection'](CUSTOM);

        // Assert
        expect(modalService.confirm).toHaveBeenCalledWith(expect.objectContaining({ confirmLabel: 'Delete' }));
        expect(dispatchSpy).toHaveBeenCalledWith(
            CodexActions.deleteSection.request({ sectionId: 'factions', force: false })
        );
    });

    it('should delete a populated custom section with its entries', async () => {
        // Arrange
        await create();

        // Act
        component['deleteSection'](CUSTOM);

        // Assert
        expect(modalService.confirm).toHaveBeenCalledWith(
            expect.objectContaining({
                message: expect.stringContaining('2 entries'),
                confirmLabel: 'Delete section and entries'
            })
        );
        expect(dispatchSpy).toHaveBeenCalledWith(
            CodexActions.deleteSection.request({ sectionId: 'factions', force: true })
        );
    });

    it('should not delete when the confirmation is cancelled', async () => {
        // Arrange
        modalService.confirm.mockReturnValue(of(false));
        await create();

        // Act
        component['deleteSection'](CUSTOM);

        // Assert
        expect(dispatchSpy).not.toHaveBeenCalledWith(
            CodexActions.deleteSection.request({ sectionId: 'factions', force: true })
        );
        expect(dispatchSpy).not.toHaveBeenCalledWith(
            CodexActions.deleteSection.request({ sectionId: 'factions', force: false })
        );
    });

    it('should cancel the editor', async () => {
        // Arrange
        await create();
        component['startEdit'](CUSTOM);

        // Act
        component['cancelEdit']();

        // Assert
        expect(component['editing']()).toBe(false);
        expect(component['editingId']()).toBeNull();
    });

    it('should return to the codex', async () => {
        // Arrange
        await create();

        // Act
        component['openCampaign']();

        // Assert
        expect(router.navigate).toHaveBeenCalledWith(['/campaigns', 'naxxar']);
    });
});
