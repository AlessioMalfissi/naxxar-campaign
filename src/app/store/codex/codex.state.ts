import {
    ApiCallStatus,
    CodexSection,
    DEFAULT_SECTION_DEFINITIONS,
    ICodexEntry,
    ICodexEntrySummary,
    ISectionDefinition,
    SectionId
} from '@core/models';

export const CODEX_FEATURE_KEY = 'codex';

export interface ICodexFilters {
    status: string | null;
    tags: string[];
    query: string;
}

export interface ICodexState {
    entries: ICodexEntrySummary[];
    indexStatus: ApiCallStatus;
    openEntry: ICodexEntry | null;
    openEntryStatus: ApiCallStatus;
    activeSection: SectionId;
    recentIds: string[];
    filters: ICodexFilters;
    sidebarCollapsed: boolean;
    // DM-only preview of the player view. Actual player accounts are read-only through their role.
    dmPreview: boolean;
    helpOpen: boolean;
    error: string | null;
    // The campaign's merged section configuration. Defaults to the built-in list until the API
    // responds, so the shell has something to render on first paint.
    sections: ISectionDefinition[];
    sectionsStatus: ApiCallStatus;
    sectionsError: string | null;
    sectionsUpdatedAt: string | null;
    // Active player summaries backing combat and inventory. Loaded independently of the Players
    // section, which a campaign may hide.
    party: ICodexEntrySummary[];
    partyStatus: ApiCallStatus;
}

const defaultSections = (): ISectionDefinition[] =>
    DEFAULT_SECTION_DEFINITIONS.map((section) => ({
        ...section,
        statuses: [...section.statuses],
        fields: section.fields.map((field) => ({ ...field })),
        listColumns: [...section.listColumns],
        hidden: false,
        custom: false
    }));

export const INITIAL_CODEX_STATE: ICodexState = {
    entries: [],
    indexStatus: ApiCallStatus.Idle,
    openEntry: null,
    openEntryStatus: ApiCallStatus.Idle,
    activeSection: CodexSection.Npcs,
    recentIds: [],
    filters: { status: null, tags: [], query: '' },
    sidebarCollapsed: false,
    dmPreview: false,
    helpOpen: false,
    error: null,
    sections: defaultSections(),
    sectionsStatus: ApiCallStatus.Idle,
    sectionsError: null,
    sectionsUpdatedAt: null,
    party: [],
    partyStatus: ApiCallStatus.Idle
};
