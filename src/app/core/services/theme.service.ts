import { DOCUMENT } from '@angular/common';
import { inject, Injectable, signal } from '@angular/core';

export type ThemeColorId = 'green' | 'blue' | 'purple' | 'amber' | 'red';

export interface IThemeColorOption {
    id: ThemeColorId;
    label: string;
    swatch: string;
}

export const THEME_STORAGE_KEY = 'cdx-theme-color';
export const DEFAULT_THEME_COLOR: ThemeColorId = 'green';

export const THEME_COLOR_OPTIONS: readonly IThemeColorOption[] = [
    { id: 'green', label: 'Green', swatch: '#97c459' },
    { id: 'blue', label: 'Blue', swatch: '#5fa8e8' },
    { id: 'purple', label: 'Purple', swatch: '#b18cf0' },
    { id: 'amber', label: 'Amber', swatch: '#e8a94f' },
    { id: 'red', label: 'Red', swatch: '#e87878' }
];

const isThemeColorId = (value: string | null): value is ThemeColorId =>
    THEME_COLOR_OPTIONS.some((option) => option.id === value);

// Stores the user's accent color locally and mirrors it onto <html data-theme>, where the
// stylesheet maps it to both the hand-styled --cdx-* tokens and the Material system tokens.
@Injectable({ providedIn: 'root' })
export class ThemeService {
    private readonly document = inject(DOCUMENT);
    private readonly current = signal<ThemeColorId>(this.readStored());

    readonly theme = this.current.asReadonly();
    readonly options = THEME_COLOR_OPTIONS;

    constructor() {
        this.apply(this.current());
    }

    setTheme(id: ThemeColorId): void {
        if (!isThemeColorId(id)) {
            return;
        }

        this.current.set(id);
        this.apply(id);

        try {
            globalThis.localStorage?.setItem(THEME_STORAGE_KEY, id);
        } catch {
            // Storage can be unavailable in private or restricted browser contexts; the in-memory
            // choice still applies for the current session.
        }
    }

    private apply(id: ThemeColorId): void {
        this.document.documentElement.setAttribute('data-theme', id);
    }

    private readStored(): ThemeColorId {
        try {
            const stored = globalThis.localStorage?.getItem(THEME_STORAGE_KEY) ?? null;
            return isThemeColorId(stored) ? stored : DEFAULT_THEME_COLOR;
        } catch {
            return DEFAULT_THEME_COLOR;
        }
    }
}
