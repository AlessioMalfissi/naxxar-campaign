import {
    DiceRollMode,
    DiceType,
    IDiceDefinition,
    IDiceGroup,
    IDiceGroupRoll,
    IDiceRollRecord,
    IDiceRollRequest,
    IDieRoll
} from '@core/models';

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

export const requestDiceGroups = (request: IDiceRollRequest): readonly IDiceGroup[] =>
    'groups' in request ? request.groups : [{ type: request.type, count: request.count }];

// The builder and stored formulas can contain the same die type more than once; combine those
// groups so labels and totals stay easy to read. Every group is clamped independently.
export const normalizeDiceGroups = (groups: readonly IDiceGroup[]): IDiceGroup[] => {
    const normalized: IDiceGroup[] = [];

    for (const group of groups) {
        if (!isDiceType(group.type)) {
            continue;
        }

        const count = clampDiceCount(group.count);
        const existing = normalized.find((item) => item.type === group.type);
        if (existing !== undefined) {
            existing.count = Math.min(existing.count + count, MAX_DICE_COUNT);
        } else {
            normalized.push({ type: group.type, count });
        }
    }

    return normalized.length > 0 ? normalized : [{ type: DEFAULT_DICE_TYPE, count: MIN_DICE_COUNT }];
};

export const recordDiceGroups = (record: IDiceRollRecord): readonly IDiceGroup[] =>
    record.groups !== undefined && record.groups.length > 0
        ? record.groups
        : [{ type: record.type, count: record.count }];

export const rollDice = (
    request: IDiceRollRequest,
    random: () => number = diceRandom,
    now: () => Date = () => new Date()
): IDiceRollRecord => {
    const groups = normalizeDiceGroups(requestDiceGroups(request));
    const modifier = clampDiceModifier(request.modifier);
    const requestedMode = isDiceRollMode(request.mode) ? request.mode : 'normal';
    const onlyGroup = groups.length === 1 ? groups[0] : undefined;
    const usesAdvantage = onlyGroup?.type === 'd20' && onlyGroup.count === 1 && requestedMode !== 'normal';
    const mode: DiceRollMode = usesAdvantage ? requestedMode : 'normal';

    const groupRolls: IDiceGroupRoll[] = groups.map((group) => {
        const definition = diceDefinition(group.type);
        const rolledCount = usesAdvantage ? 2 : group.count;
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

        return {
            type: group.type,
            sides: definition.sides,
            count: group.count,
            dice,
            subtotal: dice.reduce((sum, die) => sum + (die.kept ? die.value : 0), 0)
        };
    });

    const dice = groupRolls.flatMap((group) => group.dice);
    const total = groupRolls.reduce((sum, group) => sum + group.subtotal, 0) + modifier;
    const keptD20s = groupRolls
        .filter((group) => group.type === 'd20')
        .flatMap((group) => group.dice)
        .filter((die) => die.kept);
    const firstGroup = groupRolls[0];

    return {
        id: createRollId(),
        type: firstGroup.type,
        sides: firstGroup.sides,
        count: groups.reduce((sum, group) => sum + group.count, 0),
        modifier,
        mode,
        dice,
        groups: groupRolls,
        total,
        critical: keptD20s.length === 1 && keptD20s[0].value === 20,
        fumble: keptD20s.length === 1 && keptD20s[0].value === 1,
        timestamp: now().toISOString()
    };
};

export const formatModifier = (modifier: number): string => {
    if (modifier === 0) {
        return '';
    }
    return modifier > 0 ? ` + ${modifier}` : ` - ${Math.abs(modifier)}`;
};

export const formatDiceGroups = (groups: readonly IDiceGroup[]): string =>
    normalizeDiceGroups(groups)
        .map((group) => `${group.count}${group.type}`)
        .join(' + ');

export const formatRollLabel = (roll: IDiceRollRequest): string => {
    const mode = roll.mode === undefined || roll.mode === 'normal' ? '' : ` (${roll.mode})`;
    return `${formatDiceGroups(requestDiceGroups(roll))}${mode}${formatModifier(clampDiceModifier(roll.modifier))}`;
};

export const describeRoll = (record: IDiceRollRecord): string =>
    formatRollLabel({
        groups: recordDiceGroups(record),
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
        !Array.isArray(record['dice']) ||
        !record['dice'].every(isDieRoll)
    ) {
        return false;
    }

    const groups = record['groups'];
    if (groups === undefined) {
        return true;
    }

    return (
        Array.isArray(groups) &&
        groups.length > 0 &&
        groups.every((group) => {
            if (typeof group !== 'object' || group === null) {
                return false;
            }

            const candidate = group as Record<string, unknown>;
            return (
                isDiceType(candidate['type'] as string | null) &&
                typeof candidate['sides'] === 'number' &&
                typeof candidate['count'] === 'number' &&
                typeof candidate['subtotal'] === 'number' &&
                Array.isArray(candidate['dice']) &&
                candidate['dice'].every(isDieRoll)
            );
        })
    );
};

const isDieRoll = (value: unknown): value is IDieRoll =>
    typeof value === 'object' &&
    value !== null &&
    typeof (value as Record<string, unknown>)['sides'] === 'number' &&
    typeof (value as Record<string, unknown>)['value'] === 'number' &&
    typeof (value as Record<string, unknown>)['kept'] === 'boolean';
