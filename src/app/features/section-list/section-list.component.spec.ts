import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { Component, input, output } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, ParamMap, Router } from '@angular/router';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { BehaviorSubject, map } from 'rxjs';

import { CodexSection, DEFAULT_SECTION_DEFINITIONS } from '@core/models';
import { CampaignContextService } from '@core/services/campaign-context.service';
import { TABLET_AND_BELOW_QUERY } from '@core/utils/viewport.util';
import { DataTableComponent } from '@shared/datatable/data-table.component';
import { IDataTableColumn, IDataTableRow } from '@shared/datatable/i-data-table';
import { buildSummary } from '@testing/entry.fixtures';
import * as CodexActions from '@store/codex/codex.actions';
import { selectActiveRole } from '@store/auth/auth.selectors';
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
import { SectionListComponent } from './section-list.component';

@Component({ selector: 'cdx-data-table', standalone: true, template: '' })
class DataTableMockComponent {
    readonly columns = input<IDataTableColumn[]>([]);
    readonly rows = input<IDataTableRow[]>([]);
    readonly loading = input<boolean>(false);
    readonly emptyMessage = input<string>('');
    readonly rowActivated = output<string>();
}

describe('SectionListComponent', () => {
    let fixture: ComponentFixture<SectionListComponent>;
    let component: SectionListComponent;
    let store: MockStore;
    let paramMap$: BehaviorSubject<ParamMap>;
    let router: { navigate: jest.Mock };
    let compactViewport$: BehaviorSubject<boolean>;

    beforeEach(async () => {
        // Arrange
        paramMap$ = new BehaviorSubject<ParamMap>(convertToParamMap({ section: CodexSection.Npcs }));
        router = { navigate: jest.fn().mockResolvedValue(true) };
        compactViewport$ = new BehaviorSubject(false);

        await TestBed.configureTestingModule({
            imports: [SectionListComponent, NoopAnimationsModule],
            providers: [
                provideMockStore({ initialState: {} }),
                { provide: ActivatedRoute, useValue: { paramMap: paramMap$.asObservable() } },
                { provide: Router, useValue: router }
            ]
        })
            .overrideComponent(SectionListComponent, {
                remove: { imports: [DataTableComponent] },
                add: { imports: [DataTableMockComponent] }
            })
            .compileComponents();

        store = TestBed.inject(MockStore);
        store.overrideSelector(selectSectionEntries, [buildSummary()]);
        store.overrideSelector(selectSectionTags, ['ally', 'silver-ledger']);
        store.overrideSelector(selectFilters, { status: null, tags: [], query: '' });
        store.overrideSelector(selectIndexLoading, false);
        store.overrideSelector(selectEntryTitles, {});
        store.overrideSelector(selectSections, [...DEFAULT_SECTION_DEFINITIONS]);
        store.overrideSelector(selectSectionsLoading, false);
        store.overrideSelector(selectSectionsResolved, true);
        store.overrideSelector(selectSectionsError, null);
        store.overrideSelector(selectActiveRole, 'dm');
        TestBed.inject(CampaignContextService).setSlug('naxxar');
        jest.spyOn(TestBed.inject(BreakpointObserver), 'observe').mockReturnValue(
            compactViewport$.pipe(
                map((matches): BreakpointState => ({
                    matches,
                    breakpoints: { [TABLET_AND_BELOW_QUERY]: matches }
                }))
            )
        );

        fixture = TestBed.createComponent(SectionListComponent);
        component = fixture.componentInstance;
    });

    it('should announce the opened section from the route', () => {
        // Arrange
        const dispatchSpy = jest.spyOn(store, 'dispatch');

        // Act
        paramMap$.next(convertToParamMap({ section: CodexSection.Places }));
        fixture.detectChanges();

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(CodexActions.sectionOpened({ section: CodexSection.Places }));
    });

    it('should ignore a route without a section', () => {
        // Arrange
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        dispatchSpy.mockClear();

        // Act
        paramMap$.next(convertToParamMap({}));
        fixture.detectChanges();

        // Assert
        expect(dispatchSpy).not.toHaveBeenCalled();
    });

    it('should send a player away from a hidden section', () => {
        // Arrange
        store.overrideSelector(
            selectSections,
            DEFAULT_SECTION_DEFINITIONS.map((section) => ({
                ...section,
                hidden: section.section === CodexSection.Npcs
            }))
        );
        store.overrideSelector(selectActiveRole, 'player');
        store.refreshState();

        // Act
        fixture.detectChanges();

        // Assert
        expect(router.navigate).toHaveBeenCalledWith(['/campaigns', 'naxxar']);
    });

    it('should send a player away from an unknown section', () => {
        // Arrange
        store.overrideSelector(
            selectSections,
            DEFAULT_SECTION_DEFINITIONS.filter((section) => section.section !== CodexSection.Npcs)
        );
        store.overrideSelector(selectActiveRole, 'player');
        store.refreshState();

        // Act
        fixture.detectChanges();

        // Assert
        expect(router.navigate).toHaveBeenCalledWith(['/campaigns', 'naxxar']);
    });

    it('should let a DM open a hidden section and explain it is hidden', () => {
        // Arrange
        store.overrideSelector(
            selectSections,
            DEFAULT_SECTION_DEFINITIONS.map((section) => ({
                ...section,
                hidden: section.section === CodexSection.Npcs
            }))
        );
        store.refreshState();

        // Act
        fixture.detectChanges();

        // Assert
        expect(router.navigate).not.toHaveBeenCalled();
        expect(fixture.nativeElement.querySelector('.cdx-section-notice').textContent).toContain('hidden from players');
    });

    it('should build the columns from the section definition', () => {
        // Arrange
        fixture.detectChanges();

        // Act
        const keys = component['columns']().map((column) => column.key);

        // Assert
        expect(keys).toEqual(['title', 'status', 'race', 'role', 'tags', 'updated']);
    });

    it('should build a row per entry with its section fields', () => {
        // Arrange
        fixture.detectChanges();

        // Act
        const rows = component['rows']();

        // Assert
        expect(rows.length).toBe(1);
        expect(rows[0].cells['title']).toBe('Vaelith Corrun');
        expect(rows[0].cells['race']).toBe('Half-elf');
        expect(rows[0].chip).toBe('Alive');
    });

    it('should show the updated date as day, month and year', () => {
        // Arrange
        store.overrideSelector(selectSectionEntries, [buildSummary({ updatedAt: '2026-08-25T23:30:00.000Z' })]);
        store.refreshState();

        // Act
        fixture.detectChanges();

        // Assert
        expect(component['rows']()[0].cells['updated']).toBe('26/08/2026');
    });

    it('should show a date field as day, month and year', () => {
        // Arrange
        store.overrideSelector(selectSectionEntries, [
            buildSummary({ section: CodexSection.Story, fields: { session: '14', realDate: '2026-08-25' } })
        ]);
        store.refreshState();
        paramMap$.next(convertToParamMap({ section: CodexSection.Story }));

        // Act
        fixture.detectChanges();

        // Assert
        expect(component['rows']()[0].cells['realDate']).toBe('25/08/2026');
        expect(component['rows']()[0].cells['session']).toBe('14');
    });

    it('should fall back to a dash for a missing field', () => {
        // Arrange
        store.overrideSelector(selectSectionEntries, [buildSummary({ fields: {} })]);
        store.refreshState();

        // Act
        fixture.detectChanges();

        // Assert
        expect(component['rows']()[0].cells['race']).toBe('—');
    });

    it('should switch the list view', () => {
        // Arrange
        fixture.detectChanges();

        // Act
        component['setView']('cards');
        fixture.detectChanges();

        // Assert
        expect(component['view']()).toBe('cards');
    });

    it('should force card view and hide the view toggle on compact viewports', () => {
        // Arrange
        compactViewport$.next(true);

        // Act
        fixture.detectChanges();

        // Assert
        expect(component['effectiveView']()).toBe('cards');
        expect(fixture.nativeElement.querySelector('cdx-data-table')).toBeNull();
        expect(fixture.nativeElement.querySelector('.cdx-card-grid')).not.toBeNull();
        expect(fixture.nativeElement.querySelector('[aria-label="Table view"]')).toBeNull();
        expect(fixture.nativeElement.querySelector('[aria-label="Card view"]')).toBeNull();
    });

    it('should apply and clear a status filter', () => {
        // Arrange
        fixture.detectChanges();
        const dispatchSpy = jest.spyOn(store, 'dispatch');

        // Act
        component['toggleStatus']('Alive');

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(CodexActions.filtersChanged({ status: 'Alive', tags: [], query: '' }));
    });

    it('should clear a status filter that is already applied', () => {
        // Arrange
        store.overrideSelector(selectFilters, { status: 'Alive', tags: [], query: '' });
        store.refreshState();
        fixture.detectChanges();
        const dispatchSpy = jest.spyOn(store, 'dispatch');

        // Act
        component['toggleStatus']('Alive');

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(CodexActions.filtersChanged({ status: null, tags: [], query: '' }));
    });

    it('should add and remove a tag filter', () => {
        // Arrange
        store.overrideSelector(selectFilters, { status: null, tags: ['ally'], query: '' });
        store.refreshState();
        fixture.detectChanges();
        const dispatchSpy = jest.spyOn(store, 'dispatch');

        // Act
        component['toggleTag']('ally');
        component['toggleTag']('silver-ledger');

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(CodexActions.filtersChanged({ status: null, tags: [], query: '' }));
        expect(dispatchSpy).toHaveBeenCalledWith(
            CodexActions.filtersChanged({ status: null, tags: ['ally', 'silver-ledger'], query: '' })
        );
    });

    it('should navigate to the activated entry', () => {
        // Arrange
        fixture.detectChanges();

        // Act
        component['openEntry']('npcs:vaelith-corrun');

        // Assert
        expect(router.navigate).toHaveBeenCalledWith(['/campaigns', 'naxxar', 'npcs', 'vaelith-corrun']);
    });

    it('should ignore an activation for an unknown id', () => {
        // Arrange
        fixture.detectChanges();

        // Act
        component['openEntry']('npcs:nobody');

        // Assert
        expect(router.navigate).not.toHaveBeenCalled();
    });

    it('should navigate when a card is opened', () => {
        // Arrange
        fixture.detectChanges();

        // Act
        component['openSummary'](buildSummary());

        // Assert
        expect(router.navigate).toHaveBeenCalledWith(['/campaigns', 'naxxar', 'npcs', 'vaelith-corrun']);
    });

    it('should show a small thumbnail in card view when an entry has an image', () => {
        // Arrange
        store.overrideSelector(selectSectionEntries, [buildSummary({ imageUpdatedAt: '2026-08-26T00:00:00.000Z' })]);
        store.refreshState();
        fixture.detectChanges();
        component['setView']('cards');

        // Act
        fixture.detectChanges();

        // Assert
        const image = fixture.nativeElement.querySelector('.cdx-card-thumb') as HTMLImageElement;
        expect(image).not.toBeNull();
        expect(image.getAttribute('src')).toBe(
            '/api/campaigns/naxxar/entries/npcs/vaelith-corrun/image?v=2026-08-26T00%3A00%3A00.000Z'
        );
    });

    it('should leave the card layout unchanged when an entry has no image', () => {
        // Arrange
        fixture.detectChanges();
        component['setView']('cards');

        // Act
        fixture.detectChanges();

        // Assert
        expect(fixture.nativeElement.querySelector('.cdx-card-thumb')).toBeNull();
        expect(fixture.nativeElement.querySelector('.cdx-card-heading')).not.toBeNull();
    });

    it('should not add image data to table rows', () => {
        // Arrange
        store.overrideSelector(selectSectionEntries, [buildSummary({ imageUpdatedAt: '2026-08-26T00:00:00.000Z' })]);
        store.refreshState();

        // Act
        fixture.detectChanges();

        // Assert
        expect(component['rows']()[0].cells['image']).toBeUndefined();
        expect(component['columns']().some((column) => column.key === 'image')).toBe(false);
    });
});
