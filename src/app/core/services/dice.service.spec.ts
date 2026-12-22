import { TestBed } from '@angular/core/testing';

import { IDiceRollRecord } from '@core/models';
import { rollDice } from '@core/utils/dice.util';
import { DICE_HISTORY_STORAGE_KEY, DiceService, MAX_DICE_HISTORY } from './dice.service';

const FIXED_NOW = () => new Date('2026-12-21T14:30:00.000Z');

describe('DiceService', () => {
    const create = (): DiceService => {
        TestBed.configureTestingModule({ providers: [DiceService] });
        return TestBed.inject(DiceService);
    };

    beforeEach(() => {
        localStorage.clear();
    });

    afterEach(() => {
        jest.restoreAllMocks();
        localStorage.clear();
    });

    it('should start closed with no history', () => {
        // Act
        const service = create();

        // Assert
        expect(service.open()).toBe(false);
        expect(service.history()).toEqual([]);
        expect(service.lastRoll()).toBeNull();
        expect(service.hasHistory()).toBe(false);
    });

    it('should open, close and toggle the tray', () => {
        // Arrange
        const service = create();

        // Act & Assert
        service.openTray();
        expect(service.open()).toBe(true);
        service.closeTray();
        expect(service.open()).toBe(false);
        service.toggleTray();
        expect(service.open()).toBe(true);
        service.toggleTray();
        expect(service.open()).toBe(false);
    });

    it('should record the latest roll at the top of the history and persist it', () => {
        // Arrange
        const service = create();

        // Act
        const first = service.roll({ type: 'd6', count: 1, modifier: 0 }, () => 0.5, FIXED_NOW);
        const second = service.roll({ type: 'd20', count: 1, modifier: 2 }, () => 0.5, FIXED_NOW);

        // Assert
        expect(service.lastRoll()).toEqual(second);
        expect(service.history()).toEqual([second, first]);
        expect(service.hasHistory()).toBe(true);
        expect(JSON.parse(localStorage.getItem(DICE_HISTORY_STORAGE_KEY) ?? '[]')).toEqual([second, first]);
    });

    it('should cap the history at the maximum length', () => {
        // Arrange
        const service = create();

        // Act
        for (let index = 0; index < MAX_DICE_HISTORY + 5; index++) {
            service.roll({ type: 'd4', count: 1, modifier: index }, () => 0.5, FIXED_NOW);
        }

        // Assert
        expect(service.history()).toHaveLength(MAX_DICE_HISTORY);
        expect(service.history()[0].modifier).toBe(MAX_DICE_HISTORY + 4);
    });

    it('should clear the history and last roll and remove stored data', () => {
        // Arrange
        const service = create();
        service.roll({ type: 'd6', count: 1, modifier: 0 }, () => 0.5, FIXED_NOW);

        // Act
        service.clearHistory();

        // Assert
        expect(service.history()).toEqual([]);
        expect(service.lastRoll()).toBeNull();
        expect(service.hasHistory()).toBe(false);
        expect(localStorage.getItem(DICE_HISTORY_STORAGE_KEY)).toBeNull();
    });

    it('should record multi-dice rolls in history', () => {
        // Arrange
        const service = create();

        // Act
        const record = service.roll(
            {
                groups: [
                    { type: 'd6', count: 2 },
                    { type: 'd4', count: 4 }
                ],
                modifier: 3
            },
            () => 0.5,
            FIXED_NOW
        );

        // Assert
        expect(record.total).toBe(23);
        expect(record.groups).toHaveLength(2);
        expect(service.lastRoll()).toEqual(record);
        expect(JSON.parse(localStorage.getItem(DICE_HISTORY_STORAGE_KEY) ?? '[]')).toEqual([record]);
    });

    it('should restore valid stored history and skip invalid entries', () => {
        // Arrange
        const valid = rollDice({ type: 'd8', count: 1, modifier: 1 }, () => 0.5, FIXED_NOW);
        const invalid = { ...valid, type: 'd3' };
        localStorage.setItem(DICE_HISTORY_STORAGE_KEY, JSON.stringify([valid, invalid, null]));

        // Act
        const service = create();

        // Assert
        expect(service.history()).toEqual([valid]);
        expect(service.hasHistory()).toBe(true);
    });

    it('should restore legacy stored history without groups', () => {
        // Arrange
        const legacy = rollDice({ type: 'd8', count: 2, modifier: 1 }, () => 0.5, FIXED_NOW);
        delete legacy.groups;
        localStorage.setItem(DICE_HISTORY_STORAGE_KEY, JSON.stringify([legacy]));

        // Act
        const service = create();

        // Assert
        expect(service.history()).toEqual([legacy]);
    });

    it('should ignore corrupt or non-array stored history', () => {
        // Arrange
        localStorage.setItem(DICE_HISTORY_STORAGE_KEY, '{not json');

        // Act
        const corrupt = create();

        // Assert
        expect(corrupt.history()).toEqual([]);

        // Arrange
        TestBed.resetTestingModule();
        localStorage.setItem(DICE_HISTORY_STORAGE_KEY, JSON.stringify({ roll: true }));

        // Act
        const nonArray = create();

        // Assert
        expect(nonArray.history()).toEqual([]);
    });

    it('should keep working when local storage throws', () => {
        // Arrange
        jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
            throw new Error('storage unavailable');
        });
        const service = create();
        jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('storage unavailable');
        });
        jest.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
            throw new Error('storage unavailable');
        });

        // Act
        const record: IDiceRollRecord = service.roll({ type: 'd6', count: 1, modifier: 0 }, () => 0.5, FIXED_NOW);
        service.clearHistory();

        // Assert
        expect(record.type).toBe('d6');
        expect(service.history()).toEqual([]);
    });
});
