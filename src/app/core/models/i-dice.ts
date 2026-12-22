export type DiceType = 'd4' | 'd6' | 'd8' | 'd10' | 'd12' | 'd20' | 'd100';

export type DiceRollMode = 'normal' | 'advantage' | 'disadvantage';

export interface IDiceDefinition {
    type: DiceType;
    sides: number;
    label: string;
}

export interface IDiceGroup {
    type: DiceType;
    count: number;
}

export interface IDiceRollRequestBase {
    modifier: number;
    mode?: DiceRollMode;
}

export interface ISingleDiceRollRequest extends IDiceGroup, IDiceRollRequestBase {}

export interface IMultiDiceRollRequest extends IDiceRollRequestBase {
    groups: readonly IDiceGroup[];
}

export type IDiceRollRequest = ISingleDiceRollRequest | IMultiDiceRollRequest;

export interface IDieRoll {
    sides: number;
    value: number;
    kept: boolean;
}

export interface IDiceGroupRoll extends IDiceGroup {
    sides: number;
    dice: IDieRoll[];
    subtotal: number;
}

export interface IDiceRollRecord {
    id: string;
    type: DiceType;
    sides: number;
    count: number;
    modifier: number;
    mode: DiceRollMode;
    dice: IDieRoll[];
    // Optional so history saved before multi-dice rolls keeps working. New records always
    // include it; older records can be reconstructed from type/count.
    groups?: IDiceGroupRoll[];
    total: number;
    critical: boolean;
    fumble: boolean;
    timestamp: string;
}
