import {
    ChangeDetectionStrategy,
    Component,
    computed,
    DestroyRef,
    inject,
    OnInit,
    signal,
    viewChild
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, FormGroupDirective, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { Store } from '@ngrx/store';
import { filter } from 'rxjs';

import {
    COMBAT_CONDITIONS,
    CombatantKind,
    DEFAULT_COMBATANT_COLORS,
    ICodexEntrySummary,
    ICombatant,
    ICombatantChanges,
    ICombatCondition,
    ILegendaryPool,
    LEGENDARY_POOL_FIELDS,
    LegendaryPoolField,
    MAX_LEGENDARY_POOL
} from '@core/models';
import { CampaignContextService } from '@core/services/campaign-context.service';
import {
    canRevertTurn,
    colorOf,
    createCombatantId,
    EMPTY_ENCOUNTER,
    hasLivingCombatant,
    LEGENDARY_POOL_DEFINITIONS,
    rollD20
} from '@core/utils/combat.util';
import { parseEntryId } from '@core/utils/entry-id.util';
import { ModalService } from '@shared/modal/modal.service';
import { RightOverlayComponent } from '@shared/right-overlay/right-overlay.component';
import { selectPartyEntries, selectCanEditCampaignContent } from '@store/codex/codex.selectors';
import * as CombatActions from '@store/combat/combat.actions';
import {
    selectActiveTurnId,
    selectCombatError,
    selectCombatInProgress,
    selectCombatLive,
    selectCombatLoading,
    selectCombatRound,
    selectEncounter,
    selectTurnOrder
} from '@store/combat/combat.selectors';

const MAX_ENEMY_COUNT = 20;
const MAX_NAME_LENGTH = 100;
const EMPTY_ENEMY_FORM = { name: '', count: 1, initiative: null };

@Component({
    selector: 'cdx-combat',
    standalone: true,
    imports: [
        ReactiveFormsModule,
        MatButtonModule,
        MatChipsModule,
        MatFormFieldModule,
        MatIconModule,
        MatInputModule,
        MatMenuModule,
        MatTooltipModule,
        RouterLink,
        RightOverlayComponent
    ],
    templateUrl: './combat.component.html',
    styleUrl: './combat.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class CombatComponent implements OnInit {
    private readonly store = inject(Store);
    private readonly modalService = inject(ModalService);
    private readonly campaignContext = inject(CampaignContextService);
    private readonly destroyRef = inject(DestroyRef);

    protected readonly combatantKind = CombatantKind;
    protected readonly legendaryPools = LEGENDARY_POOL_DEFINITIONS;
    protected readonly maxEnemyCount = MAX_ENEMY_COUNT;
    protected readonly maxLegendaryPool = MAX_LEGENDARY_POOL;
    protected readonly maxNameLength = MAX_NAME_LENGTH;
    protected readonly turnOrder = toSignal(this.store.select(selectTurnOrder), { initialValue: [] });
    protected readonly encounter = toSignal(this.store.select(selectEncounter), { initialValue: EMPTY_ENCOUNTER });
    protected readonly round = toSignal(this.store.select(selectCombatRound), { initialValue: 0 });
    protected readonly activeTurnId = toSignal(this.store.select(selectActiveTurnId), { initialValue: null });
    protected readonly inProgress = toSignal(this.store.select(selectCombatInProgress), { initialValue: false });
    protected readonly loading = toSignal(this.store.select(selectCombatLoading), { initialValue: false });
    protected readonly error = toSignal(this.store.select(selectCombatError), { initialValue: null });
    protected readonly live = toSignal(this.store.select(selectCombatLive), { initialValue: false });
    protected readonly players = toSignal(this.store.select(selectPartyEntries), { initialValue: [] });
    protected readonly canEditCampaignContent = toSignal(this.store.select(selectCanEditCampaignContent), {
        initialValue: false
    });
    protected readonly campaignSlug = this.campaignContext.slug;

    private readonly selectedCombatantId = signal<string | null>(null);
    protected readonly selectedCombatant = computed<ICombatant | null>(() => {
        const id = this.selectedCombatantId();
        return id === null ? null : (this.turnOrder().find((combatant) => combatant.id === id) ?? null);
    });
    protected readonly selectedEntry = computed(() => {
        const entryId = this.selectedCombatant()?.entryId;
        return entryId === null || entryId === undefined ? null : parseEntryId(entryId);
    });

    protected readonly enemyForm = new FormGroup({
        name: new FormControl<string>('', { nonNullable: true, validators: [Validators.required] }),
        count: new FormControl<number>(1, {
            nonNullable: true,
            validators: [Validators.required, Validators.min(1), Validators.max(MAX_ENEMY_COUNT)]
        }),
        initiative: new FormControl<number | null>(null)
    });

    // Players from the codex who are not in the turn order yet.
    protected readonly availablePlayers = computed<ICodexEntrySummary[]>(() => {
        const present = new Set(this.turnOrder().map((combatant) => combatant.entryId));
        return this.players().filter((player) => !present.has(player.id));
    });

    // Next turn and Start need someone alive to take a turn.
    protected readonly hasLiving = computed<boolean>(() => hasLivingCombatant(this.turnOrder()));

    // Stepping back stops at the first turn of round 1.
    protected readonly canRevert = computed<boolean>(() => canRevertTurn(this.encounter()));

    private readonly enemyFormDirective = viewChild(FormGroupDirective);

    // The live socket pushes every saved change, so the tracker stays in sync across devices while open.
    ngOnInit(): void {
        this.store.dispatch(CombatActions.loadEncounter.request({}));
        this.store.dispatch(CombatActions.liveSyncStarted());
        this.destroyRef.onDestroy(() => this.store.dispatch(CombatActions.liveSyncStopped()));
    }

    protected refresh(): void {
        this.store.dispatch(CombatActions.loadEncounter.request({}));
    }

    protected isActive(combatant: ICombatant): boolean {
        return combatant.id === this.activeTurnId();
    }

    protected colorOf(combatant: ICombatant): string {
        return colorOf(combatant);
    }

    protected inspectCombatant(combatant: ICombatant): void {
        this.selectedCombatantId.set(combatant.id);
    }

    protected closeInspector(): void {
        this.selectedCombatantId.set(null);
    }

    protected hitPointsLabel(combatant: ICombatant): string {
        if (combatant.hp === null && combatant.maxHp === null) {
            return 'Not tracked';
        }

        return `${combatant.hp ?? '?'} / ${combatant.maxHp ?? '?'}`;
    }

    protected armorClassLabel(combatant: ICombatant): string {
        return combatant.ac === null ? 'Not tracked' : `${combatant.ac}`;
    }

    protected addPlayers(players: ICodexEntrySummary[]): void {
        if (players.length === 0) {
            return;
        }

        this.store.dispatch(
            CombatActions.combatantsAdded({
                combatants: players.map((player) => ({
                    id: createCombatantId(),
                    name: player.title,
                    kind: CombatantKind.Player,
                    entryId: player.id,
                    initiative: 0,
                    initiativeNudge: 0,
                    color: null,
                    hp: null,
                    maxHp: null,
                    ac: null,
                    legendaryActions: { max: 0, remaining: 0 },
                    legendaryResistances: { max: 0, remaining: 0 },
                    conditions: [],
                    dead: false
                }))
            })
        );
    }

    /*
     * Adds `count` copies of the enemy. Several copies are numbered after any already in the fight
     * ("Goblin 3", "Goblin 4"), and a blank initiative rolls a separate d20 for each copy.
     */
    protected addEnemies(): void {
        const name = this.enemyForm.controls.name.value.trim();
        if (this.enemyForm.invalid || name === '') {
            this.enemyForm.markAllAsTouched();
            return;
        }

        const { count, initiative } = this.enemyForm.getRawValue();
        const firstNumber = this.nextNumberFor(name);
        const combatants: ICombatant[] = Array.from({ length: count }, (_, index) => ({
            id: createCombatantId(),
            name: count > 1 || firstNumber > 1 ? `${name} ${firstNumber + index}` : name,
            kind: CombatantKind.Enemy,
            entryId: null,
            initiative: initiative ?? rollD20(),
            initiativeNudge: 0,
            color: null,
            hp: null,
            maxHp: null,
            ac: null,
            legendaryActions: { max: 0, remaining: 0 },
            legendaryResistances: { max: 0, remaining: 0 },
            conditions: [],
            dead: false
        }));

        this.store.dispatch(CombatActions.combatantsAdded({ combatants }));

        // Resetting through the directive also clears its submitted flag, so the emptied name field
        // isn't flagged as an error straight after a successful add.
        const directive = this.enemyFormDirective();
        if (directive === undefined) {
            this.enemyForm.reset(EMPTY_ENEMY_FORM);
        } else {
            directive.resetForm(EMPTY_ENEMY_FORM);
        }
    }

    private nextNumberFor(name: string): number {
        const base = name.toLowerCase();
        return this.turnOrder().reduce((next, combatant) => {
            const existing = combatant.name.toLowerCase();
            if (existing === base) {
                return Math.max(next, 2);
            }

            const suffix = existing.startsWith(`${base} `) ? Number(existing.slice(base.length + 1)) : NaN;
            return Number.isInteger(suffix) && suffix > 0 ? Math.max(next, suffix + 1) : next;
        }, 1);
    }

    // A blank name is rejected and the field shows the current name again.
    protected changeName(combatant: ICombatant, event: Event): void {
        const input = event.target as HTMLInputElement;
        const name = input.value.trim().slice(0, MAX_NAME_LENGTH);
        if (name === '') {
            input.value = combatant.name;
            return;
        }
        if (name !== combatant.name) {
            this.update(combatant, { name });
        }
    }

    protected changeInitiative(combatant: ICombatant, event: Event): void {
        const initiative = this.readInteger(event);
        if (initiative !== combatant.initiative) {
            this.update(combatant, { initiative });
        }
    }

    protected changeInitiativeNudge(combatant: ICombatant, event: Event): void {
        const initiativeNudge = this.readInteger(event);
        if (initiativeNudge !== combatant.initiativeNudge) {
            this.update(combatant, { initiativeNudge });
        }
    }

    // Picking the default colour for the combatant's kind stores null, so it follows any later default change.
    protected changeColor(combatant: ICombatant, event: Event): void {
        const picked = (event.target as HTMLInputElement).value.toLowerCase();
        const color = picked === DEFAULT_COMBATANT_COLORS[combatant.kind] ? null : picked;
        if (color !== combatant.color) {
            this.update(combatant, { color });
        }
    }

    protected hasLegendaryPools(combatant: ICombatant): boolean {
        return LEGENDARY_POOL_FIELDS.some((field) => combatant[field].max > 0);
    }

    protected isLegendaryPoolVisible(combatant: ICombatant, field: LegendaryPoolField): boolean {
        return (
            (field === 'legendaryActions'
                ? combatant.legendaryActionsVisible
                : combatant.legendaryResistancesVisible) === true
        );
    }

    protected showsLegendaryPool(combatant: ICombatant, field: LegendaryPoolField): boolean {
        return (
            this.isLegendaryPoolVisible(combatant, field) && (this.canEditCampaignContent() || combatant[field].max > 0)
        );
    }

    protected hasVisibleLegendaryPools(combatant: ICombatant): boolean {
        return (
            combatant.kind === this.combatantKind.Enemy &&
            LEGENDARY_POOL_FIELDS.some((field) => this.showsLegendaryPool(combatant, field))
        );
    }

    protected toggleLegendaryVisibility(combatant: ICombatant, field: LegendaryPoolField): void {
        const visible = !this.isLegendaryPoolVisible(combatant, field);
        this.update(
            combatant,
            field === 'legendaryActions'
                ? { legendaryActionsVisible: visible }
                : { legendaryResistancesVisible: visible }
        );
    }

    // One pip per point in the pool, so both the visible dots and their button labels follow the maximum.
    protected pips(pool: ILegendaryPool): number[] {
        return Array.from({ length: pool.max }, (_, index) => index + 1);
    }

    protected changeLegendaryMax(combatant: ICombatant, field: LegendaryPoolField, event: Event): void {
        const max = Math.max(0, Math.min(MAX_LEGENDARY_POOL, this.readInteger(event)));
        if (max !== combatant[field].max) {
            this.store.dispatch(CombatActions.legendaryPoolMaxSet({ id: combatant.id, field, max }));
        }
    }

    protected setLegendaryRemaining(combatant: ICombatant, field: LegendaryPoolField, remaining: number): void {
        if (remaining !== combatant[field].remaining) {
            this.store.dispatch(CombatActions.legendaryPoolRemainingSet({ id: combatant.id, field, remaining }));
        }
    }

    protected toggleLegendaryPip(combatant: ICombatant, field: LegendaryPoolField, pip: number): void {
        const remaining = pip <= combatant[field].remaining ? pip - 1 : pip;
        this.setLegendaryRemaining(combatant, field, remaining);
    }

    protected addCondition(combatant: ICombatant): void {
        this.modalService
            .addCondition({ title: `Add condition to ${combatant.name}`, suggestions: COMBAT_CONDITIONS })
            .pipe(
                filter((condition): condition is ICombatCondition => condition !== null),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe((condition) => {
                this.store.dispatch(CombatActions.conditionAdded({ id: combatant.id, condition }));
            });
    }

    protected editCondition(combatant: ICombatant, condition: ICombatCondition): void {
        this.modalService
            .editCondition({
                title: `Edit ${condition.name} on ${combatant.name}`,
                suggestions: COMBAT_CONDITIONS,
                condition
            })
            .pipe(
                filter((edited): edited is ICombatCondition => edited !== null),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe((edited) => {
                this.store.dispatch(
                    CombatActions.conditionUpdated({ id: combatant.id, name: condition.name, condition: edited })
                );
            });
    }

    protected removeCondition(combatant: ICombatant, condition: ICombatCondition): void {
        this.store.dispatch(CombatActions.conditionRemoved({ id: combatant.id, name: condition.name }));
    }

    protected removeCombatant(combatant: ICombatant): void {
        this.store.dispatch(CombatActions.combatantRemoved({ id: combatant.id }));
    }

    // Dead combatants stay in the list; the turn skips them until they are brought back.
    protected toggleDead(combatant: ICombatant): void {
        this.store.dispatch(CombatActions.combatantDeadSet({ id: combatant.id, dead: !combatant.dead }));
    }

    protected startCombat(): void {
        this.store.dispatch(CombatActions.combatStarted());
    }

    protected nextTurn(): void {
        this.store.dispatch(CombatActions.turnAdvanced());
    }

    protected previousTurn(): void {
        this.store.dispatch(CombatActions.turnReverted());
    }

    protected endCombat(): void {
        this.modalService
            .confirm({
                title: 'End combat?',
                message: 'Enemies are removed from the tracker and the round counter resets. The party stays.',
                confirmLabel: 'End combat',
                danger: true
            })
            .pipe(
                filter((confirmed) => confirmed),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe(() => {
                this.store.dispatch(CombatActions.combatEnded());
            });
    }

    private update(combatant: ICombatant, changes: ICombatantChanges): void {
        this.store.dispatch(CombatActions.combatantUpdated({ id: combatant.id, changes }));
    }

    private readInteger(event: Event): number {
        const value = Number((event.target as HTMLInputElement).value);
        return Number.isFinite(value) ? Math.trunc(value) : 0;
    }
}
