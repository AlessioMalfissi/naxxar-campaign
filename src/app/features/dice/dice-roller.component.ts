import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';

import { DiceRollMode, DiceType, IDiceGroup, IDiceRollRecord } from '@core/models';
import { DiceService } from '@core/services/dice.service';
import { formatEuropeanDateTime } from '@core/utils/date-format.util';
import {
    clampDiceCount,
    clampDiceModifier,
    DEFAULT_DICE_TYPE,
    DICE_DEFINITIONS,
    describeRoll,
    formatDiceGroups,
    MAX_DICE_COUNT,
    MAX_DICE_MODIFIER,
    MIN_DICE_COUNT,
    normalizeDiceGroups,
    recordDiceGroups
} from '@core/utils/dice.util';

const ROLL_ANIMATION_MS = 350;

@Component({
    selector: 'cdx-dice-roller',
    standalone: true,
    imports: [MatButtonModule, MatIconModule, MatTooltipModule],
    templateUrl: './dice-roller.component.html',
    styleUrl: './dice-roller.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: {
        '(document:keydown.escape)': 'closeTray()'
    }
})
export class DiceRollerComponent {
    private readonly diceService = inject(DiceService);
    private readonly destroyRef = inject(DestroyRef);
    private animationTimer: ReturnType<typeof setTimeout> | undefined;

    protected readonly definitions = DICE_DEFINITIONS;
    protected readonly minCount = MIN_DICE_COUNT;
    protected readonly maxCount = MAX_DICE_COUNT;
    protected readonly maxModifier = MAX_DICE_MODIFIER;
    protected readonly trayOpen = this.diceService.open;
    protected readonly lastRoll = this.diceService.lastRoll;
    protected readonly history = this.diceService.history;
    protected readonly hasHistory = this.diceService.hasHistory;

    protected readonly selectedType = signal<DiceType>(DEFAULT_DICE_TYPE);
    protected readonly groups = signal<IDiceGroup[]>([{ type: DEFAULT_DICE_TYPE, count: MIN_DICE_COUNT }]);
    protected readonly selectedGroup = computed(() =>
        this.groups().find((group) => group.type === this.selectedType())
    );
    protected readonly count = computed(() => this.selectedGroup()?.count ?? MIN_DICE_COUNT);
    protected readonly modifier = signal(0);
    protected readonly mode = signal<DiceRollMode>('normal');
    protected readonly rolling = signal(false);

    protected readonly canUseAdvantage = computed(() => {
        const groups = this.groups();
        return groups.length === 1 && groups[0].type === 'd20' && groups[0].count === 1;
    });
    protected readonly activeMode = computed<DiceRollMode>(() => (this.canUseAdvantage() ? this.mode() : 'normal'));
    protected readonly rollButtonLabel = computed(() => {
        const groups = this.groups();
        return groups.length === 0 ? 'Roll' : `Roll ${formatDiceGroups(groups)}`;
    });

    constructor() {
        this.destroyRef.onDestroy(() => this.clearTimer());
    }

    protected toggleTray(): void {
        this.diceService.toggleTray();
    }

    protected closeTray(): void {
        if (this.trayOpen()) {
            this.diceService.closeTray();
        }
    }

    protected groupCount(type: DiceType): number {
        return this.groups().find((group) => group.type === type)?.count ?? 0;
    }

    protected selectDie(type: DiceType): void {
        const groups = this.groups();
        if (groups.some((group) => group.type === type)) {
            this.selectedType.set(type);
            return;
        }

        // Start from the familiar 1d20 default, but let the first different die replace it so a
        // single-die roll stays one click. Once the pool has been built, new types are appended.
        const replacesDefault =
            groups.length === 1 && groups[0].type === DEFAULT_DICE_TYPE && groups[0].count === MIN_DICE_COUNT;
        this.groups.set(
            replacesDefault ? [{ type, count: MIN_DICE_COUNT }] : [...groups, { type, count: MIN_DICE_COUNT }]
        );
        this.selectedType.set(type);
        if (type !== 'd20') {
            this.mode.set('normal');
        }
    }

    protected selectGroup(type: DiceType): void {
        if (this.groups().some((group) => group.type === type)) {
            this.selectedType.set(type);
        }
    }

    protected removeGroup(type: DiceType): void {
        const groups = this.groups().filter((group) => group.type !== type);
        this.groups.set(groups);

        if (this.selectedType() === type) {
            this.selectedType.set(groups[0]?.type ?? DEFAULT_DICE_TYPE);
        }

        if (groups.length !== 1 || groups[0].type !== 'd20' || groups[0].count !== 1) {
            this.mode.set('normal');
        }
    }

    protected setCount(value: number): void {
        const type = this.selectedType();
        if (!this.groups().some((group) => group.type === type)) {
            return;
        }

        const next = clampDiceCount(value);
        this.groups.update((groups) =>
            groups.map((group) => (group.type === type ? { ...group, count: next } : group))
        );
        if (next !== 1) {
            this.mode.set('normal');
        }
    }

    protected decrementCount(): void {
        this.setCount(this.count() - 1);
    }

    protected incrementCount(): void {
        this.setCount(this.count() + 1);
    }

    protected onModifierChange(event: Event): void {
        const input = event.target as HTMLInputElement;
        const parsed = Number.parseInt(input.value, 10);
        const next = clampDiceModifier(Number.isFinite(parsed) ? parsed : 0);
        this.modifier.set(next);
        input.value = String(next);
    }

    protected toggleMode(mode: Exclude<DiceRollMode, 'normal'>): void {
        if (!this.canUseAdvantage()) {
            return;
        }
        this.mode.update((current) => (current === mode ? 'normal' : mode));
    }

    protected rollNow(): void {
        const groups = this.groups();
        if (groups.length === 0) {
            return;
        }

        this.diceService.roll({
            groups,
            modifier: this.modifier(),
            mode: this.activeMode()
        });
        this.startAnimation();
    }

    protected reroll(record: IDiceRollRecord): void {
        const groups = normalizeDiceGroups(recordDiceGroups(record));
        this.groups.set(groups);
        this.selectedType.set(groups[0].type);
        this.modifier.set(record.modifier);
        this.mode.set(record.mode);
        this.rollNow();
    }

    protected clearHistory(): void {
        this.diceService.clearHistory();
    }

    protected labelFor(record: IDiceRollRecord): string {
        return describeRoll(record);
    }

    protected formatTime(timestamp: string): string {
        return formatEuropeanDateTime(timestamp);
    }

    private startAnimation(): void {
        this.clearTimer();
        this.rolling.set(true);
        this.animationTimer = setTimeout(() => {
            this.rolling.set(false);
            this.animationTimer = undefined;
        }, ROLL_ANIMATION_MS);
    }

    private clearTimer(): void {
        if (this.animationTimer !== undefined) {
            clearTimeout(this.animationTimer);
            this.animationTimer = undefined;
        }
    }
}
