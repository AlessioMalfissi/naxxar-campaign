import { DiceRollMode, DiceType, IDiceDefinition, IDiceRollRecord, IDiceRollRequest, IDieRoll } from '@core/models';

export const DICE_DEFINITIONS: readonly IDiceDefinition[] = [
    { type: 'd4', sides: 4, label: 'd4' },
    { type: 'd6', sides: 6, label: 'd6' },
    { type: 'd8', sides: 8, label: 'd8' },
    { type: 'd10', sides: 10, label: 'd10' },
    { type: 'd12', sides: 12, label: 'd12' },
    { type: 'd20', sides: 20, label: 'd20' },
    { type: 'd100', sides: 100, label: 'd100' }
];

export const DEFAULT_DICE_TYPE: DiceType = 'd20';
export const MIN_DICE_COUNT = 1;
export const MAX_DICE_COUNT = 20;
export const MAX_DICE_MODIFIER = 100;

let fallbackRollIdCounter = 0;

export const diceDefinition = (type: DiceType): IDiceDefinition => {
    const definition = DICE_DEFINITIONS.find((item) => item.type === type);
    if (definition === undefined) {
        throw new Error(`Unknown dice type: ${String(type)}`);
    }
    return definition;
};

export const isDiceType = (value: string | null | undefined): value is DiceType =>
    DICE_DEFINITIONS.some((definition) => definition.type === value);

export const isDiceRollMode = (value: string | null | undefined): value is DiceRollMode =>
    value === 'normal' || value === 'advantage' || value === 'disadvantage';

export const clampDiceCount = (count: number): number => {
    if (!Number.isFinite(count)) {
        return MIN_DICE_COUNT;
    }
    return Math.min(Math.max(Math.trunc(count), MIN_DICE_COUNT), MAX_DICE_COUNT);
};

export const clampDiceModifier = (modifier: number): number => {
    if (!Number.isFinite(modifier)) {
        return 0;
    }
    return Math.min(Math.max(Math.trunc(modifier), -MAX_DICE_MODIFIER), MAX_DICE_MODIFIER);
};

// A uniform number in [0, 1). crypto keeps the rolls fair; the fallback covers older or restricted contexts.
export const diceRandom = (): number => {
    const cryptoApi = globalThis.crypto;
    if (typeof cryptoApi?.getRandomValues === 'function') {
        const values = new Uint32Array(1);
        cryptoApi.getRandomValues(values);
        return values[0] / 0x100000000;
    }

    return Math.random();
};

export const rollDie = (sides: number, random: () => number = diceRandom): number =>
    Math.min(Math.max(Math.floor(random() * sides) + 1, 1), sides);

const createRollId = (): string => {
    if (typeof globalThis.crypto?.randomUUID === 'function') {
        return globalThis.crypto.randomUUID();
    }

    fallbackRollIdCounter += 1;
    return `${Date.now().toString(36)}-${fallbackRollIdCounter.toString(36)}`;
};

export const rollDice = (
    request: IDiceRollRequest,
    random: () => number = diceRandom,
    now: () => Date = () => new Date()
): IDiceRollRecord => {
    const definition = diceDefinition(request.type);
    const count = clampDiceCount(request.count);
    const modifier = clampDiceModifier(request.modifier);
    const requestedMode = isDiceRollMode(request.mode) ? request.mode : 'normal';
    const usesAdvantage = definition.type === 'd20' && count === 1 && requestedMode !== 'normal';
    const mode: DiceRollMode = usesAdvantage ? requestedMode : 'normal';
    const rolledCount = usesAdvantage ? 2 : count;
    const values = Array.from({ length: rolledCount }, () => rollDie(definition.sides, random));

    let keptIndex = -1;
    if (mode === 'advantage') {
        keptIndex = values.indexOf(Math.max(...values));
    } else if (mode === 'disadvantage') {
        keptIndex = values.indexOf(Math.min(...values));
    }

    const dice: IDieRoll[] = values.map((value, index) => ({
        sides: definition.sides,
        value,
        kept: mode === 'normal' || index === keptIndex
    }));
    const keptDice = dice.filter((die) => die.kept);
    const keptSum = keptDice.reduce((sum, die) => sum + die.value, 0);
    const singleKeptDie = keptDice.length === 1;

    return {
        id: createRollId(),
        type: definition.type,
        sides: definition.sides,
        count,
        modifier,
        mode,
        dice,
        total: keptSum + modifier,
        critical: definition.type === 'd20' && singleKeptDie && keptDice[0].value === 20,
        fumble: definition.type === 'd20' && singleKeptDie && keptDice[0].value === 1,
        timestamp: now().toISOString()
    };
};

export const formatModifier = (modifier: number): string => {
    if (modifier === 0) {
        return '';
    }
    return modifier > 0 ? ` + ${modifier}` : ` - ${Math.abs(modifier)}`;
};

export const formatRollLabel = (roll: IDiceRollRequest): string => {
    const mode = roll.mode === undefined || roll.mode === 'normal' ? '' : ` (${roll.mode})`;
    return `${clampDiceCount(roll.count)}${roll.type}${mode}${formatModifier(clampDiceModifier(roll.modifier))}`;
};

export const describeRoll = (record: IDiceRollRecord): string =>
    formatRollLabel({
        type: record.type,
        count: record.count,
        modifier: record.modifier,
        mode: record.mode
    });

export const isDiceRollRecord = (value: unknown): value is IDiceRollRecord => {
    if (typeof value !== 'object' || value === null) {
        return false;
    }

    const record = value as Record<string, unknown>;
    if (
        typeof record['id'] !== 'string' ||
        !isDiceType(record['type'] as string | null) ||
        typeof record['sides'] !== 'number' ||
        typeof record['count'] !== 'number' ||
        typeof record['modifier'] !== 'number' ||
        !isDiceRollMode(record['mode'] as string | undefined) ||
        typeof record['total'] !== 'number' ||
        typeof record['critical'] !== 'boolean' ||
        typeof record['fumble'] !== 'boolean' ||
        typeof record['timestamp'] !== 'string' ||
        !Array.isArray(record['dice'])
    ) {
        return false;
    }

    return record['dice'].every(
        (die) =>
            typeof die === 'object' &&
            die !== null &&
            typeof (die as Record<string, unknown>)['sides'] === 'number' &&
            typeof (die as Record<string, unknown>)['value'] === 'number' &&
            typeof (die as Record<string, unknown>)['kept'] === 'boolean'
    );
};
