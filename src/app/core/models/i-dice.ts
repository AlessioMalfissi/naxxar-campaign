export type DiceType = 'd4' | 'd6' | 'd8' | 'd10' | 'd12' | 'd20' | 'd100';

export type DiceRollMode = 'normal' | 'advantage' | 'disadvantage';

export interface IDiceDefinition {
    type: DiceType;
    sides: number;
    label: string;
}

export interface IDiceRollRequest {
    type: DiceType;
    count: number;
    modifier: number;
    mode?: DiceRollMode;
}

export interface IDieRoll {
    sides: number;
    value: number;
    kept: boolean;
}

export interface IDiceRollRecord {
    id: string;
    type: DiceType;
    sides: number;
    count: number;
    modifier: number;
    mode: DiceRollMode;
    dice: IDieRoll[];
    total: number;
    critical: boolean;
    fumble: boolean;
    timestamp: string;
}
