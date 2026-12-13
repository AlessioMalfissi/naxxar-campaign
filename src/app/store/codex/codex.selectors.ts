import { createFeatureSelector, createSelector } from '@ngrx/store';

import {
    ApiCallStatus,
    CodexSection,
    EntryVisibility,
    findSectionIn,
    ICodexEntry,
    ICodexEntrySummary,
    ISectionDefinition,
    SectionId
} from '@core/models';
import { toIsoDate } from '@core/utils/date-format.util';
import { selectActiveRole } from '@store/auth/auth.selectors';
import { CODEX_FEATURE_KEY, ICodexState } from './codex.state';

const storyRealDate = (entry: ICodexEntrySummary): number | null => {
    const value = toIsoDate(entry.fields['realDate'] ?? '');
    if (value === '') {
        return null;
    }

    const timestamp = Date.parse(value);
    return Number.isNaN(timestamp) ? null : timestamp;
};

const compareStoryEntries = (a: ICodexEntrySummary, b: ICodexEntrySummary): number => {
    const aDate = storyRealDate(a);
    const bDate = storyRealDate(b);

    if (aDate === bDate) {
        return a.title.localeCompare(b.title);
    }
    if (aDate === null) {
        return 1;
    }
    if (bDate === null) {
        return -1;
    }

    return bDate - aDate;
};

const mentionsEntry = (entry: ICodexEntrySummary, openEntry: ICodexEntry): boolean =>
    entry.title.includes(openEntry.title) ||
    entry.excerpt.includes(openEntry.title) ||
    entry.tags.some((tag) => tag.includes(openEntry.title)) ||
    Object.values(entry.fields).some((value) => value === openEntry.id || value.includes(openEntry.title));

const isMentionedByEntry = (openEntry: ICodexEntry, entry: ICodexEntrySummary): boolean =>
    openEntry.title.includes(entry.title) ||
    openEntry.body.includes(entry.title) ||
    openEntry.tags.some((tag) => tag.includes(entry.title)) ||
    Object.values(openEntry.fields).some((value) => value === entry.id || value.includes(entry.title));

export const selectCodexState = createFeatureSelector<ICodexState>(CODEX_FEATURE_KEY);

export const selectDmPreview = createSelector(selectCodexState, (state) => state.dmPreview);

// Players and Player+ accounts see the player-facing view and cannot read DM-only content. A DM can
// opt into a preview of the same UI.
export const selectPlayerMode = createSelector(
    selectCodexState,
    selectActiveRole,
    (state, role) => role === 'player' || role === 'player-plus' || state.dmPreview
);

// Player+ can change player-facing content (ordinary entries, inventory, purses and combat). DM-only
// content, entry deletion, invites and member management are still DM-only. A DM previewing the
// player view is read-only.
export const selectCanEditCampaignContent = createSelector(
    selectCodexState,
    selectActiveRole,
    (state, role) => !state.dmPreview && (role === 'dm' || role === 'player-plus')
);

// Kept as an alias so entry editing and the broader Player+ content permissions stay in step.
export const selectCanEditEntries = selectCanEditCampaignContent;

export const selectSidebarCollapsed = createSelector(selectCodexState, (state) => state.sidebarCollapsed);

export const selectHelpOpen = createSelector(selectCodexState, (state) => state.helpOpen);

export const selectActiveSection = createSelector(selectCodexState, (state) => state.activeSection);

export const selectSections = createSelector(selectCodexState, (state) => state.sections);

export const selectVisibleSections = createSelector(selectSections, (sections) =>
    sections.filter((section) => section.hidden !== true)
);

export const selectSectionsLoading = createSelector(
    selectCodexState,
    (state) => state.sectionsStatus === ApiCallStatus.Pending || state.sectionsStatus === ApiCallStatus.Idle
);

// True only once a successful response has replaced the built-in defaults. Route guards should
// wait for this before deciding that a section ID is unknown.
export const selectSectionsResolved = createSelector(
    selectCodexState,
    (state) => state.sectionsStatus === ApiCallStatus.Success
);

export const selectSectionsError = createSelector(selectCodexState, (state) => state.sectionsError);

export const selectSectionsUpdatedAt = createSelector(selectCodexState, (state) => state.sectionsUpdatedAt);

export const selectSectionById = (sectionId: SectionId) =>
    createSelector(selectSections, (sections): ISectionDefinition | null => findSectionIn(sections, sectionId));

// The campaign home lands on the first visible section in the configured order.
export const selectDefaultSection = createSelector(selectVisibleSections, selectActiveSection, (sections, active) => {
    if (sections.some((section) => section.section === active)) {
        return active;
    }

    return sections[0]?.section ?? CodexSection.Npcs;
});

export const selectCanManageSections = createSelector(
    selectCodexState,
    selectActiveRole,
    (state, role) => !state.dmPreview && role === 'dm'
);

// Active players for combat and inventory. The server already hides DM-only entries from non-DM
// accounts, so the only local filter is the DM's player-view preview.
export const selectPartyEntries = createSelector(selectCodexState, (state) =>
    state.dmPreview ? state.party.filter((entry) => entry.visibility === EntryVisibility.Revealed) : state.party
);

export const selectPartyLoading = createSelector(
    selectCodexState,
    (state) => state.partyStatus === ApiCallStatus.Pending
);

export const selectFilters = createSelector(selectCodexState, (state) => state.filters);

export const selectError = createSelector(selectCodexState, (state) => state.error);

export const selectIndexLoading = createSelector(
    selectCodexState,
    (state) => state.indexStatus === ApiCallStatus.Pending
);

export const selectEntryLoading = createSelector(
    selectCodexState,
    (state) => state.openEntryStatus === ApiCallStatus.Pending
);

export const selectVisibleEntries = createSelector(selectCodexState, selectPlayerMode, (state, playerMode) =>
    playerMode ? state.entries.filter((entry) => entry.visibility === EntryVisibility.Revealed) : state.entries
);

// Global search never surfaces entries from hidden sections, for any role. DMs can still reach a
// hidden section from settings or a direct URL.
export const selectSearchableEntries = createSelector(
    selectVisibleEntries,
    selectVisibleSections,
    (entries, sections) => {
        const visible = new Set(sections.map((section) => section.section));
        return entries.filter((entry) => visible.has(entry.section));
    }
);

export const selectEntryTitles = createSelector(selectVisibleEntries, (entries) =>
    entries.reduce<Record<string, string>>((titles, entry) => ({ ...titles, [entry.id]: entry.title }), {})
);

export const selectPlayerEntries = createSelector(selectVisibleEntries, (entries) =>
    entries.filter((entry) => entry.section === CodexSection.Players)
);

// Retired characters are kept in the codex for reference but no longer take part in combat or hold
// party inventory, so the active-player lists exclude them.
export const selectActivePlayerEntries = createSelector(selectPlayerEntries, (entries) =>
    entries.filter((entry) => entry.status !== 'Retired')
);

export const selectSectionCounts = createSelector(selectVisibleEntries, (entries) =>
    entries.reduce<Record<string, number>>(
        (counts, entry) => ({ ...counts, [entry.section]: (counts[entry.section] ?? 0) + 1 }),
        {}
    )
);

export const selectSectionEntries = createSelector(
    selectVisibleEntries,
    selectActiveSection,
    selectFilters,
    (entries, section, filters): ICodexEntrySummary[] => {
        const filtered = entries
            .filter((entry) => entry.section === section)
            .filter((entry) => filters.status === null || entry.status === filters.status)
            .filter((entry) => filters.tags.length === 0 || filters.tags.every((tag) => entry.tags.includes(tag)))
            .filter((entry) => {
                const query = filters.query.trim().toLowerCase();
                return (
                    query === '' ||
                    entry.title.toLowerCase().includes(query) ||
                    entry.excerpt.toLowerCase().includes(query)
                );
            });

        return section === CodexSection.Story ? filtered.toSorted(compareStoryEntries) : filtered;
    }
);

export const selectSectionTags = createSelector(selectVisibleEntries, selectActiveSection, (entries, section) =>
    [...new Set(entries.filter((entry) => entry.section === section).flatMap((entry) => entry.tags))].toSorted()
);

export const selectRecentEntries = createSelector(selectCodexState, selectVisibleEntries, (state, entries) =>
    state.recentIds
        .filter((id) => entries.some((entry) => entry.id === id && entry.section === state.activeSection))
        .map((id) => entries.find((entry) => entry.id === id) as ICodexEntrySummary)
);

export const selectOpenEntry = createSelector(selectCodexState, (state) => state.openEntry);

export const selectReferencingEntries = createSelector(selectVisibleEntries, selectOpenEntry, (entries, openEntry) =>
    openEntry === null ? [] : entries.filter((entry) => entry.id !== openEntry.id && mentionsEntry(entry, openEntry))
);

export const selectReferencedEntries = createSelector(selectVisibleEntries, selectOpenEntry, (entries, openEntry) =>
    openEntry === null
        ? []
        : entries.filter((entry) => entry.id !== openEntry.id && isMentionedByEntry(openEntry, entry))
);
