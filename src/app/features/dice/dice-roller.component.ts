import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';

import { DiceRollMode, DiceType, IDiceRollRecord } from '@core/models';
import { DiceService } from '@core/services/dice.service';
import { formatEuropeanDateTime } from '@core/utils/date-format.util';
import {
    clampDiceCount,
    clampDiceModifier,
    DEFAULT_DICE_TYPE,
    DICE_DEFINITIONS,
    describeRoll,
    MAX_DICE_COUNT,
    MAX_DICE_MODIFIER,
    MIN_DICE_COUNT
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
    protected readonly count = signal(MIN_DICE_COUNT);
    protected readonly modifier = signal(0);
    protected readonly mode = signal<DiceRollMode>('normal');
    protected readonly rolling = signal(false);

    protected readonly canUseAdvantage = computed(() => this.selectedType() === 'd20' && this.count() === 1);
    protected readonly activeMode = computed<DiceRollMode>(() => (this.canUseAdvantage() ? this.mode() : 'normal'));
    protected readonly rollButtonLabel = computed(() => `Roll ${this.count()}${this.selectedType()}`);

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

    protected selectDie(type: DiceType): void {
        this.selectedType.set(type);
        if (type !== 'd20' || this.count() !== 1) {
            this.mode.set('normal');
        }
    }

    protected setCount(value: number): void {
        const next = clampDiceCount(value);
        this.count.set(next);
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
        this.diceService.roll({
            type: this.selectedType(),
            count: this.count(),
            modifier: this.modifier(),
            mode: this.activeMode()
        });
        this.startAnimation();
    }

    protected reroll(record: IDiceRollRecord): void {
        this.selectedType.set(record.type);
        this.setCount(record.count);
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
