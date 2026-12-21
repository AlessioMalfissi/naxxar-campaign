import { computed, Injectable, signal } from '@angular/core';

import { IDiceRollRecord, IDiceRollRequest } from '@core/models';
import { diceRandom, isDiceRollRecord, rollDice } from '@core/utils/dice.util';

export const DICE_HISTORY_STORAGE_KEY = 'cdx-dice-history';
export const MAX_DICE_HISTORY = 30;

// Keeps the tray state in memory for the session and the recent rolls in local storage.
@Injectable({ providedIn: 'root' })
export class DiceService {
    private readonly openState = signal(false);
    private readonly lastRollState = signal<IDiceRollRecord | null>(null);
    private readonly historyState = signal<IDiceRollRecord[]>(this.readStoredHistory());

    readonly open = this.openState.asReadonly();
    readonly lastRoll = this.lastRollState.asReadonly();
    readonly history = this.historyState.asReadonly();
    readonly hasHistory = computed(() => this.historyState().length > 0);

    toggleTray(): void {
        this.openState.update((open) => !open);
    }

    openTray(): void {
        this.openState.set(true);
    }

    closeTray(): void {
        this.openState.set(false);
    }

    roll(
        request: IDiceRollRequest,
        random: () => number = diceRandom,
        now: () => Date = () => new Date()
    ): IDiceRollRecord {
        const record = rollDice(request, random, now);
        this.lastRollState.set(record);

        const history = [record, ...this.historyState()].slice(0, MAX_DICE_HISTORY);
        this.historyState.set(history);
        this.persistHistory(history);

        return record;
    }

    clearHistory(): void {
        this.historyState.set([]);
        this.lastRollState.set(null);

        try {
            globalThis.localStorage?.removeItem(DICE_HISTORY_STORAGE_KEY);
        } catch {
            // Storage can be unavailable in private or restricted browser contexts; clearing the
            // in-memory history is still enough for the current session.
        }
    }

    private persistHistory(history: IDiceRollRecord[]): void {
        try {
            globalThis.localStorage?.setItem(DICE_HISTORY_STORAGE_KEY, JSON.stringify(history));
        } catch {
            // Storage can be unavailable in private or restricted browser contexts; rolls still
            // stay in memory for the current session.
        }
    }

    private readStoredHistory(): IDiceRollRecord[] {
        try {
            const stored = globalThis.localStorage?.getItem(DICE_HISTORY_STORAGE_KEY);
            if (stored === null || stored === undefined) {
                return [];
            }

            const parsed: unknown = JSON.parse(stored);
            return Array.isArray(parsed) ? parsed.filter(isDiceRollRecord).slice(0, MAX_DICE_HISTORY) : [];
        } catch {
            return [];
        }
    }
}
