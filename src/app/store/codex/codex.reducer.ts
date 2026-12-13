import { createReducer, on } from '@ngrx/store';

import { ApiCallStatus, ISectionDefinition } from '@core/models';
import * as AuthActions from '@store/auth/auth.actions';
import * as CodexActions from './codex.actions';
import { ICodexState, INITIAL_CODEX_STATE } from './codex.state';

const RECENT_LIMIT = 8;

const withRecent = (recentIds: string[], id: string): string[] =>
    [id, ...recentIds.filter((item) => item !== id)].slice(0, RECENT_LIMIT);

const withSections = (
    state: ICodexState,
    sections: ISectionDefinition[],
    updatedAt: string | null
): ICodexState => {
    const activeSection = sections.some((section) => section.section === state.activeSection)
        ? state.activeSection
        : (sections[0]?.section ?? state.activeSection);

    return {
        ...state,
        sections,
        sectionsUpdatedAt: updatedAt,
        sectionsStatus: ApiCallStatus.Success,
        sectionsError: null,
        activeSection
    };
};

// The shell is destroyed when the campaign changes, but the store is not: drop the previous
// campaign's entries and filters while keeping the user's sidebar/help preferences.
const resetForCampaign = (state: ICodexState): ICodexState => ({
    ...INITIAL_CODEX_STATE,
    sidebarCollapsed: state.sidebarCollapsed,
    helpOpen: state.helpOpen
});

const resetForSignOut = (state: ICodexState): ICodexState => ({
    ...INITIAL_CODEX_STATE,
    sidebarCollapsed: state.sidebarCollapsed
});

export const codexReducer = createReducer<ICodexState>(
    INITIAL_CODEX_STATE,

    on(CodexActions.loadIndex.request, (state): ICodexState => ({
        ...state,
        indexStatus: ApiCallStatus.Pending,
        error: null
    })),

    on(CodexActions.loadIndex.success, (state, { entries }): ICodexState => ({
        ...state,
        entries,
        indexStatus: ApiCallStatus.Success
    })),

    on(CodexActions.loadIndex.failure, (state, { error }): ICodexState => ({
        ...state,
        indexStatus: ApiCallStatus.Failed,
        error
    })),

    on(CodexActions.loadEntry.request, (state): ICodexState => ({
        ...state,
        openEntryStatus: ApiCallStatus.Pending,
        error: null
    })),

    on(CodexActions.loadEntry.success, (state, { entry }): ICodexState => ({
        ...state,
        openEntry: entry,
        openEntryStatus: ApiCallStatus.Success,
        activeSection: entry.section,
        recentIds: withRecent(state.recentIds, entry.id)
    })),

    on(CodexActions.loadEntry.failure, (state, { error }): ICodexState => ({
        ...state,
        openEntryStatus: ApiCallStatus.Failed,
        error
    })),

    on(CodexActions.saveEntry.success, (state, { entry }): ICodexState => ({
        ...state,
        openEntry: entry,
        entries: state.entries.map((item) => (item.id === entry.id ? { ...item, ...entry } : item))
    })),

    on(CodexActions.createEntry.success, (state, { entry }): ICodexState => ({
        ...state,
        entries: [...state.entries, entry].toSorted((a, b) => a.title.localeCompare(b.title)),
        openEntry: entry,
        recentIds: withRecent(state.recentIds, entry.id)
    })),

    on(CodexActions.deleteEntry.success, (state, { id }): ICodexState => ({
        ...state,
        entries: state.entries.filter((entry) => entry.id !== id),
        recentIds: state.recentIds.filter((item) => item !== id),
        openEntry: state.openEntry?.id === id ? null : state.openEntry
    })),

    on(CodexActions.entryImageChanged, (state, { id, imageUpdatedAt }): ICodexState => ({
        ...state,
        entries: state.entries.map((entry) => (entry.id === id ? { ...entry, imageUpdatedAt } : entry)),
        openEntry: state.openEntry?.id === id ? { ...state.openEntry, imageUpdatedAt } : state.openEntry
    })),

    on(CodexActions.sectionOpened, (state, { section }): ICodexState => ({
        ...state,
        activeSection: section,
        filters: INITIAL_CODEX_STATE.filters
    })),

    on(CodexActions.loadSections.request, (state): ICodexState => ({
        ...state,
        sectionsStatus: ApiCallStatus.Pending,
        sectionsError: null
    })),

    on(CodexActions.loadSections.success, (state, { sections, updatedAt }): ICodexState =>
        withSections(state, sections, updatedAt)
    ),

    on(CodexActions.loadSections.failure, (state, { error }): ICodexState => ({
        ...state,
        sectionsStatus: ApiCallStatus.Failed,
        sectionsError: error
    })),

    on(CodexActions.createSection.request, (state): ICodexState => ({
        ...state,
        sectionsStatus: ApiCallStatus.Pending,
        sectionsError: null
    })),

    on(CodexActions.createSection.success, (state, { sections, updatedAt }): ICodexState =>
        withSections(state, sections, updatedAt)
    ),

    on(CodexActions.createSection.failure, (state, { error }): ICodexState => ({
        ...state,
        sectionsStatus: ApiCallStatus.Failed,
        sectionsError: error
    })),

    on(CodexActions.updateSection.request, (state): ICodexState => ({
        ...state,
        sectionsStatus: ApiCallStatus.Pending,
        sectionsError: null
    })),

    on(CodexActions.updateSection.success, (state, { sections, updatedAt }): ICodexState =>
        withSections(state, sections, updatedAt)
    ),

    on(CodexActions.updateSection.failure, (state, { error }): ICodexState => ({
        ...state,
        sectionsStatus: ApiCallStatus.Failed,
        sectionsError: error
    })),

    on(CodexActions.deleteSection.request, (state): ICodexState => ({
        ...state,
        sectionsStatus: ApiCallStatus.Pending,
        sectionsError: null
    })),

    on(CodexActions.deleteSection.success, (state, { sectionId, sections, updatedAt }): ICodexState => ({
        ...withSections(state, sections, updatedAt),
        entries: state.entries.filter((entry) => entry.section !== sectionId),
        recentIds: state.recentIds.filter((id) => !id.startsWith(`${sectionId}:`))
    })),

    on(CodexActions.deleteSection.failure, (state, { error }): ICodexState => ({
        ...state,
        sectionsStatus: ApiCallStatus.Failed,
        sectionsError: error
    })),

    on(CodexActions.reorderSections.request, (state): ICodexState => ({
        ...state,
        sectionsStatus: ApiCallStatus.Pending,
        sectionsError: null
    })),

    on(CodexActions.reorderSections.success, (state, { sections, updatedAt }): ICodexState =>
        withSections(state, sections, updatedAt)
    ),

    on(CodexActions.reorderSections.failure, (state, { error }): ICodexState => ({
        ...state,
        sectionsStatus: ApiCallStatus.Failed,
        sectionsError: error
    })),

    on(CodexActions.loadParty.request, (state): ICodexState => ({
        ...state,
        partyStatus: ApiCallStatus.Pending
    })),

    on(CodexActions.loadParty.success, (state, { party }): ICodexState => ({
        ...state,
        party,
        partyStatus: ApiCallStatus.Success
    })),

    on(CodexActions.loadParty.failure, (state): ICodexState => ({
        ...state,
        partyStatus: ApiCallStatus.Failed
    })),

    on(CodexActions.entryClosed, (state): ICodexState => ({
        ...state,
        openEntry: null,
        openEntryStatus: ApiCallStatus.Idle
    })),

    on(CodexActions.sidebarToggled, (state): ICodexState => ({
        ...state,
        sidebarCollapsed: !state.sidebarCollapsed
    })),

    on(CodexActions.sidebarCollapsedSet, (state, { collapsed }): ICodexState => ({
        ...state,
        sidebarCollapsed: collapsed
    })),

    on(CodexActions.dmPreviewToggled, (state): ICodexState => ({
        ...state,
        dmPreview: !state.dmPreview
    })),

    on(CodexActions.helpToggled, (state): ICodexState => ({
        ...state,
        helpOpen: !state.helpOpen
    })),

    on(CodexActions.helpClosed, (state): ICodexState => ({
        ...state,
        helpOpen: false
    })),

    on(CodexActions.favouriteToggled, (state, { id }): ICodexState => ({
        ...state,
        entries: state.entries.map((entry) => (entry.id === id ? { ...entry, favourite: !entry.favourite } : entry)),
        openEntry:
            state.openEntry?.id === id ? { ...state.openEntry, favourite: !state.openEntry.favourite } : state.openEntry
    })),

    on(CodexActions.filtersChanged, (state, { status, tags, query }): ICodexState => ({
        ...state,
        filters: { status, tags, query }
    })),

    on(AuthActions.campaignActivated, resetForCampaign),

    on(AuthActions.logout.success, AuthActions.sessionExpired, AuthActions.resetPassword.success, resetForSignOut)
);
