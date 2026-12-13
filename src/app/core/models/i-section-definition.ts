import { CodexSection } from './codex-section.enum';

// A section is addressed by a stable, URL-safe string. Built-in sections keep their historical
// IDs; campaigns may add their own.
export type SectionId = string;

export type SectionFieldKind = 'text' | 'reference' | 'date';

export interface ISectionField {
    key: string;
    label: string;
    kind: SectionFieldKind;
}

export interface ISectionDefinition {
    section: SectionId;
    label: string;
    icon: string;
    statuses: string[];
    fields: ISectionField[];
    listColumns: string[];
    supportsImage: boolean;
    // Built-in definitions are owned by the application and cannot be edited or deleted. They can
    // still be hidden and reordered.
    locked?: boolean;
    // Custom definitions belong to one campaign and can be edited or deleted by its DM.
    custom?: boolean;
    // Hidden sections are omitted from navigation and search. Non-DMs cannot read them at all.
    hidden?: boolean;
}

// The editable shape used when creating or updating a custom section. Built-in sections ignore
// everything except `hidden`.
export interface ISectionDraft {
    label: string;
    icon: string;
    statuses: string[];
    fields: ISectionField[];
    listColumns: string[];
    supportsImage: boolean;
    hidden?: boolean;
}

// The canonical built-in sections. The server keeps its own copy of this list; the frontend uses it
// for the guest demo, as the initial store value and as a fallback when the API is unavailable.
export const DEFAULT_SECTION_DEFINITIONS: readonly ISectionDefinition[] = [
    {
        section: CodexSection.Npcs,
        label: 'NPCs',
        icon: 'group',
        statuses: ['Alive', 'Dead', 'Missing', 'Unknown'],
        fields: [
            { key: 'race', label: 'Race', kind: 'text' },
            { key: 'role', label: 'Role', kind: 'text' },
            { key: 'affiliation', label: 'Affiliation', kind: 'reference' },
            { key: 'location', label: 'Location', kind: 'reference' },
            { key: 'disposition', label: 'Disposition', kind: 'text' },
            { key: 'firstAppearance', label: 'First appearance', kind: 'reference' }
        ],
        listColumns: ['race', 'role'],
        supportsImage: true,
        locked: true
    },
    {
        section: CodexSection.Players,
        label: 'Players',
        icon: 'person',
        statuses: ['Active', 'Retired', 'Deceased'],
        fields: [
            { key: 'player', label: 'Player', kind: 'text' },
            { key: 'character', label: 'Character', kind: 'text' },
            { key: 'class', label: 'Class and level', kind: 'text' },
            { key: 'race', label: 'Race', kind: 'text' },
            { key: 'gender', label: 'Gender', kind: 'text' },
            { key: 'background', label: 'Background', kind: 'text' },
            { key: 'ties', label: 'Ties', kind: 'reference' }
        ],
        listColumns: ['player', 'class'],
        supportsImage: true,
        locked: true
    },
    {
        section: CodexSection.Places,
        label: 'Places',
        icon: 'place',
        statuses: ['Visited', 'Unvisited', 'Destroyed'],
        fields: [
            { key: 'type', label: 'Type', kind: 'text' },
            { key: 'parent', label: 'Parent place', kind: 'reference' },
            { key: 'ruledBy', label: 'Ruled by', kind: 'reference' },
            { key: 'notableNpcs', label: 'Notable NPCs', kind: 'reference' }
        ],
        listColumns: ['type', 'ruledBy'],
        supportsImage: true,
        locked: true
    },
    {
        section: CodexSection.Organizations,
        label: 'Organizations',
        icon: 'shield',
        statuses: ['Active', 'Disbanded', 'Hostile'],
        fields: [
            { key: 'type', label: 'Type', kind: 'text' },
            { key: 'headquarters', label: 'Headquarters', kind: 'reference' },
            { key: 'leader', label: 'Leader', kind: 'reference' },
            { key: 'members', label: 'Members', kind: 'text' },
            { key: 'standing', label: 'Party standing', kind: 'text' }
        ],
        listColumns: ['type', 'leader'],
        supportsImage: true,
        locked: true
    },
    {
        section: CodexSection.Story,
        label: 'Story so far',
        icon: 'book',
        statuses: ['Draft', 'Published'],
        fields: [
            { key: 'session', label: 'Session', kind: 'text' },
            { key: 'inWorldDate', label: 'In-world date', kind: 'text' },
            { key: 'realDate', label: 'Real date', kind: 'date' },
            { key: 'attending', label: 'Attending', kind: 'text' }
        ],
        listColumns: ['session', 'realDate'],
        supportsImage: false,
        locked: true
    },
    {
        section: CodexSection.HouseRules,
        label: 'House rules',
        icon: 'gavel',
        statuses: ['In force', 'Retired'],
        fields: [],
        listColumns: [],
        supportsImage: false,
        locked: true
    }
];

export const findDefaultSectionDefinition = (section: SectionId): ISectionDefinition | null =>
    DEFAULT_SECTION_DEFINITIONS.find((item) => item.section === section) ?? null;

export const findSectionIn = (
    sections: readonly ISectionDefinition[],
    section: SectionId
): ISectionDefinition | null => sections.find((item) => item.section === section) ?? null;

// Kept for callers that still render the built-in definitions. Runtime components resolve the
// campaign's sections from the store instead.
export const SECTION_DEFINITIONS = DEFAULT_SECTION_DEFINITIONS;

export const findSectionDefinition = (section: SectionId): ISectionDefinition => {
    const definition = findDefaultSectionDefinition(section);
    if (definition === undefined || definition === null) {
        throw new Error(`Unknown codex section: ${section}`);
    }
    return definition;
};
