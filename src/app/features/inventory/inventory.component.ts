import {
    ChangeDetectionStrategy,
    Component,
    computed,
    DestroyRef,
    effect,
    inject,
    OnInit,
    signal
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule, MatCheckboxChange } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectChange, MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Store } from '@ngrx/store';
import { filter } from 'rxjs';

import { IInventoryItem, ItemRarity, ItemStatus, PARTY_OWNER_ID } from '@core/models';
import { formatEuropeanDateTime } from '@core/utils/date-format.util';
import { ModalService } from '@shared/modal/modal.service';
import { RightOverlayComponent } from '@shared/right-overlay/right-overlay.component';
import { selectPartyEntries, selectCanEditCampaignContent } from '@store/codex/codex.selectors';
import * as InventoryActions from '@store/inventory/inventory.actions';
import { selectInventoryItems, selectInventoryLoading } from '@store/inventory/inventory.selectors';
import * as PursesActions from '@store/purses/purses.actions';
import { selectGoldByOwner } from '@store/purses/purses.selectors';

const RARITY_FILTER_ALL = 'all';
const STATUS_FILTER_ALL = 'all';
const FLAG_FILTER_ALL = 'all';
const OWNER_FILTER_ALL = 'all';
const FLAG_FILTER_YES = 'yes';
const FLAG_FILTER_NO = 'no';
const EMPTY_GOLD_BY_OWNER: Record<string, number> = {};

const RARITY_LABELS: Readonly<Record<ItemRarity, string>> = {
    [ItemRarity.None]: 'None',
    [ItemRarity.Common]: 'Common',
    [ItemRarity.Uncommon]: 'Uncommon',
    [ItemRarity.Rare]: 'Rare',
    [ItemRarity.VeryRare]: 'Very rare',
    [ItemRarity.Legendary]: 'Legendary',
    [ItemRarity.Artifact]: 'Artifact'
};

const STATUS_LABELS: Readonly<Record<ItemStatus, string>> = {
    [ItemStatus.Mundane]: 'Mundane',
    [ItemStatus.NonAttuned]: 'Non-attuned',
    [ItemStatus.Attuned]: 'Attuned',
    [ItemStatus.Magic]: 'Magic'
};

type FlagFilter = typeof FLAG_FILTER_ALL | typeof FLAG_FILTER_YES | typeof FLAG_FILTER_NO;

interface IInventoryGroup {
    id: string;
    label: string;
    items: IInventoryItem[];
    totalCount: number;
}

@Component({
    selector: 'cdx-inventory',
    standalone: true,
    imports: [
        ReactiveFormsModule,
        MatButtonModule,
        MatCheckboxModule,
        MatFormFieldModule,
        MatIconModule,
        MatInputModule,
        MatSelectModule,
        MatTooltipModule,
        RightOverlayComponent
    ],
    templateUrl: './inventory.component.html',
    styleUrl: './inventory.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class InventoryComponent implements OnInit {
    private readonly store = inject(Store);
    private readonly modalService = inject(ModalService);
    private readonly destroyRef = inject(DestroyRef);

    protected readonly partyOwner = PARTY_OWNER_ID;
    protected readonly rarities = ItemRarity;
    protected readonly statuses = ItemStatus;
    protected readonly rarityFilterAll = RARITY_FILTER_ALL;
    protected readonly statusFilterAll = STATUS_FILTER_ALL;
    protected readonly flagFilterAll = FLAG_FILTER_ALL;
    protected readonly flagFilterYes = FLAG_FILTER_YES;
    protected readonly flagFilterNo = FLAG_FILTER_NO;
    protected readonly ownerFilterAll = OWNER_FILTER_ALL;
    protected readonly items = toSignal(this.store.select(selectInventoryItems), { initialValue: [] });
    protected readonly loading = toSignal(this.store.select(selectInventoryLoading), { initialValue: false });
    protected readonly players = toSignal(this.store.select(selectPartyEntries), { initialValue: [] });
    protected readonly goldByOwner = toSignal(this.store.select(selectGoldByOwner), {
        initialValue: EMPTY_GOLD_BY_OWNER
    });
    protected readonly canEditCampaignContent = toSignal(this.store.select(selectCanEditCampaignContent), {
        initialValue: false
    });

    protected readonly editingItem = signal(false);

    private readonly selectedItemId = signal<string | null>(null);
    protected readonly selectedItem = computed<IInventoryItem | null>(() => {
        const id = this.selectedItemId();
        if (id === null) {
            return null;
        }

        const ownerFilter = this.filters().owner ?? OWNER_FILTER_ALL;
        const item = this.filteredItems().find((candidate) => candidate.id === id);
        if (item === undefined || (ownerFilter !== OWNER_FILTER_ALL && item.owner !== ownerFilter)) {
            return null;
        }

        return item;
    });

    protected readonly form = new FormGroup({
        name: new FormControl<string>('', {
            nonNullable: true,
            validators: [Validators.required, Validators.minLength(1)]
        }),
        description: new FormControl<string>('', { nonNullable: true }),
        quantity: new FormControl<number>(1, {
            nonNullable: true,
            validators: [Validators.required, Validators.min(0)]
        }),
        owner: new FormControl<string>(PARTY_OWNER_ID, { nonNullable: true }),
        rarity: new FormControl<ItemRarity>(ItemRarity.None, { nonNullable: true }),
        status: new FormControl<ItemStatus>(ItemStatus.Mundane, { nonNullable: true }),
        forSale: new FormControl<boolean>(false, { nonNullable: true }),
        imp: new FormControl<boolean>(false, { nonNullable: true }),
        impTag: new FormControl<string>('', { nonNullable: true })
    });

    protected readonly editForm = new FormGroup({
        name: new FormControl<string>('', {
            nonNullable: true,
            validators: [Validators.required, Validators.minLength(1)]
        }),
        description: new FormControl<string>('', { nonNullable: true }),
        quantity: new FormControl<number>(1, {
            nonNullable: true,
            validators: [Validators.required, Validators.min(0)]
        }),
        owner: new FormControl<string>(PARTY_OWNER_ID, { nonNullable: true }),
        rarity: new FormControl<ItemRarity>(ItemRarity.None, { nonNullable: true }),
        status: new FormControl<ItemStatus>(ItemStatus.Mundane, { nonNullable: true }),
        forSale: new FormControl<boolean>(false, { nonNullable: true }),
        imp: new FormControl<boolean>(false, { nonNullable: true }),
        impTag: new FormControl<string>('', { nonNullable: true })
    });

    protected readonly filterForm = new FormGroup({
        query: new FormControl<string>('', { nonNullable: true }),
        owner: new FormControl<string>(OWNER_FILTER_ALL, { nonNullable: true }),
        rarity: new FormControl<ItemRarity | typeof RARITY_FILTER_ALL>(RARITY_FILTER_ALL, { nonNullable: true }),
        status: new FormControl<ItemStatus | typeof STATUS_FILTER_ALL>(STATUS_FILTER_ALL, { nonNullable: true }),
        forSale: new FormControl<FlagFilter>(FLAG_FILTER_ALL, { nonNullable: true }),
        imp: new FormControl<FlagFilter>(FLAG_FILTER_ALL, { nonNullable: true })
    });

    private readonly collapsedGroups = signal<ReadonlySet<string>>(new Set<string>());

    constructor() {
        effect(() => {
            if (this.selectedItemId() !== null && this.selectedItem() === null) {
                this.selectedItemId.set(null);
                this.editingItem.set(false);
            }
        });
    }

    private readonly filters = toSignal(this.filterForm.valueChanges, {
        initialValue: this.filterForm.getRawValue()
    });

    protected readonly hasActiveFilters = computed<boolean>(() => {
        const filters = this.filters();
        return (
            (filters.query ?? '').trim() !== '' ||
            filters.owner !== OWNER_FILTER_ALL ||
            filters.rarity !== RARITY_FILTER_ALL ||
            filters.status !== STATUS_FILTER_ALL ||
            filters.forSale !== FLAG_FILTER_ALL ||
            filters.imp !== FLAG_FILTER_ALL
        );
    });

    private readonly filteredItems = computed<IInventoryItem[]>(() => {
        const filters = this.filters();
        const query = (filters.query ?? '').trim().toLowerCase();

        return this.items().filter((item) => {
            if (filters.rarity !== RARITY_FILTER_ALL && item.rarity !== filters.rarity) {
                return false;
            }
            if (filters.status !== STATUS_FILTER_ALL && item.status !== filters.status) {
                return false;
            }
            if (!this.matchesFlagFilter(item.forSale, filters.forSale ?? FLAG_FILTER_ALL)) {
                return false;
            }
            if (!this.matchesFlagFilter(item.imp, filters.imp ?? FLAG_FILTER_ALL)) {
                return false;
            }
            return (
                query === '' ||
                item.name.toLowerCase().includes(query) ||
                item.description.toLowerCase().includes(query)
            );
        });
    });

    protected readonly groups = computed<IInventoryGroup[]>(() => {
        const items = this.items();
        const filteredItems = this.filteredItems();
        const ownerFilter = this.filters().owner ?? OWNER_FILTER_ALL;

        const buildGroup = (id: string, label: string): IInventoryGroup => ({
            id,
            label,
            items: filteredItems.filter((item) => item.owner === id),
            totalCount: items.filter((item) => item.owner === id).length
        });

        const groups = [
            buildGroup(PARTY_OWNER_ID, 'Party inventory'),
            ...this.players().map((player) => buildGroup(player.id, player.title))
        ];

        return ownerFilter === OWNER_FILTER_ALL ? groups : groups.filter((group) => group.id === ownerFilter);
    });

    ngOnInit(): void {
        this.store.dispatch(InventoryActions.loadItems.request({}));
        this.store.dispatch(PursesActions.loadPurses.request({}));

        this.form.controls.owner.valueChanges
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe((owner) => this.syncPartyOnlyFlags(this.form, owner));
        this.editForm.controls.owner.valueChanges
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe((owner) => this.syncPartyOnlyFlags(this.editForm, owner));

        this.filterForm.controls.owner.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((owner) => {
            if (owner !== OWNER_FILTER_ALL) {
                this.expandGroup(owner);
            }
        });
    }

    private syncPartyOnlyFlags(form: typeof this.form, owner: string): void {
        const { forSale, imp, impTag } = form.controls;

        if (owner === PARTY_OWNER_ID) {
            forSale.enable({ emitEvent: false });
            imp.enable({ emitEvent: false });
            impTag.enable({ emitEvent: false });
            return;
        }

        forSale.setValue(false, { emitEvent: false });
        imp.setValue(false, { emitEvent: false });
        impTag.setValue('', { emitEvent: false });
        forSale.disable({ emitEvent: false });
        imp.disable({ emitEvent: false });
        impTag.disable({ emitEvent: false });
    }

    protected clearFilters(): void {
        this.filterForm.reset({
            query: '',
            owner: OWNER_FILTER_ALL,
            rarity: RARITY_FILTER_ALL,
            status: STATUS_FILTER_ALL,
            forSale: FLAG_FILTER_ALL,
            imp: FLAG_FILTER_ALL
        });
    }

    protected isGroupCollapsed(groupId: string): boolean {
        return this.collapsedGroups().has(groupId);
    }

    protected toggleGroup(groupId: string): void {
        this.collapsedGroups.update((collapsed) => {
            const next = new Set(collapsed);
            if (next.has(groupId)) {
                next.delete(groupId);
            } else {
                next.add(groupId);
            }
            return next;
        });
    }

    private expandGroup(groupId: string): void {
        this.collapsedGroups.update((collapsed) => {
            if (!collapsed.has(groupId)) {
                return collapsed;
            }

            const next = new Set(collapsed);
            next.delete(groupId);
            return next;
        });
    }

    private matchesFlagFilter(value: boolean, filterValue: FlagFilter): boolean {
        if (filterValue === FLAG_FILTER_YES) {
            return value;
        }
        if (filterValue === FLAG_FILTER_NO) {
            return !value;
        }
        return true;
    }

    protected inspectItem(item: IInventoryItem): void {
        this.selectedItemId.set(item.id);
        this.editingItem.set(false);
    }

    protected closeInspector(): void {
        this.selectedItemId.set(null);
        this.editingItem.set(false);
    }

    protected beginEdit(): void {
        const item = this.selectedItem();
        if (!this.canEditCampaignContent() || item === null) {
            return;
        }

        const partyItem = item.owner === PARTY_OWNER_ID;
        this.editForm.reset({
            name: item.name,
            description: item.description,
            quantity: item.quantity,
            owner: item.owner,
            rarity: item.rarity,
            status: item.status,
            forSale: partyItem ? item.forSale : false,
            imp: partyItem ? item.imp : false,
            impTag: partyItem ? item.impTag : ''
        });
        this.syncPartyOnlyFlags(this.editForm, item.owner);
        this.editingItem.set(true);
    }

    protected cancelEdit(): void {
        this.editingItem.set(false);
    }

    protected saveEdit(): void {
        const item = this.selectedItem();
        if (item === null) {
            this.cancelEdit();
            return;
        }

        const { name, description, quantity, owner, rarity, status, forSale, imp, impTag } =
            this.editForm.getRawValue();
        if (this.editForm.invalid || name.trim() === '') {
            this.editForm.markAllAsTouched();
            return;
        }

        const partyItem = owner === PARTY_OWNER_ID;
        this.store.dispatch(
            InventoryActions.updateItem.request({
                id: item.id,
                changes: {
                    name: name.trim(),
                    description: description.trim(),
                    quantity,
                    owner,
                    rarity,
                    status,
                    forSale: partyItem ? forSale : false,
                    imp: partyItem ? imp : false,
                    impTag: partyItem ? impTag.trim() : ''
                }
            })
        );
        this.editingItem.set(false);
    }

    protected ownerLabel(ownerId: string): string {
        if (ownerId === PARTY_OWNER_ID) {
            return 'Party inventory';
        }

        return this.players().find((player) => player.id === ownerId)?.title ?? ownerId;
    }

    protected rarityLabel(rarity: ItemRarity): string {
        return RARITY_LABELS[rarity];
    }

    protected statusLabel(status: ItemStatus): string {
        return STATUS_LABELS[status];
    }

    protected updatedLabel(updatedAt: string): string {
        return formatEuropeanDateTime(updatedAt);
    }

    protected goldFor(ownerId: string): number {
        return this.goldByOwner()[ownerId] ?? 0;
    }

    protected changeGold(ownerId: string, event: Event): void {
        const value = Number((event.target as HTMLInputElement).value);
        const gold = Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
        this.store.dispatch(PursesActions.updateGold.request({ owner: ownerId, gold }));
    }

    protected addItem(): void {
        if (this.form.invalid) {
            this.form.markAllAsTouched();
            return;
        }

        const { name, description, quantity, owner, rarity, status, forSale, imp, impTag } = this.form.getRawValue();
        this.store.dispatch(
            InventoryActions.createItem.request({
                name: name.trim(),
                description: description.trim(),
                quantity,
                owner,
                rarity,
                status,
                forSale,
                imp,
                impTag: impTag.trim()
            })
        );
        this.form.reset({
            name: '',
            description: '',
            quantity: 1,
            owner: PARTY_OWNER_ID,
            rarity: ItemRarity.None,
            status: ItemStatus.Mundane,
            forSale: false,
            imp: false,
            impTag: ''
        });
    }

    protected changeQuantity(item: IInventoryItem, delta: number): void {
        const quantity = Math.max(0, item.quantity + delta);
        this.store.dispatch(InventoryActions.updateItem.request({ id: item.id, changes: { quantity } }));
    }

    protected changeOwner(item: IInventoryItem, event: MatSelectChange): void {
        const owner = event.value as string;
        if (owner === item.owner) {
            return;
        }

        this.store.dispatch(InventoryActions.updateItem.request({ id: item.id, changes: { owner } }));
    }

    protected changeRarity(item: IInventoryItem, event: MatSelectChange): void {
        const rarity = event.value as ItemRarity;
        if (rarity === item.rarity) {
            return;
        }

        this.store.dispatch(InventoryActions.updateItem.request({ id: item.id, changes: { rarity } }));
    }

    protected changeStatus(item: IInventoryItem, event: MatSelectChange): void {
        const status = event.value as ItemStatus;
        if (status === item.status) {
            return;
        }

        this.store.dispatch(InventoryActions.updateItem.request({ id: item.id, changes: { status } }));
    }

    protected changeForSale(item: IInventoryItem, event: MatCheckboxChange): void {
        this.store.dispatch(InventoryActions.updateItem.request({ id: item.id, changes: { forSale: event.checked } }));
    }

    protected changeImp(item: IInventoryItem, event: MatCheckboxChange): void {
        this.store.dispatch(InventoryActions.updateItem.request({ id: item.id, changes: { imp: event.checked } }));
    }

    protected changeImpTag(item: IInventoryItem, event: Event): void {
        const impTag = (event.target as HTMLInputElement).value.trim();
        if (impTag === item.impTag) {
            return;
        }

        this.store.dispatch(InventoryActions.updateItem.request({ id: item.id, changes: { impTag } }));
    }

    protected deleteItem(item: IInventoryItem): void {
        this.modalService
            .confirm({
                title: `Delete ${item.name}?`,
                message: 'This cannot be undone.',
                confirmLabel: 'Delete',
                danger: true
            })
            .pipe(
                filter((confirmed) => confirmed),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe(() => {
                this.store.dispatch(InventoryActions.deleteItem.request({ id: item.id }));
            });
    }
}
