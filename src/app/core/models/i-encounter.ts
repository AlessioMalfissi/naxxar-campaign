import { CombatantKind } from './combatant-kind.enum';

// The fifteen conditions from the 2024 Player's Handbook, offered as suggestions - custom names are allowed too.
export const COMBAT_CONDITIONS: readonly string[] = [
    'Blinded',
    'Charmed',
    'Deafened',
    'Exhaustion',
    'Frightened',
    'Grappled',
    'Incapacitated',
    'Invisible',
    'Paralyzed',
    'Petrified',
    'Poisoned',
    'Prone',
    'Restrained',
    'Stunned',
    'Unconscious'
];

// Row colours used when a combatant has no colour of its own.
export const DEFAULT_COMBATANT_COLORS: Readonly<Record<CombatantKind, string>> = {
    [CombatantKind.Player]: '#85b7eb',
    [CombatantKind.Enemy]: '#ef9f27'
};

export interface ICombatCondition {
    name: string;
    // Rounds left, counted down at the end of the affected combatant's turn; null lasts until removed.
    rounds: number | null;
    // Free text shown as a tooltip on the condition; omitted when blank.
    description?: string;
}

// A spendable stat-block pool. max 0 means the creature does not have that resource.
export interface ILegendaryPool {
    max: number;
    remaining: number;
}

export const MAX_LEGENDARY_POOL = 10;

export const LEGENDARY_POOL_FIELDS = ['legendaryActions', 'legendaryResistances'] as const;

export type LegendaryPoolField = (typeof LEGENDARY_POOL_FIELDS)[number];

export interface ICombatant {
    id: string;
    name: string;
    kind: CombatantKind;
    // `players:<slug>` for a combatant added from the codex, null for a custom enemy.
    entryId: string | null;
    initiative: number;
    // Breaks initiative ties: among equal initiatives the higher nudge acts first.
    initiativeNudge: number;
    // #rrggbb row colour; null uses the default colour for the combatant's kind.
    color: string | null;
    // Hit points and armour class are tracked for players only; always null for an enemy.
    hp: number | null;
    maxHp: number | null;
    ac: number | null;
    // Spent by the DM. Legendary actions refill when the creature's turn begins; resistances do not.
    legendaryActions: ILegendaryPool;
    legendaryResistances: ILegendaryPool;
    // True shows that pool's controls in the tracker table; omitted means hidden.
    legendaryActionsVisible?: boolean;
    legendaryResistancesVisible?: boolean;
    conditions: ICombatCondition[];
    // A dead combatant stays in the list but is skipped by the turn order. Set through its own action, not ICombatantChanges.
    dead: boolean;
}

export interface ICombatantChanges {
    name?: string;
    initiative?: number;
    initiativeNudge?: number;
    color?: string | null;
    hp?: number | null;
    maxHp?: number | null;
    ac?: number | null;
    legendaryActionsVisible?: boolean;
    legendaryResistancesVisible?: boolean;
}

export interface IEncounter {
    // Bumped by the server on every save; 0 until the encounter is first saved. Orders snapshots that
    // arrive over HTTP and the live socket, so a stale one never overwrites a newer one.
    revision: number;
    // 0 while no fight is running.
    round: number;
    // Id of the combatant whose turn it is, null while no fight is running.
    turnId: string | null;
    combatants: ICombatant[];
}
