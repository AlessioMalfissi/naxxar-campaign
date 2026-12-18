import { BreakpointObserver } from '@angular/cdk/layout';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { of } from 'rxjs';

import { CodexSection, DEFAULT_SECTION_DEFINITIONS, EntryVisibility } from '@core/models';
import { CampaignContextService } from '@core/services/campaign-context.service';
import { ModalService } from '@shared/modal/modal.service';
import { buildSummary } from '@testing/entry.fixtures';
import * as CodexActions from '@store/codex/codex.actions';
import {
    selectActiveSection,
    selectCanEditEntries,
    selectCanManageSections,
    selectPlayerMode,
    selectRecentEntries,
    selectSectionCounts,
    selectSections,
    selectSidebarCollapsed,
    selectVisibleSections
} from '@store/codex/codex.selectors';
import { selectCombatInProgress, selectCombatRound } from '@store/combat/combat.selectors';
import { selectInventoryItemCount } from '@store/inventory/inventory.selectors';
import { CodexSidebarComponent } from './codex-sidebar.component';

@Component({ selector: 'cdx-route-stub', standalone: true, template: '' })
class RouteStubComponent {}

describe('CodexSidebarComponent', () => {
    let fixture: ComponentFixture<CodexSidebarComponent>;
    let component: CodexSidebarComponent;
    let store: MockStore;
    let modalService: { createEntry: jest.Mock; confirm: jest.Mock };

    beforeEach(async () => {
        // Arrange
        modalService = {
            createEntry: jest.fn().mockReturnValue(
                of({
                    title: 'Grum the Broker',
                    status: 'Alive',
                    tags: ['merchant'],
                    visibility: EntryVisibility.Dm,
                    fields: {}
                })
            ),
            confirm: jest.fn()
        };

        await TestBed.configureTestingModule({
            imports: [CodexSidebarComponent, NoopAnimationsModule],
            providers: [
                provideRouter([{ path: '**', component: RouteStubComponent }]),
                provideMockStore({ initialState: {} }),
                { provide: ModalService, useValue: modalService }
            ]
        }).compileComponents();

        store = TestBed.inject(MockStore);
        store.overrideSelector(selectActiveSection, CodexSection.Npcs);
        store.overrideSelector(selectSidebarCollapsed, false);
        store.overrideSelector(selectSectionCounts, { npcs: 3 });
        store.overrideSelector(selectRecentEntries, [buildSummary()]);
        store.overrideSelector(selectInventoryItemCount, 2);
        store.overrideSelector(selectCombatInProgress, false);
        store.overrideSelector(selectCombatRound, 0);
        store.overrideSelector(selectPlayerMode, false);
        store.overrideSelector(selectCanEditEntries, true);
        store.overrideSelector(selectCanManageSections, false);
        store.overrideSelector(selectSections, [...DEFAULT_SECTION_DEFINITIONS]);
        store.overrideSelector(selectVisibleSections, [...DEFAULT_SECTION_DEFINITIONS]);
        TestBed.inject(CampaignContextService).setSlug('naxxar');

        fixture = TestBed.createComponent(CodexSidebarComponent);
        component = fixture.componentInstance;
        fixture.detectChanges();
    });

    it('should render a nav item per section plus the party links', () => {
        // Arrange
        const items = fixture.nativeElement.querySelectorAll('.cdx-sidebar-item') as NodeListOf<HTMLElement>;

        // Act
        const activeItem = fixture.nativeElement.querySelector('.cdx-sidebar-item-active') as HTMLElement;

        // Assert
        expect(items.length).toBe(11);
        expect((activeItem.textContent ?? '').includes('3')).toBe(true);
    });

    it('should render the inventory link with its item count', () => {
        // Arrange
        const links = fixture.nativeElement.querySelectorAll('.cdx-sidebar-item') as NodeListOf<HTMLElement>;
        const inventoryLink = [...links].find((link) => (link.textContent ?? '').includes('Inventory'));

        // Assert
        expect(inventoryLink !== undefined).toBe(true);
        expect((inventoryLink?.textContent ?? '').includes('2')).toBe(true);
    });

    it('should mark the inventory link active when on the inventory route', async () => {
        // Arrange
        const router = TestBed.inject(Router);
        await router.navigateByUrl('/campaigns/naxxar/inventory');

        // Act
        const active = component['isInventoryActive']();

        // Assert
        expect(active).toBe(true);
    });

    it('should mark the inventory link inactive on other routes', async () => {
        // Arrange
        const router = TestBed.inject(Router);
        await router.navigateByUrl('/campaigns/naxxar/npcs');

        // Act
        const active = component['isInventoryActive']();

        // Assert
        expect(active).toBe(false);
    });

    it('should mark the last-opened section active while its own route is showing', async () => {
        // Arrange
        const router = TestBed.inject(Router);
        await router.navigateByUrl('/campaigns/naxxar/npcs');

        // Act
        const active = component['isSectionActive'](CodexSection.Npcs);

        // Assert
        expect(active).toBe(true);
    });

    it('should not leave a stale section highlighted once the inventory route is showing', async () => {
        // Arrange - store still remembers npcs as the last section opened before navigating away
        const router = TestBed.inject(Router);
        await router.navigateByUrl('/campaigns/naxxar/inventory');

        // Act
        const active = component['isSectionActive'](CodexSection.Npcs);

        // Assert
        expect(active).toBe(false);
    });

    it('should render no section as active while on the inventory route', async () => {
        // Arrange - the store still remembers npcs as the last section opened before navigating
        // away, exactly like a user clicking from a section into Inventory without the store
        // ever being told the section changed.
        const router = TestBed.inject(Router);

        // Act
        await router.navigateByUrl('/campaigns/naxxar/inventory');
        fixture.detectChanges();
        const activeSectionItems = fixture.nativeElement.querySelectorAll(
            '[aria-label="Codex sections"] .cdx-sidebar-item-active'
        ) as NodeListOf<HTMLElement>;
        const activeInventoryItems = fixture.nativeElement.querySelectorAll(
            '[aria-label="Party"] .cdx-sidebar-item-active'
        ) as NodeListOf<HTMLElement>;

        // Assert
        expect(activeSectionItems.length).toBe(0);
        expect(activeInventoryItems.length).toBe(1);
    });

    it('should render inventory, combat and members in the party group', () => {
        // Arrange
        const partyLinks = fixture.nativeElement.querySelectorAll(
            '[aria-label="Party"] .cdx-sidebar-item'
        ) as NodeListOf<HTMLElement>;

        // Act
        const labels = [...partyLinks].map((link) => (link.textContent ?? '').trim());

        // Assert
        expect(labels.length).toBe(3);
        expect(labels[0].startsWith('inventory_2')).toBe(true);
        expect(labels[1].includes('Combat')).toBe(true);
        expect(labels[1].includes('Round')).toBe(false);
        expect(labels[2].includes('Members')).toBe(true);
    });

    it('should render the sections settings under a preferences group for a DM', () => {
        // Arrange
        store.overrideSelector(selectCanManageSections, true);
        store.refreshState();

        // Act
        fixture.detectChanges();
        const preferences = fixture.nativeElement.querySelector('[aria-label="Preferences"]') as HTMLElement | null;
        const items = preferences?.querySelectorAll('.cdx-sidebar-item') as NodeListOf<HTMLElement> | undefined;

        // Assert
        expect(preferences !== null).toBe(true);
        expect(items?.length).toBe(2);
        expect((items?.[0].textContent ?? '').includes('Settings')).toBe(true);
        expect(items?.[0].getAttribute('href')).toBe('/campaigns/naxxar/settings/appearance');
        expect((items?.[1].textContent ?? '').includes('Sections')).toBe(true);
        expect(items?.[1].getAttribute('href')).toBe('/campaigns/naxxar/settings/sections');
        expect(
            (
                fixture.nativeElement.querySelectorAll(
                    '[aria-label="Party"] .cdx-sidebar-item'
                ) as NodeListOf<HTMLElement>
            ).length
        ).toBe(3);
    });

    it('should show only the local settings link in preferences for players', () => {
        // Arrange - canManageSections is false in the shared setup
        const preferences = fixture.nativeElement.querySelector('[aria-label="Preferences"]') as HTMLElement | null;
        const items = preferences?.querySelectorAll('.cdx-sidebar-item') as NodeListOf<HTMLElement> | undefined;

        // Assert
        expect(preferences !== null).toBe(true);
        expect(items?.length).toBe(1);
        expect((items?.[0].textContent ?? '').includes('Settings')).toBe(true);
        expect(items?.[0].getAttribute('href')).toBe('/campaigns/naxxar/settings/appearance');
        expect((items?.[0].textContent ?? '').includes('Sections')).toBe(false);
    });

    it('should mark the sections settings link active on the settings route', async () => {
        // Arrange
        store.overrideSelector(selectCanManageSections, true);
        store.refreshState();
        fixture.detectChanges();
        const router = TestBed.inject(Router);

        // Act
        await router.navigateByUrl('/campaigns/naxxar/settings/sections');
        fixture.detectChanges();
        const activeItems = fixture.nativeElement.querySelectorAll(
            '[aria-label="Preferences"] .cdx-sidebar-item-active'
        ) as NodeListOf<HTMLElement>;

        // Assert
        expect(component['isSectionSettingsActive']()).toBe(true);
        expect(activeItems.length).toBe(1);
        expect(component['isSectionActive'](CodexSection.Npcs)).toBe(false);
        expect(
            (fixture.nativeElement.querySelectorAll('.cdx-sidebar-item-active') as NodeListOf<HTMLElement>).length
        ).toBe(1);
    });

    it('should mark only the local settings link active on the appearance route', async () => {
        // Arrange
        const router = TestBed.inject(Router);

        // Act
        await router.navigateByUrl('/campaigns/naxxar/settings/appearance');
        fixture.detectChanges();
        const activeItems = fixture.nativeElement.querySelectorAll(
            '.cdx-sidebar-item-active'
        ) as NodeListOf<HTMLElement>;

        // Assert
        expect(component['isAppearanceSettingsActive']()).toBe(true);
        expect(component['isSectionActive'](CodexSection.Npcs)).toBe(false);
        expect(activeItems.length).toBe(1);
        expect((activeItems[0].textContent ?? '').includes('Settings')).toBe(true);
    });

    it('should render maps as its own group between the sections and the party', () => {
        // Arrange
        const navs = [...(fixture.nativeElement.querySelectorAll('nav') as NodeListOf<HTMLElement>)];
        const labels = navs.map((nav) => nav.getAttribute('aria-label'));

        // Act
        const mapsIndex = labels.indexOf('Maps');
        const partyIndex = labels.indexOf('Party');
        const mapsLink = fixture.nativeElement.querySelector('[aria-label="Maps"] .cdx-sidebar-item') as HTMLElement;

        // Assert
        expect(mapsIndex).toBeGreaterThan(-1);
        expect(partyIndex).toBe(mapsIndex + 1);
        expect((mapsLink.textContent ?? '').includes('Maps')).toBe(true);
    });

    it('should mark only the maps link active on the maps route', async () => {
        // Arrange
        const router = TestBed.inject(Router);

        // Act
        await router.navigateByUrl('/campaigns/naxxar/maps');
        fixture.detectChanges();
        const activeItems = fixture.nativeElement.querySelectorAll(
            '.cdx-sidebar-item-active'
        ) as NodeListOf<HTMLElement>;

        // Assert
        expect(component['isMapsActive']()).toBe(true);
        expect(component['isInventoryActive']()).toBe(false);
        expect(component['isSectionActive'](CodexSection.Npcs)).toBe(false);
        expect(activeItems.length).toBe(1);
        expect((activeItems[0].textContent ?? '').includes('Maps')).toBe(true);
    });

    it('should show the current round on the combat link while a fight is running', () => {
        // Arrange
        store.overrideSelector(selectCombatInProgress, true);
        store.overrideSelector(selectCombatRound, 4);
        store.refreshState();

        // Act
        fixture.detectChanges();
        const partyLinks = fixture.nativeElement.querySelectorAll(
            '[aria-label="Party"] .cdx-sidebar-item'
        ) as NodeListOf<HTMLElement>;

        // Assert
        expect((partyLinks[1].textContent ?? '').includes('Round 4')).toBe(true);
    });

    it('should mark only the combat link active on the combat route', async () => {
        // Arrange
        const router = TestBed.inject(Router);

        // Act
        await router.navigateByUrl('/campaigns/naxxar/combat');
        fixture.detectChanges();
        const activeItems = fixture.nativeElement.querySelectorAll(
            '.cdx-sidebar-item-active'
        ) as NodeListOf<HTMLElement>;

        // Assert
        expect(component['isCombatActive']()).toBe(true);
        expect(component['isInventoryActive']()).toBe(false);
        expect(component['isSectionActive'](CodexSection.Npcs)).toBe(false);
        expect(activeItems.length).toBe(1);
        expect((activeItems[0].textContent ?? '').includes('Combat')).toBe(true);
    });

    it('should report zero for a section without entries', () => {
        // Arrange
        const section = CodexSection.Places;

        // Act
        const count = component['countFor'](section);

        // Assert
        expect(count).toBe(0);
    });

    it('should render the recent entries of the active section', () => {
        // Arrange
        const recent = fixture.nativeElement.querySelectorAll('.cdx-sidebar-recent') as NodeListOf<HTMLElement>;

        // Act
        const label = recent[0].textContent ?? '';

        // Assert
        expect(recent.length).toBe(1);
        expect(label.includes('Vaelith Corrun')).toBe(true);
    });

    it('should mark the open entry as active', async () => {
        // Arrange
        const router = TestBed.inject(Router);
        await router.navigateByUrl('/campaigns/naxxar/npcs/vaelith-corrun');

        // Act
        const active = component['isActiveEntry'](buildSummary());

        // Assert
        expect(active).toBe(true);
    });

    it('should hide the labels and counts when collapsed', () => {
        // Arrange
        store.overrideSelector(selectSidebarCollapsed, true);
        store.refreshState();

        // Act
        fixture.detectChanges();

        // Assert
        expect(fixture.nativeElement.querySelector('.cdx-sidebar-label') === null).toBe(true);
        expect(fixture.nativeElement.querySelector('[aria-label="New entry"]') !== null).toBe(true);
    });

    it('should dispatch a create request with the details entered in the modal', () => {
        // Arrange
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        const newEntryButton = fixture.nativeElement.querySelector('.cdx-sidebar-new') as HTMLButtonElement;

        // Act
        newEntryButton.click();

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(
            CodexActions.createEntry.request({
                section: CodexSection.Npcs,
                title: 'Grum the Broker',
                status: 'Alive',
                tags: ['merchant'],
                visibility: EntryVisibility.Dm,
                fields: {}
            })
        );
    });

    it('should let a Player+ open the create modal without the DM-only visibility option', () => {
        // Arrange
        store.overrideSelector(selectPlayerMode, true);
        store.overrideSelector(selectCanEditEntries, true);
        store.refreshState();

        // Act
        fixture.detectChanges();
        component['createEntry']();

        // Assert
        expect(modalService.createEntry).toHaveBeenCalledWith(expect.objectContaining({ canSetDmVisibility: false }));
    });

    it('should hide the new entry action for a plain player', () => {
        // Arrange
        store.overrideSelector(selectPlayerMode, true);
        store.overrideSelector(selectCanEditEntries, false);
        store.refreshState();

        // Act
        fixture.detectChanges();

        // Assert
        expect(fixture.nativeElement.querySelector('.cdx-sidebar-new') === null).toBe(true);
        expect(fixture.nativeElement.querySelector('[aria-label="New entry"]') === null).toBe(true);
    });

    it('should not dispatch when the modal is dismissed', () => {
        // Arrange
        modalService.createEntry.mockReturnValue(of(null));
        const dispatchSpy = jest.spyOn(store, 'dispatch');

        // Act
        component['createEntry']();

        // Assert
        expect(dispatchSpy).not.toHaveBeenCalled();
    });

    it('should render a backdrop only while the sidebar is expanded', () => {
        // Arrange - expanded by default (selectSidebarCollapsed is false in this suite's setup)

        // Act
        const backdrop = fixture.nativeElement.querySelector('.cdx-sidebar-backdrop');

        // Assert
        expect(backdrop !== null).toBe(true);
    });

    it('should hide the backdrop when collapsed', () => {
        // Arrange
        store.overrideSelector(selectSidebarCollapsed, true);
        store.refreshState();

        // Act
        fixture.detectChanges();
        const backdrop = fixture.nativeElement.querySelector('.cdx-sidebar-backdrop');

        // Assert
        expect(backdrop === null).toBe(true);
    });

    it('should toggle the sidebar closed when the backdrop is clicked', () => {
        // Arrange
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        const backdrop = fixture.nativeElement.querySelector('.cdx-sidebar-backdrop') as HTMLElement;

        // Act
        backdrop.click();

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(CodexActions.sidebarToggled());
    });

    it('should collapse an expanded sidebar after navigating on tablet and phone viewports', async () => {
        // Arrange
        const observer = TestBed.inject(BreakpointObserver);
        const isMatchedSpy = jest.spyOn(observer, 'isMatched').mockReturnValue(true);
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        const router = TestBed.inject(Router);

        // Act
        await router.navigateByUrl('/campaigns/naxxar/combat');

        // Assert
        expect(isMatchedSpy).toHaveBeenCalledWith('(max-width: 1023px)');
        expect(dispatchSpy).toHaveBeenCalledWith(CodexActions.sidebarCollapsedSet({ collapsed: true }));
    });

    it('should leave the sidebar open after navigating on desktop viewports', async () => {
        // Arrange
        const observer = TestBed.inject(BreakpointObserver);
        jest.spyOn(observer, 'isMatched').mockReturnValue(false);
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        const router = TestBed.inject(Router);

        // Act
        await router.navigateByUrl('/campaigns/naxxar/combat');

        // Assert
        expect(dispatchSpy).not.toHaveBeenCalledWith(CodexActions.sidebarCollapsedSet({ collapsed: true }));
    });

    it('should not dispatch another collapse when the sidebar is already collapsed', async () => {
        // Arrange
        store.overrideSelector(selectSidebarCollapsed, true);
        store.refreshState();
        fixture.detectChanges();
        const observer = TestBed.inject(BreakpointObserver);
        jest.spyOn(observer, 'isMatched').mockReturnValue(true);
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        const router = TestBed.inject(Router);

        // Act
        await router.navigateByUrl('/campaigns/naxxar/combat');

        // Assert
        expect(dispatchSpy).not.toHaveBeenCalledWith(CodexActions.sidebarCollapsedSet({ collapsed: true }));
    });
});
