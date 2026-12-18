import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatCheckboxChange } from '@angular/material/checkbox';
import { MatTooltip } from '@angular/material/tooltip';
import { MatSelectChange } from '@angular/material/select';
import { By } from '@angular/platform-browser';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { of } from 'rxjs';

import { ItemRarity, ItemStatus, PARTY_OWNER_ID } from '@core/models';
import { ModalService } from '@shared/modal/modal.service';
import { selectPartyEntries, selectCanEditCampaignContent } from '@store/codex/codex.selectors';
import * as InventoryActions from '@store/inventory/inventory.actions';
import { selectInventoryItems, selectInventoryLoading } from '@store/inventory/inventory.selectors';
import * as PursesActions from '@store/purses/purses.actions';
import { selectGoldByOwner } from '@store/purses/purses.selectors';
import { buildSummary } from '@testing/entry.fixtures';
import { buildInventoryItem } from '@testing/inventory.fixtures';
import { InventoryComponent } from './inventory.component';

const PLAYER = buildSummary({
    id: 'players:tessaly-oakhand',
    slug: 'tessaly-oakhand',
    title: 'Tessaly Oakhand'
});

const normalizedText = (element: Element | null): string => (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

const detailValue = (panel: Element, label: string): string => {
    const detail = Array.from(panel.querySelectorAll('.cdx-inventory-inspect-detail')).find(
        (row) => normalizedText(row.querySelector('dt')) === label
    );
    return normalizedText(detail?.querySelector('dd') ?? null);
};

describe('InventoryComponent', () => {
    let fixture: ComponentFixture<InventoryComponent>;
    let component: InventoryComponent;
    let store: MockStore;
    let modalService: { confirm: jest.Mock };

    beforeEach(async () => {
        // Arrange
        modalService = { confirm: jest.fn() };

        await TestBed.configureTestingModule({
            imports: [InventoryComponent, NoopAnimationsModule],
            providers: [provideMockStore({ initialState: {} }), { provide: ModalService, useValue: modalService }]
        }).compileComponents();

        store = TestBed.inject(MockStore);
        store.overrideSelector(selectInventoryItems, [
            buildInventoryItem({ id: 'party-item', owner: PARTY_OWNER_ID }),
            buildInventoryItem({ id: 'player-item', name: 'Rope', owner: PLAYER.id })
        ]);
        store.overrideSelector(selectInventoryLoading, false);
        store.overrideSelector(selectPartyEntries, [PLAYER]);
        store.overrideSelector(selectGoldByOwner, { [PARTY_OWNER_ID]: 120 });
        store.overrideSelector(selectCanEditCampaignContent, true);

        fixture = TestBed.createComponent(InventoryComponent);
        component = fixture.componentInstance;
        store.refreshState();
    });

    it('should request the inventory and purses on init', () => {
        // Arrange
        const dispatchSpy = jest.spyOn(store, 'dispatch');

        // Act
        fixture.detectChanges();

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(InventoryActions.loadItems.request({}));
        expect(dispatchSpy).toHaveBeenCalledWith(PursesActions.loadPurses.request({}));
    });

    it('should group items under party inventory and each player', () => {
        // Act
        fixture.detectChanges();
        const groups = component['groups']();

        // Assert
        expect(groups.length).toBe(2);
        expect(groups[0]).toEqual({
            id: PARTY_OWNER_ID,
            label: 'Party inventory',
            items: [expect.objectContaining({ id: 'party-item' })],
            totalCount: 1
        });
        expect(groups[1]).toEqual({
            id: PLAYER.id,
            label: PLAYER.title,
            items: [expect.objectContaining({ id: 'player-item' })],
            totalCount: 1
        });
    });

    it('should show the full item description as a tooltip', () => {
        // Arrange
        const description = 'A long coil of hempen rope, knotted every foot, smelling faintly of tar and the sea.';
        store.overrideSelector(selectInventoryItems, [
            buildInventoryItem({ id: 'party-item', owner: PARTY_OWNER_ID, description })
        ]);
        store.refreshState();

        // Act
        fixture.detectChanges();
        const element = fixture.debugElement.query(By.css('.cdx-inventory-description'));
        const tooltip = element.injector.get(MatTooltip);

        // Assert
        expect(tooltip.message).toBe(description);
        expect(element.nativeElement.textContent.trim()).toBe(description);
    });

    it('should report gold from the store, defaulting to zero for an owner without a purse', () => {
        // Act
        fixture.detectChanges();

        // Assert
        expect(component['goldFor'](PARTY_OWNER_ID)).toBe(120);
        expect(component['goldFor'](PLAYER.id)).toBe(0);
    });

    it('should dispatch a gold update with the entered value', () => {
        // Arrange
        fixture.detectChanges();
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        const input = document.createElement('input');
        input.value = '75';

        // Act
        component['changeGold'](PARTY_OWNER_ID, { target: input } as unknown as Event);

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(PursesActions.updateGold.request({ owner: PARTY_OWNER_ID, gold: 75 }));
    });

    it('should clamp an invalid gold input to zero', () => {
        // Arrange
        fixture.detectChanges();
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        const input = document.createElement('input');
        input.value = 'not a number';

        // Act
        component['changeGold'](PARTY_OWNER_ID, { target: input } as unknown as Event);

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(PursesActions.updateGold.request({ owner: PARTY_OWNER_ID, gold: 0 }));
    });

    it('should filter items by search query, rarity and status', () => {
        // Arrange
        store.overrideSelector(selectInventoryItems, [
            buildInventoryItem({
                id: 'potion',
                name: 'Potion of healing',
                owner: PARTY_OWNER_ID,
                rarity: ItemRarity.Common,
                status: ItemStatus.Magic
            }),
            buildInventoryItem({
                id: 'torch',
                name: 'Torch',
                owner: PARTY_OWNER_ID,
                rarity: ItemRarity.None,
                status: ItemStatus.Mundane
            })
        ]);
        store.refreshState();
        fixture.detectChanges();

        // Act
        component['filterForm'].controls.query.setValue('potion');

        // Assert
        expect(component['groups']()[0].items.map((item) => item.id)).toEqual(['potion']);
        expect(component['hasActiveFilters']()).toBe(true);
    });

    it('should report totalCount unfiltered so the empty state can distinguish no items from no matches', () => {
        // Arrange
        store.overrideSelector(selectInventoryItems, [
            buildInventoryItem({ id: 'torch', name: 'Torch', owner: PARTY_OWNER_ID })
        ]);
        store.refreshState();
        fixture.detectChanges();
        component['filterForm'].controls.query.setValue('nonexistent');

        // Act
        const group = component['groups']()[0];

        // Assert
        expect(group.items.length).toBe(0);
        expect(group.totalCount).toBe(1);
    });

    it('should clear the filters', () => {
        // Arrange
        fixture.detectChanges();
        component['filterForm'].setValue({
            query: 'potion',
            owner: PLAYER.id,
            rarity: ItemRarity.Rare,
            status: ItemStatus.Attuned,
            forSale: 'yes',
            imp: 'yes'
        });

        // Act
        component['clearFilters']();

        // Assert
        expect(component['filterForm'].getRawValue()).toEqual({
            query: '',
            owner: 'all',
            rarity: 'all',
            status: 'all',
            forSale: 'all',
            imp: 'all'
        });
        expect(component['hasActiveFilters']()).toBe(false);
    });

    it('should filter items by the for-sale and IMP flags', () => {
        // Arrange
        store.overrideSelector(selectInventoryItems, [
            buildInventoryItem({ id: 'for-sale-imp', owner: PARTY_OWNER_ID, forSale: true, imp: true }),
            buildInventoryItem({ id: 'for-sale-only', owner: PARTY_OWNER_ID, forSale: true, imp: false }),
            buildInventoryItem({ id: 'imp-only', owner: PARTY_OWNER_ID, forSale: false, imp: true }),
            buildInventoryItem({ id: 'neither', owner: PARTY_OWNER_ID, forSale: false, imp: false })
        ]);
        store.refreshState();
        fixture.detectChanges();

        // Act
        component['filterForm'].controls.forSale.setValue('yes');

        // Assert
        expect(
            component['groups']()[0]
                .items.map((item) => item.id)
                .toSorted()
        ).toEqual(['for-sale-imp', 'for-sale-only']);
        expect(component['hasActiveFilters']()).toBe(true);

        // Act
        component['filterForm'].controls.forSale.setValue('all');
        component['filterForm'].controls.imp.setValue('no');

        // Assert
        expect(
            component['groups']()[0]
                .items.map((item) => item.id)
                .toSorted()
        ).toEqual(['for-sale-only', 'neither']);
    });

    it('should show only the selected owner group when filtering by owner', () => {
        // Arrange
        fixture.detectChanges();

        // Act
        component['filterForm'].controls.owner.setValue(PLAYER.id);

        // Assert
        expect(component['groups']().map((group) => group.id)).toEqual([PLAYER.id]);
        expect(component['hasActiveFilters']()).toBe(true);

        // Act
        component['filterForm'].controls.owner.setValue(PARTY_OWNER_ID);

        // Assert
        expect(component['groups']().map((group) => group.id)).toEqual([PARTY_OWNER_ID]);

        // Act
        component['filterForm'].controls.owner.setValue('all');

        // Assert
        expect(component['groups']().map((group) => group.id)).toEqual([PARTY_OWNER_ID, PLAYER.id]);
    });

    it('should collapse and expand a group from its header', () => {
        // Arrange
        fixture.detectChanges();
        const partyHeader = fixture.nativeElement.querySelector('.cdx-inventory-group-toggle') as HTMLButtonElement;

        // Assert
        expect(partyHeader.getAttribute('aria-expanded')).toBe('true');
        expect(fixture.nativeElement.querySelectorAll('.cdx-inventory-row').length).toBe(2);

        // Act
        partyHeader.click();
        fixture.detectChanges();

        // Assert
        expect(partyHeader.getAttribute('aria-expanded')).toBe('false');
        expect(fixture.nativeElement.querySelector('#cdx-inventory-group-body-0')).toBeNull();
        expect(fixture.nativeElement.querySelectorAll('.cdx-inventory-row').length).toBe(1);

        // Act
        partyHeader.click();
        fixture.detectChanges();

        // Assert
        expect(partyHeader.getAttribute('aria-expanded')).toBe('true');
        expect(fixture.nativeElement.querySelectorAll('.cdx-inventory-row').length).toBe(2);
    });

    it('should expand a collapsed group when the owner filter selects it', () => {
        // Arrange
        fixture.detectChanges();
        component['toggleGroup'](PLAYER.id);
        expect(component['isGroupCollapsed'](PLAYER.id)).toBe(true);

        // Act
        component['filterForm'].controls.owner.setValue(PLAYER.id);

        // Assert
        expect(component['isGroupCollapsed'](PLAYER.id)).toBe(false);
    });

    it('should not add an item when the form is invalid', () => {
        // Arrange
        fixture.detectChanges();
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        component['form'].controls.name.setValue('');

        // Act
        component['addItem']();

        // Assert
        expect(dispatchSpy).not.toHaveBeenCalled();
        expect(component['form'].controls.name.touched).toBe(true);
    });

    it('should dispatch a create request and reset the form when valid', () => {
        // Arrange
        fixture.detectChanges();
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        component['form'].setValue({
            name: ' Torch ',
            description: ' Burns brightly ',
            quantity: 2,
            owner: PARTY_OWNER_ID,
            rarity: ItemRarity.Rare,
            status: ItemStatus.Attuned,
            forSale: true,
            imp: true,
            impTag: ' Cromwell '
        });

        // Act
        component['addItem']();

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(
            InventoryActions.createItem.request({
                name: 'Torch',
                description: 'Burns brightly',
                quantity: 2,
                owner: PARTY_OWNER_ID,
                rarity: ItemRarity.Rare,
                status: ItemStatus.Attuned,
                forSale: true,
                imp: true,
                impTag: 'Cromwell'
            })
        );
        expect(component['form'].controls.name.value).toBe('');
        expect(component['form'].controls.owner.value).toBe(PARTY_OWNER_ID);
        expect(component['form'].controls.rarity.value).toBe(ItemRarity.None);
        expect(component['form'].controls.status.value).toBe(ItemStatus.Mundane);
        expect(component['form'].controls.forSale.value).toBe(false);
        expect(component['form'].controls.imp.value).toBe(false);
        expect(component['form'].controls.impTag.value).toBe('');
    });

    it('should disable the party-only flags when the assignee is not the party', () => {
        // Arrange
        fixture.detectChanges();

        // Act
        component['form'].controls.owner.setValue(PLAYER.id);

        // Assert
        expect(component['form'].controls.forSale.disabled).toBe(true);
        expect(component['form'].controls.imp.disabled).toBe(true);
        expect(component['form'].controls.impTag.disabled).toBe(true);
        expect(component['form'].controls.forSale.value).toBe(false);
        expect(component['form'].controls.imp.value).toBe(false);
        expect(component['form'].controls.impTag.value).toBe('');
    });

    it('should re-enable the party-only flags when the assignee is switched back to the party', () => {
        // Arrange
        fixture.detectChanges();
        component['form'].controls.owner.setValue(PLAYER.id);

        // Act
        component['form'].controls.owner.setValue(PARTY_OWNER_ID);

        // Assert
        expect(component['form'].controls.forSale.disabled).toBe(false);
        expect(component['form'].controls.imp.disabled).toBe(false);
        expect(component['form'].controls.impTag.disabled).toBe(false);
    });

    it('should increase and clamp the decreased quantity at zero', () => {
        // Arrange
        fixture.detectChanges();
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        const item = buildInventoryItem({ id: 'item-1', quantity: 0 });

        // Act
        component['changeQuantity'](item, 1);
        component['changeQuantity'](item, -5);

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(
            InventoryActions.updateItem.request({ id: 'item-1', changes: { quantity: 1 } })
        );
        expect(dispatchSpy).toHaveBeenCalledWith(
            InventoryActions.updateItem.request({ id: 'item-1', changes: { quantity: 0 } })
        );
    });

    it('should dispatch an owner update when the owner actually changes', () => {
        // Arrange
        fixture.detectChanges();
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        const item = buildInventoryItem({ id: 'item-1', owner: PARTY_OWNER_ID });

        // Act
        component['changeOwner'](item, { value: PLAYER.id } as MatSelectChange);

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(
            InventoryActions.updateItem.request({ id: 'item-1', changes: { owner: PLAYER.id } })
        );
    });

    it('should ignore an owner change to the same owner', () => {
        // Arrange
        fixture.detectChanges();
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        const item = buildInventoryItem({ id: 'item-1', owner: PARTY_OWNER_ID });

        // Act
        component['changeOwner'](item, { value: PARTY_OWNER_ID } as MatSelectChange);

        // Assert
        expect(dispatchSpy).not.toHaveBeenCalled();
    });

    it('should dispatch a rarity update when the rarity actually changes', () => {
        // Arrange
        fixture.detectChanges();
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        const item = buildInventoryItem({ id: 'item-1', rarity: ItemRarity.None });

        // Act
        component['changeRarity'](item, { value: ItemRarity.Legendary } as MatSelectChange);

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(
            InventoryActions.updateItem.request({ id: 'item-1', changes: { rarity: ItemRarity.Legendary } })
        );
    });

    it('should ignore a rarity change to the same rarity', () => {
        // Arrange
        fixture.detectChanges();
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        const item = buildInventoryItem({ id: 'item-1', rarity: ItemRarity.None });

        // Act
        component['changeRarity'](item, { value: ItemRarity.None } as MatSelectChange);

        // Assert
        expect(dispatchSpy).not.toHaveBeenCalled();
    });

    it('should dispatch a status update when the status actually changes', () => {
        // Arrange
        fixture.detectChanges();
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        const item = buildInventoryItem({ id: 'item-1', status: ItemStatus.Mundane });

        // Act
        component['changeStatus'](item, { value: ItemStatus.Attuned } as MatSelectChange);

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(
            InventoryActions.updateItem.request({ id: 'item-1', changes: { status: ItemStatus.Attuned } })
        );
    });

    it('should ignore a status change to the same status', () => {
        // Arrange
        fixture.detectChanges();
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        const item = buildInventoryItem({ id: 'item-1', status: ItemStatus.Mundane });

        // Act
        component['changeStatus'](item, { value: ItemStatus.Mundane } as MatSelectChange);

        // Assert
        expect(dispatchSpy).not.toHaveBeenCalled();
    });

    it('should dispatch a for-sale flag update', () => {
        // Arrange
        fixture.detectChanges();
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        const item = buildInventoryItem({ id: 'item-1', forSale: false });

        // Act
        component['changeForSale'](item, { checked: true } as MatCheckboxChange);

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(
            InventoryActions.updateItem.request({ id: 'item-1', changes: { forSale: true } })
        );
    });

    it('should dispatch an IMP flag update', () => {
        // Arrange
        fixture.detectChanges();
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        const item = buildInventoryItem({ id: 'item-1', imp: false });

        // Act
        component['changeImp'](item, { checked: true } as MatCheckboxChange);

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(
            InventoryActions.updateItem.request({ id: 'item-1', changes: { imp: true } })
        );
    });

    it('should dispatch an IMP tag update', () => {
        // Arrange
        fixture.detectChanges();
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        const item = buildInventoryItem({ id: 'item-1', impTag: '' });
        const input = document.createElement('input');
        input.value = ' Cromwell ';

        // Act
        component['changeImpTag'](item, { target: input } as unknown as Event);

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(
            InventoryActions.updateItem.request({ id: 'item-1', changes: { impTag: 'Cromwell' } })
        );
    });

    it('should ignore an IMP tag change that matches the current value', () => {
        // Arrange
        fixture.detectChanges();
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        const item = buildInventoryItem({ id: 'item-1', impTag: 'Cromwell' });
        const input = document.createElement('input');
        input.value = 'Cromwell';

        // Act
        component['changeImpTag'](item, { target: input } as unknown as Event);

        // Assert
        expect(dispatchSpy).not.toHaveBeenCalled();
    });

    it('should delete an item once the deletion is confirmed', () => {
        // Arrange
        fixture.detectChanges();
        modalService.confirm.mockReturnValue(of(true));
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        const item = buildInventoryItem({ id: 'item-1' });

        // Act
        component['deleteItem'](item);

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(InventoryActions.deleteItem.request({ id: 'item-1' }));
    });

    it('should not delete an item when the confirmation is dismissed', () => {
        // Arrange
        fixture.detectChanges();
        modalService.confirm.mockReturnValue(of(false));
        const dispatchSpy = jest.spyOn(store, 'dispatch');

        // Act
        component['deleteItem'](buildInventoryItem());

        // Assert
        expect(dispatchSpy).not.toHaveBeenCalled();
    });

    it('should hide the add-item form when the viewer cannot edit campaign content', () => {
        // Arrange
        store.overrideSelector(selectCanEditCampaignContent, false);
        store.refreshState();

        // Act
        fixture.detectChanges();

        // Assert
        expect(fixture.nativeElement.querySelector('.cdx-inventory-form')).toBeNull();
    });

    it('should hide the delete button when the viewer cannot edit campaign content', () => {
        // Arrange
        store.overrideSelector(selectCanEditCampaignContent, false);
        store.refreshState();

        // Act
        fixture.detectChanges();

        // Assert
        expect(fixture.nativeElement.querySelector('[aria-label="Delete item"]')).toBeNull();
    });

    it('should disable quantity, gold and flag controls when the viewer cannot edit campaign content', () => {
        // Arrange
        store.overrideSelector(selectCanEditCampaignContent, false);
        store.refreshState();

        // Act
        fixture.detectChanges();

        // Assert
        const decreaseButton = fixture.nativeElement.querySelector(
            '[aria-label="Decrease quantity"]'
        ) as HTMLButtonElement;
        const increaseButton = fixture.nativeElement.querySelector(
            '[aria-label="Increase quantity"]'
        ) as HTMLButtonElement;
        const goldInput = fixture.nativeElement.querySelector('.cdx-inventory-gold-input') as HTMLInputElement;
        expect(decreaseButton.disabled).toBe(true);
        expect(increaseButton.disabled).toBe(true);
        expect(goldInput.disabled).toBe(true);
    });

    it('debug selector', () => {
        store.overrideSelector(selectCanEditCampaignContent, true);
        store.refreshState();
        fixture.detectChanges();
        console.log('signal value', component['canEditCampaignContent']());
        expect(component['canEditCampaignContent']()).toBe(true);
    });

    it('should show the add-item form and delete button when the viewer can edit campaign content', () => {
        // Act
        fixture.detectChanges();

        // Assert
        expect(fixture.nativeElement.querySelector('.cdx-inventory-form')).not.toBeNull();
        expect(fixture.nativeElement.querySelector('[aria-label="Delete item"]')).not.toBeNull();
    });

    it('should open the right overlay with full party item details', () => {
        // Arrange
        const description = 'A long coil of hempen rope, knotted every foot, smelling faintly of tar and the sea.';
        store.overrideSelector(selectInventoryItems, [
            buildInventoryItem({
                id: 'party-item',
                description,
                quantity: 3,
                owner: PARTY_OWNER_ID,
                rarity: ItemRarity.VeryRare,
                status: ItemStatus.Attuned,
                forSale: true,
                imp: true,
                impTag: 'Cromwell',
                updatedAt: '2026-08-25T10:30:00.000Z'
            })
        ]);
        store.refreshState();
        fixture.detectChanges();
        const inspect = fixture.nativeElement.querySelector(
            '[aria-label="Inspect Potion of healing"]'
        ) as HTMLButtonElement;

        // Act
        inspect.click();
        fixture.detectChanges();
        const panel = fixture.nativeElement.querySelector('.cdx-right-overlay-panel') as HTMLElement;

        // Assert
        expect(panel).not.toBeNull();
        expect(normalizedText(panel.querySelector('.cdx-right-overlay-title'))).toBe('Potion of healing');
        expect(normalizedText(panel.querySelector('.cdx-right-overlay-subtitle'))).toBe('Party inventory');
        expect(detailValue(panel, 'Quantity')).toBe('3');
        expect(detailValue(panel, 'Rarity')).toBe('Very rare');
        expect(detailValue(panel, 'Status')).toBe('Attuned');
        expect(detailValue(panel, 'For sale')).toBe('Yes');
        expect(detailValue(panel, 'IMP')).toBe('Yes');
        expect(detailValue(panel, 'IMP tag')).toBe('Cromwell');
        expect(detailValue(panel, 'Updated')).toBe('25/08/2026 12:30');
        expect(normalizedText(panel)).toContain(description);
    });

    it('should show the player owner label and omit party flags for a player item', () => {
        // Arrange
        store.overrideSelector(selectInventoryItems, [
            buildInventoryItem({
                id: 'player-item',
                name: 'Rope',
                description: '',
                owner: PLAYER.id,
                forSale: true,
                imp: true,
                impTag: 'Cromwell'
            })
        ]);
        store.refreshState();
        fixture.detectChanges();
        const inspect = fixture.nativeElement.querySelector('[aria-label="Inspect Rope"]') as HTMLButtonElement;

        // Act
        inspect.click();
        fixture.detectChanges();
        const panel = fixture.nativeElement.querySelector('.cdx-right-overlay-panel') as HTMLElement;
        const text = normalizedText(panel);

        // Assert
        expect(normalizedText(panel.querySelector('.cdx-right-overlay-subtitle'))).toBe(PLAYER.title);
        expect(detailValue(panel, 'Owner')).toBe(PLAYER.title);
        expect(text).toContain('No description.');
        expect(text).not.toContain('For sale');
        expect(text).not.toContain('IMP');
        expect(text).not.toContain('IMP tag');
    });

    it('should fall back to the owner id when no player matches', () => {
        // Arrange
        fixture.detectChanges();

        // Act / Assert
        expect(component['ownerLabel']('missing-player')).toBe('missing-player');
    });

    it('should close the inventory inspector from its close button', () => {
        // Arrange
        fixture.detectChanges();
        component['inspectItem'](component['items']()[0]);
        fixture.detectChanges();
        const close = fixture.nativeElement.querySelector('.cdx-right-overlay-close') as HTMLButtonElement;

        // Act
        close.click();
        fixture.detectChanges();

        // Assert
        expect(fixture.nativeElement.querySelector('.cdx-right-overlay-panel')).toBeNull();
    });

    it('should let a permitted user edit an item from the right overlay', () => {
        // Arrange
        fixture.detectChanges();
        const inspect = fixture.nativeElement.querySelector(
            '[aria-label="Inspect Potion of healing"]'
        ) as HTMLButtonElement;
        inspect.click();
        fixture.detectChanges();
        const edit = fixture.nativeElement.querySelector('.cdx-inventory-inspect-edit') as HTMLButtonElement;
        expect(edit).not.toBeNull();

        // Act
        edit.click();
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('.cdx-inventory-inspect-form')).not.toBeNull();
        component['editForm'].patchValue({
            name: ' Greater Potion ',
            description: ' Restores 4d4+4 hit points. ',
            quantity: 5,
            rarity: ItemRarity.Rare,
            status: ItemStatus.Attuned,
            forSale: true,
            imp: true,
            impTag: ' Cromwell '
        });
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        const save = fixture.nativeElement.querySelector('.cdx-inventory-inspect-save') as HTMLButtonElement;
        save.click();
        fixture.detectChanges();

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(
            InventoryActions.updateItem.request({
                id: 'party-item',
                changes: {
                    name: 'Greater Potion',
                    description: 'Restores 4d4+4 hit points.',
                    quantity: 5,
                    owner: PARTY_OWNER_ID,
                    rarity: ItemRarity.Rare,
                    status: ItemStatus.Attuned,
                    forSale: true,
                    imp: true,
                    impTag: 'Cromwell'
                }
            })
        );
        expect(fixture.nativeElement.querySelector('.cdx-inventory-inspect-form')).toBeNull();
        expect(fixture.nativeElement.querySelector('.cdx-inventory-inspect-details')).not.toBeNull();
    });

    it('should clear party flags when the edit form reassigns an item to a player', () => {
        // Arrange
        fixture.detectChanges();
        component['inspectItem'](component['items']()[0]);
        component['beginEdit']();
        fixture.detectChanges();
        component['editForm'].controls.forSale.setValue(true);
        component['editForm'].controls.imp.setValue(true);
        component['editForm'].controls.impTag.setValue('Cromwell');

        // Act
        component['editForm'].controls.owner.setValue(PLAYER.id);
        fixture.detectChanges();

        // Assert
        expect(component['editForm'].controls.forSale.disabled).toBe(true);
        expect(component['editForm'].controls.imp.disabled).toBe(true);
        expect(component['editForm'].controls.impTag.disabled).toBe(true);
        expect(component['editForm'].controls.forSale.value).toBe(false);
        expect(component['editForm'].controls.imp.value).toBe(false);
        expect(component['editForm'].controls.impTag.value).toBe('');

        // Act
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        component['saveEdit']();

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(
            InventoryActions.updateItem.request({
                id: 'party-item',
                changes: expect.objectContaining({
                    owner: PLAYER.id,
                    forSale: false,
                    imp: false,
                    impTag: ''
                })
            })
        );
    });

    it('should not save an overlay edit when the item name is blank', () => {
        // Arrange
        fixture.detectChanges();
        component['inspectItem'](component['items']()[0]);
        component['beginEdit']();
        fixture.detectChanges();
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        component['editForm'].controls.name.setValue('   ');

        // Act
        component['saveEdit']();
        fixture.detectChanges();

        // Assert
        expect(dispatchSpy).not.toHaveBeenCalled();
        expect(component['editingItem']()).toBe(true);
        expect(fixture.nativeElement.querySelector('.cdx-inventory-inspect-form')).not.toBeNull();
    });

    it('should restore the read-only details when an overlay edit is cancelled', () => {
        // Arrange
        fixture.detectChanges();
        component['inspectItem'](component['items']()[0]);
        component['beginEdit']();
        fixture.detectChanges();
        const cancel = Array.from(
            fixture.nativeElement.querySelectorAll(
                '.cdx-inventory-inspect-actions button'
            ) as NodeListOf<HTMLButtonElement>
        ).find((button) => (button.textContent ?? '').includes('Cancel')) as HTMLButtonElement;

        // Act
        cancel.click();
        fixture.detectChanges();

        // Assert
        expect(fixture.nativeElement.querySelector('.cdx-inventory-inspect-form')).toBeNull();
        expect(fixture.nativeElement.querySelector('.cdx-inventory-inspect-details')).not.toBeNull();
        expect(fixture.nativeElement.querySelector('.cdx-inventory-inspect-edit')).not.toBeNull();
    });

    it('should update or close the inventory inspector when the selected item changes or leaves', () => {
        // Arrange
        fixture.detectChanges();
        const inspect = fixture.nativeElement.querySelector(
            '[aria-label="Inspect Potion of healing"]'
        ) as HTMLButtonElement;
        inspect.click();
        fixture.detectChanges();

        // Act
        store.overrideSelector(selectInventoryItems, [
            buildInventoryItem({ id: 'party-item', name: 'Greater Potion', quantity: 5 })
        ]);
        store.refreshState();
        fixture.detectChanges();
        const panel = fixture.nativeElement.querySelector('.cdx-right-overlay-panel') as HTMLElement;

        // Assert
        expect(normalizedText(panel.querySelector('.cdx-right-overlay-title'))).toBe('Greater Potion');
        expect(detailValue(panel, 'Quantity')).toBe('5');

        // Act
        store.overrideSelector(selectInventoryItems, []);
        store.refreshState();
        fixture.detectChanges();

        // Assert
        expect(fixture.nativeElement.querySelector('.cdx-right-overlay-panel')).toBeNull();
    });

    it('should close and clear the inspector when the selected item is filtered away', () => {
        // Arrange
        fixture.detectChanges();
        const inspect = fixture.nativeElement.querySelector(
            '[aria-label="Inspect Potion of healing"]'
        ) as HTMLButtonElement;
        inspect.click();
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('.cdx-right-overlay-panel')).not.toBeNull();

        // Act
        component['filterForm'].controls.owner.setValue(PLAYER.id);
        fixture.detectChanges();

        // Assert
        expect(fixture.nativeElement.querySelector('.cdx-right-overlay-panel')).toBeNull();

        // Act
        component['clearFilters']();
        fixture.detectChanges();

        // Assert
        expect(fixture.nativeElement.querySelector('.cdx-right-overlay-panel')).toBeNull();
    });

    it('should allow inspection in read-only view', () => {
        // Arrange
        store.overrideSelector(selectCanEditCampaignContent, false);
        store.refreshState();
        fixture.detectChanges();

        // Act
        const inspect = fixture.nativeElement.querySelector(
            '[aria-label="Inspect Potion of healing"]'
        ) as HTMLButtonElement;
        inspect.click();
        fixture.detectChanges();

        // Assert
        expect(fixture.nativeElement.querySelector('.cdx-right-overlay-panel')).not.toBeNull();
        expect(fixture.nativeElement.querySelector('[aria-label="Delete item"]')).toBeNull();
        expect(fixture.nativeElement.querySelector('.cdx-inventory-inspect-edit')).toBeNull();
        expect(fixture.nativeElement.querySelector('.cdx-inventory-inspect-form')).toBeNull();
    });
});
