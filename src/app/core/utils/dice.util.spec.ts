import { DiceRollMode, DiceType, IDiceRollRecord } from '@core/models';
import {
    clampDiceCount,
    clampDiceModifier,
    DEFAULT_DICE_TYPE,
    describeRoll,
    DICE_DEFINITIONS,
    diceDefinition,
    diceRandom,
    formatDiceGroups,
    formatModifier,
    formatRollLabel,
    isDiceRollMode,
    isDiceRollRecord,
    isDiceType,
    MAX_DICE_COUNT,
    MAX_DICE_MODIFIER,
    MIN_DICE_COUNT,
    normalizeDiceGroups,
    rollDice,
    rollDie
} from './dice.util';

const FIXED_NOW = () => new Date('2026-12-21T14:30:00.000Z');
const sequence = (...values: number[]): (() => number) => {
    let index = 0;
    return () => values[index++ % values.length];
};

describe('dice util', () => {
    describe('definitions', () => {
        it('should expose the standard dice set with matching sides', () => {
            // Act
            const sides = DICE_DEFINITIONS.map((definition) => [definition.type, definition.sides]);

            // Assert
            expect(sides).toEqual([
                ['d4', 4],
                ['d6', 6],
                ['d8', 8],
                ['d10', 10],
                ['d12', 12],
                ['d20', 20],
                ['d100', 100]
            ]);
            expect(DEFAULT_DICE_TYPE).toBe('d20');
        });

        it('should look up a definition and throw for an unknown die', () => {
            // Act & Assert
            expect(diceDefinition('d12')).toEqual({ type: 'd12', sides: 12, label: 'd12' });
            expect(() => diceDefinition('d3' as DiceType)).toThrow('Unknown dice type: d3');
        });

        it('should recognise dice types and roll modes', () => {
            // Act & Assert
            expect(isDiceType('d20')).toBe(true);
            expect(isDiceType('d3')).toBe(false);
            expect(isDiceType(null)).toBe(false);
            expect(isDiceRollMode('advantage')).toBe(true);
            expect(isDiceRollMode('normal')).toBe(true);
            expect(isDiceRollMode('disadvantage')).toBe(true);
            expect(isDiceRollMode('lucky')).toBe(false);
            expect(isDiceRollMode(undefined)).toBe(false);
        });
    });

    describe('clamping', () => {
        it('should clamp the dice count into range and round down', () => {
            // Act & Assert
            expect(clampDiceCount(0)).toBe(MIN_DICE_COUNT);
            expect(clampDiceCount(-4)).toBe(MIN_DICE_COUNT);
            expect(clampDiceCount(3.9)).toBe(3);
            expect(clampDiceCount(MAX_DICE_COUNT + 5)).toBe(MAX_DICE_COUNT);
            expect(clampDiceCount(Number.NaN)).toBe(MIN_DICE_COUNT);
        });

        it('should clamp the modifier into range and round towards zero', () => {
            // Act & Assert
            expect(clampDiceModifier(MAX_DICE_MODIFIER + 20)).toBe(MAX_DICE_MODIFIER);
            expect(clampDiceModifier(-MAX_DICE_MODIFIER - 20)).toBe(-MAX_DICE_MODIFIER);
            expect(clampDiceModifier(2.8)).toBe(2);
            expect(clampDiceModifier(Number.POSITIVE_INFINITY)).toBe(0);
        });
    });

    describe('randomness', () => {
        it('should produce die values within the die bounds', () => {
            // Act & Assert
            expect(rollDie(6, () => 0)).toBe(1);
            expect(rollDie(6, () => 0.5)).toBe(4);
            expect(rollDie(6, () => 0.999999)).toBe(6);
            expect(rollDie(20, () => 1)).toBe(20);
        });

        it('should use crypto.getRandomValues when available', () => {
            // Arrange
            const getRandomValues = jest.spyOn(globalThis.crypto, 'getRandomValues').mockImplementation((array) => {
                if (array instanceof Uint32Array) {
                    array[0] = 0x80000000;
                }
                return array;
            });

            // Act
            const value = diceRandom();

            // Assert
            expect(value).toBe(0.5);
            getRandomValues.mockRestore();
        });

        it('should fall back to Math.random when crypto is unavailable', () => {
            // Arrange
            const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
            Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true });
            const randomSpy = jest.spyOn(Math, 'random').mockReturnValue(0.25);

            try {
                // Act
                const value = diceRandom();

                // Assert
                expect(value).toBe(0.25);
            } finally {
                randomSpy.mockRestore();
                Object.defineProperty(globalThis, 'crypto', descriptor as PropertyDescriptor);
            }
        });
    });

    describe('rollDice', () => {
        it('should roll multiple dice groups and add the modifier', () => {
            // Arrange
            const random = sequence(0, 0.5, 0.25, 0.75, 0);

            // Act
            const roll = rollDice(
                {
                    groups: [
                        { type: 'd6', count: 2 },
                        { type: 'd4', count: 3 }
                    ],
                    modifier: 4
                },
                random,
                FIXED_NOW
            );

            // Assert
            expect(roll.type).toBe('d6');
            expect(roll.sides).toBe(6);
            expect(roll.count).toBe(5);
            expect(roll.groups).toHaveLength(2);
            expect(roll.groups?.[0].dice.map((die) => die.value)).toEqual([1, 4]);
            expect(roll.groups?.[0].subtotal).toBe(5);
            expect(roll.groups?.[1].dice.map((die) => die.value)).toEqual([2, 4, 1]);
            expect(roll.groups?.[1].subtotal).toBe(7);
            expect(roll.dice.map((die) => die.sides)).toEqual([6, 6, 4, 4, 4]);
            expect(roll.total).toBe(16);
            expect(roll.mode).toBe('normal');
        });

        it('should merge duplicate dice groups and clamp each count', () => {
            // Act
            const normalized = normalizeDiceGroups([
                { type: 'd6', count: 2 },
                { type: 'd6', count: 3 },
                { type: 'd4', count: 99 }
            ]);

            // Assert
            expect(normalized).toEqual([
                { type: 'd6', count: 5 },
                { type: 'd4', count: MAX_DICE_COUNT }
            ]);
            expect(normalizeDiceGroups([])).toEqual([{ type: DEFAULT_DICE_TYPE, count: MIN_DICE_COUNT }]);
        });

        it('should only apply advantage to a single d20 pool', () => {
            // Act
            const mixed = rollDice(
                {
                    groups: [
                        { type: 'd20', count: 1 },
                        { type: 'd6', count: 1 }
                    ],
                    modifier: 0,
                    mode: 'advantage'
                },
                () => 0.5,
                FIXED_NOW
            );

            // Assert
            expect(mixed.mode).toBe('normal');
            expect(mixed.dice).toHaveLength(2);
            expect(mixed.dice.every((die) => die.kept)).toBe(true);
        });

        it('should flag criticals and fumbles for the only d20 in a mixed pool', () => {
            // Act
            const critical = rollDice(
                {
                    groups: [
                        { type: 'd20', count: 1 },
                        { type: 'd4', count: 1 }
                    ],
                    modifier: 0
                },
                sequence(0.999, 0),
                FIXED_NOW
            );
            const fumble = rollDice(
                {
                    groups: [
                        { type: 'd20', count: 1 },
                        { type: 'd4', count: 1 }
                    ],
                    modifier: 0
                },
                sequence(0, 0.999),
                FIXED_NOW
            );
            const multipleD20s = rollDice(
                {
                    groups: [
                        { type: 'd20', count: 1 },
                        { type: 'd20', count: 1 }
                    ],
                    modifier: 0
                },
                () => 0.999,
                FIXED_NOW
            );

            // Assert
            expect(critical.critical).toBe(true);
            expect(critical.fumble).toBe(false);
            expect(fumble.critical).toBe(false);
            expect(fumble.fumble).toBe(true);
            expect(multipleD20s.critical).toBe(false);
        });

        it('should roll several dice and add the modifier', () => {
            // Arrange
            const random = sequence(0, 0.49, 0.999);

            // Act
            const roll = rollDice({ type: 'd6', count: 3, modifier: 2 }, random, FIXED_NOW);

            // Assert
            expect(roll.type).toBe('d6');
            expect(roll.sides).toBe(6);
            expect(roll.count).toBe(3);
            expect(roll.modifier).toBe(2);
            expect(roll.mode).toBe('normal');
            expect(roll.dice.map((die) => die.value)).toEqual([1, 3, 6]);
            expect(roll.dice.every((die) => die.kept)).toBe(true);
            expect(roll.total).toBe(12);
            expect(roll.critical).toBe(false);
            expect(roll.fumble).toBe(false);
            expect(roll.timestamp).toBe('2026-12-21T14:30:00.000Z');
            expect(typeof roll.id).toBe('string');
        });

        it('should clamp count and modifier and ignore invalid modes', () => {
            // Arrange
            const random = sequence(0.5);

            // Act
            const roll = rollDice(
                { type: 'd4', count: 99, modifier: -500, mode: 'lucky' as DiceRollMode },
                random,
                FIXED_NOW
            );

            // Assert
            expect(roll.count).toBe(MAX_DICE_COUNT);
            expect(roll.dice).toHaveLength(MAX_DICE_COUNT);
            expect(roll.modifier).toBe(-MAX_DICE_MODIFIER);
            expect(roll.mode).toBe('normal');
        });

        it('should keep the higher of two d20s for advantage', () => {
            // Arrange
            const random = sequence(0.1, 0.8);

            // Act
            const roll = rollDice({ type: 'd20', count: 1, modifier: 5, mode: 'advantage' }, random, FIXED_NOW);

            // Assert
            expect(roll.mode).toBe('advantage');
            expect(roll.dice.map((die) => die.value)).toEqual([3, 17]);
            expect(roll.dice.map((die) => die.kept)).toEqual([false, true]);
            expect(roll.total).toBe(22);
            expect(roll.critical).toBe(false);
            expect(roll.fumble).toBe(false);
        });

        it('should keep the lower of two d20s for disadvantage', () => {
            // Arrange
            const random = sequence(0.8, 0.1);

            // Act
            const roll = rollDice({ type: 'd20', count: 1, modifier: 0, mode: 'disadvantage' }, random, FIXED_NOW);

            // Assert
            expect(roll.mode).toBe('disadvantage');
            expect(roll.dice.map((die) => die.value)).toEqual([17, 3]);
            expect(roll.dice.map((die) => die.kept)).toEqual([false, true]);
            expect(roll.total).toBe(3);
        });

        it('should flag a kept natural 20 as a critical and a kept natural 1 as a fumble', () => {
            // Act
            const critical = rollDice({ type: 'd20', count: 1, modifier: 4 }, () => 0.999, FIXED_NOW);
            const fumble = rollDice({ type: 'd20', count: 1, modifier: 4, mode: 'advantage' }, () => 0, FIXED_NOW);

            // Assert
            expect(critical.critical).toBe(true);
            expect(critical.fumble).toBe(false);
            expect(fumble.fumble).toBe(true);
            expect(fumble.critical).toBe(false);
            expect(fumble.total).toBe(5);
        });

        it('should not flag criticals or fumbles for multiple dice or non-d20s', () => {
            // Act
            const multiple = rollDice({ type: 'd20', count: 2, modifier: 0 }, () => 0.999, FIXED_NOW);
            const other = rollDice({ type: 'd6', count: 1, modifier: 0 }, () => 0.999, FIXED_NOW);

            // Assert
            expect(multiple.critical).toBe(false);
            expect(multiple.fumble).toBe(false);
            expect(other.critical).toBe(false);
            expect(other.fumble).toBe(false);
        });

        it('should only apply advantage to a single d20', () => {
            // Act
            const twoDice = rollDice({ type: 'd20', count: 2, modifier: 0, mode: 'advantage' }, () => 0.5, FIXED_NOW);
            const d6 = rollDice({ type: 'd6', count: 1, modifier: 0, mode: 'advantage' }, () => 0.5, FIXED_NOW);

            // Assert
            expect(twoDice.mode).toBe('normal');
            expect(twoDice.dice).toHaveLength(2);
            expect(d6.mode).toBe('normal');
            expect(d6.dice).toHaveLength(1);
        });
    });

    describe('labels', () => {
        it('should format modifiers with a sign and hide zero', () => {
            // Act & Assert
            expect(formatModifier(0)).toBe('');
            expect(formatModifier(3)).toBe(' + 3');
            expect(formatModifier(-2)).toBe(' - 2');
        });

        it('should format roll labels including mode and clamped values', () => {
            // Act & Assert
            expect(formatRollLabel({ type: 'd20', count: 1, modifier: 0 })).toBe('1d20');
            expect(formatRollLabel({ type: 'd6', count: 2, modifier: 3 })).toBe('2d6 + 3');
            expect(formatRollLabel({ type: 'd20', count: 1, modifier: -1, mode: 'advantage' })).toBe(
                '1d20 (advantage) - 1'
            );
            expect(formatRollLabel({ type: 'd8', count: 0, modifier: 200 })).toBe('1d8 + 100');
        });

        it('should format multi-dice roll labels and formulas', () => {
            // Act & Assert
            expect(
                formatDiceGroups([
                    { type: 'd6', count: 2 },
                    { type: 'd4', count: 4 }
                ])
            ).toBe('2d6 + 4d4');
            expect(
                formatRollLabel({
                    groups: [
                        { type: 'd6', count: 2 },
                        { type: 'd4', count: 4 }
                    ],
                    modifier: 3
                })
            ).toBe('2d6 + 4d4 + 3');
        });

        it('should describe a stored roll record', () => {
            // Arrange
            const record = rollDice({ type: 'd10', count: 2, modifier: -3 }, () => 0.5, FIXED_NOW);

            // Act & Assert
            expect(describeRoll(record)).toBe('2d10 - 3');
        });

        it('should describe a stored multi-dice roll record', () => {
            // Arrange
            const record = rollDice(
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

            // Act & Assert
            expect(describeRoll(record)).toBe('2d6 + 4d4 + 3');
        });
    });

    describe('isDiceRollRecord', () => {
        const validRecord = (): IDiceRollRecord =>
            rollDice({ type: 'd6', count: 1, modifier: 0 }, () => 0.5, FIXED_NOW);

        it('should accept a valid roll record', () => {
            // Act & Assert
            expect(isDiceRollRecord(validRecord())).toBe(true);
        });

        it('should accept legacy records without groups', () => {
            // Arrange
            const legacy = validRecord();
            delete legacy.groups;

            // Act & Assert
            expect(isDiceRollRecord(legacy)).toBe(true);
        });

        it('should reject non-objects and records with missing or invalid fields', () => {
            // Arrange
            const record = validRecord() as unknown as Record<string, unknown>;

            // Act & Assert
            expect(isDiceRollRecord(null)).toBe(false);
            expect(isDiceRollRecord('roll')).toBe(false);
            expect(isDiceRollRecord({ ...record, id: 1 })).toBe(false);
            expect(isDiceRollRecord({ ...record, type: 'd3' })).toBe(false);
            expect(isDiceRollRecord({ ...record, mode: 'lucky' })).toBe(false);
            expect(isDiceRollRecord({ ...record, dice: 'none' })).toBe(false);
            expect(isDiceRollRecord({ ...record, dice: [{ sides: 6, value: 2, kept: 'yes' }] })).toBe(false);
            expect(isDiceRollRecord({ ...record, dice: [null] })).toBe(false);
            expect(isDiceRollRecord({ ...record, groups: [] })).toBe(false);
            expect(
                isDiceRollRecord({
                    ...record,
                    groups: [{ type: 'd3', sides: 6, count: 1, subtotal: 1, dice: [] }]
                })
            ).toBe(false);
            expect(
                isDiceRollRecord({
                    ...record,
                    groups: [{ type: 'd6', sides: 6, count: 1, subtotal: 1, dice: [null] }]
                })
            ).toBe(false);
        });
    });
});
