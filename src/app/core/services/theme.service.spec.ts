import { TestBed } from '@angular/core/testing';

import {
    DEFAULT_THEME_COLOR,
    THEME_COLOR_OPTIONS,
    THEME_STORAGE_KEY,
    ThemeColorId,
    ThemeService
} from './theme.service';

describe('ThemeService', () => {
    const create = (): ThemeService => {
        TestBed.configureTestingModule({ providers: [ThemeService] });
        return TestBed.inject(ThemeService);
    };

    beforeEach(() => {
        localStorage.clear();
        document.documentElement.removeAttribute('data-theme');
    });

    afterEach(() => {
        jest.restoreAllMocks();
        localStorage.clear();
        document.documentElement.removeAttribute('data-theme');
    });

    it('should default to green and apply it to the document', () => {
        // Act
        const service = create();

        // Assert
        expect(service.theme()).toBe(DEFAULT_THEME_COLOR);
        expect(document.documentElement.getAttribute('data-theme')).toBe('green');
        expect(service.options).toEqual(THEME_COLOR_OPTIONS);
    });

    it('should restore a stored theme', () => {
        // Arrange
        localStorage.setItem(THEME_STORAGE_KEY, 'purple');

        // Act
        const service = create();

        // Assert
        expect(service.theme()).toBe('purple');
        expect(document.documentElement.getAttribute('data-theme')).toBe('purple');
    });

    it('should fall back to green for an unknown stored value', () => {
        // Arrange
        localStorage.setItem(THEME_STORAGE_KEY, 'neon');

        // Act
        const service = create();

        // Assert
        expect(service.theme()).toBe('green');
        expect(document.documentElement.getAttribute('data-theme')).toBe('green');
    });

    it('should persist and apply a selected theme', () => {
        // Arrange
        const service = create();

        // Act
        service.setTheme('blue');

        // Assert
        expect(service.theme()).toBe('blue');
        expect(document.documentElement.getAttribute('data-theme')).toBe('blue');
        expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('blue');
    });

    it('should ignore an unknown theme id', () => {
        // Arrange
        const service = create();

        // Act
        service.setTheme('neon' as ThemeColorId);

        // Assert
        expect(service.theme()).toBe('green');
        expect(document.documentElement.getAttribute('data-theme')).toBe('green');
    });

    it('should still apply the theme when storage is unavailable', () => {
        // Arrange
        jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
            throw new Error('blocked');
        });
        jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('blocked');
        });

        // Act
        const service = create();
        service.setTheme('amber');

        // Assert
        expect(service.theme()).toBe('amber');
        expect(document.documentElement.getAttribute('data-theme')).toBe('amber');
    });
});
