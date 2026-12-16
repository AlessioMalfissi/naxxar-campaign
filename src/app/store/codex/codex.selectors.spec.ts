import { ApiCallStatus, CodexSection, DEFAULT_SECTION_DEFINITIONS, EntryVisibility } from '@core/models';
import { buildEntry, buildSummary } from '@testing/entry.fixtures';
import {
    selectActivePlayerEntries,
    selectActiveSection,
    selectCanEditCampaignContent,
    selectCanEditEntries,
    selectCanManageSections,
    selectDefaultSection,
    selectEntryLoading,
    selectEntryTitles,
    selectError,
    selectFilters,
    selectHelpOpen,
    selectIndexLoading,
    selectOpenEntry,
    selectPartyEntries,
    selectPartyLoading,
    selectPlayerEntries,
    selectPlayerMode,
    selectRecentEntries,
    selectReferencedEntries,
    selectReferencingEntries,
    selectSearchableEntries,
    selectSectionById,
    selectSectionCounts,
    selectSectionEntries,
    selectSections,
    selectSectionsError,
    selectSectionsLoading,
    selectSectionsResolved,
    selectSectionsUpdatedAt,
    selectSectionTags,
    selectSidebarCollapsed,
    selectVisibleEntries,
    selectVisibleSections
} from './codex.selectors';
import { ICodexState, INITIAL_CODEX_STATE } from './codex.state';

const REVEALED = buildSummary();
const HIDDEN = buildSummary({
    id: 'npcs:mother-ilsabeth',
    slug: 'mother-ilsabeth',
    title: 'Mother Ilsabeth',
    status: 'Unknown',
    tags: ['ashen-choir'],
    visibility: EntryVisibility.Dm,
    excerpt: 'Terrifies Vaelith Corrun.'
});
const OTHER_SECTION = buildSummary({
    id: 'places:ashfall-city',
    section: CodexSection.Places,
    slug: 'ashfall-city',
    title: 'Ashfall city',
    tags: ['capital']
});

const buildState = (overrides: Partial<ICodexState> = {}): ICodexState => ({
    ...INITIAL_CODEX_STATE,
    entries: [REVEALED, HIDDEN, OTHER_SECTION],
    ...overrides
});

describe('codexSelectors', () => {
    it('should expose the simple slices of state', () => {
        // Arrange
        const state = buildState({
            dmPreview: true,
            sidebarCollapsed: true,
            helpOpen: true,
            error: 'offline',
            filters: { status: 'Alive', tags: [], query: '' }
        });

        // Act
        const projected = {
            playerMode: selectPlayerMode.projector(state, 'dm'),
            collapsed: selectSidebarCollapsed.projector(state),
            helpOpen: selectHelpOpen.projector(state),
            section: selectActiveSection.projector(state),
            filters: selectFilters.projector(state),
            error: selectError.projector(state)
        };

        // Assert
        expect(projected.playerMode).toBe(true);
        expect(projected.collapsed).toBe(true);
        expect(projected.helpOpen).toBe(true);
        expect(projected.section).toBe(CodexSection.Npcs);
        expect(projected.filters.status).toBe('Alive');
        expect(projected.error).toBe('offline');
    });

    it('should report loading while a call is pending', () => {
        // Arrange
        const state = buildState({
            indexStatus: ApiCallStatus.Pending,
            openEntryStatus: ApiCallStatus.Pending
        });

        // Act
        const indexLoading = selectIndexLoading.projector(state);
        const entryLoading = selectEntryLoading.projector(state);

        // Assert
        expect(indexLoading).toBe(true);
        expect(entryLoading).toBe(true);
    });

    it('should derive player mode from the role and the DM preview toggle', () => {
        const state = buildState({ dmPreview: false });

        expect(selectPlayerMode.projector(state, 'player')).toBe(true);
        expect(selectPlayerMode.projector(state, 'player-plus')).toBe(true);
        expect(selectPlayerMode.projector({ ...state, dmPreview: true }, 'dm')).toBe(true);
        expect(selectPlayerMode.projector(state, 'dm')).toBe(false);
        expect(selectPlayerMode.projector(state, null)).toBe(false);
    });

    it('should allow campaign content editing for DMs and Player+ accounts but not while previewing', () => {
        const state = buildState({ dmPreview: false });

        expect(selectCanEditCampaignContent.projector(state, 'dm')).toBe(true);
        expect(selectCanEditCampaignContent.projector(state, 'player-plus')).toBe(true);
        expect(selectCanEditCampaignContent.projector(state, 'player')).toBe(false);
        expect(selectCanEditCampaignContent.projector({ ...state, dmPreview: true }, 'dm')).toBe(false);
        expect(selectCanEditCampaignContent.projector(state, null)).toBe(false);
    });

    it('should use the same permission for entry editing and the wider Player+ content permissions', () => {
        const state = buildState({ dmPreview: false });

        expect(selectCanEditEntries).toBe(selectCanEditCampaignContent);
        expect(selectCanEditEntries.projector(state, 'player-plus')).toBe(true);
    });

    it('should hide DM-only entries in player mode', () => {
        // Arrange
        const state = buildState({ dmPreview: true });

        // Act
        const entries = selectVisibleEntries.projector(state, true);

        // Assert
        expect(entries.length).toBe(2);
        expect(entries.some((entry) => entry.id === HIDDEN.id)).toBe(false);
    });

    it('should map ids to titles', () => {
        // Arrange
        const entries = [REVEALED, OTHER_SECTION];

        // Act
        const titles = selectEntryTitles.projector(entries);

        // Assert
        expect(titles['npcs:vaelith-corrun']).toBe('Vaelith Corrun');
    });

    it('should count entries per section', () => {
        // Arrange
        const entries = [REVEALED, HIDDEN, OTHER_SECTION];

        // Act
        const counts = selectSectionCounts.projector(entries);

        // Assert
        expect(counts[CodexSection.Npcs]).toBe(2);
        expect(counts[CodexSection.Places]).toBe(1);
    });

    it('should filter section entries by status, tags and query', () => {
        // Arrange
        const entries = [REVEALED, HIDDEN, OTHER_SECTION];

        // Act
        const byStatus = selectSectionEntries.projector(entries, CodexSection.Npcs, {
            status: 'Alive',
            tags: [],
            query: ''
        });
        const byTag = selectSectionEntries.projector(entries, CodexSection.Npcs, {
            status: null,
            tags: ['ashen-choir'],
            query: ''
        });
        const byQuery = selectSectionEntries.projector(entries, CodexSection.Npcs, {
            status: null,
            tags: [],
            query: ' ledger '
        });

        // Assert
        expect(byStatus.length).toBe(1);
        expect(byTag[0].id).toBe(HIDDEN.id);
        expect(byQuery[0].id).toBe(REVEALED.id);
    });

    it('should order Story entries by real date, latest first', () => {
        // Arrange
        const latest = buildSummary({
            id: 'story:session-15',
            section: CodexSection.Story,
            slug: 'session-15',
            title: 'Session 15',
            fields: { realDate: '2026-09-02' }
        });
        const middle = buildSummary({
            id: 'story:session-14',
            section: CodexSection.Story,
            slug: 'session-14',
            title: 'Session 14',
            fields: { realDate: '1/9/2026' }
        });
        const oldest = buildSummary({
            id: 'story:session-13',
            section: CodexSection.Story,
            slug: 'session-13',
            title: 'Session 13',
            fields: { realDate: '2026-08-25' }
        });
        const undated = buildSummary({
            id: 'story:session-undated',
            section: CodexSection.Story,
            slug: 'session-undated',
            title: 'Session undated',
            fields: {}
        });
        const entries = [oldest, undated, latest, middle];

        // Act
        const storyEntries = selectSectionEntries.projector(entries, CodexSection.Story, {
            status: null,
            tags: [],
            query: ''
        });

        // Assert
        expect(storyEntries.map((entry) => entry.id)).toEqual([
            'story:session-15',
            'story:session-14',
            'story:session-13',
            'story:session-undated'
        ]);
    });

    it('should list only players-section entries', () => {
        // Arrange
        const player = buildSummary({
            id: 'players:tessaly-oakhand',
            section: CodexSection.Players,
            slug: 'tessaly-oakhand',
            title: 'Tessaly Oakhand'
        });
        const entries = [REVEALED, player, OTHER_SECTION];

        // Act
        const players = selectPlayerEntries.projector(entries);

        // Assert
        expect(players.length).toBe(1);
        expect(players[0].id).toBe('players:tessaly-oakhand');
    });

    it('should exclude retired players from the active player list', () => {
        // Arrange
        const active = buildSummary({
            id: 'players:tessaly-oakhand',
            section: CodexSection.Players,
            slug: 'tessaly-oakhand',
            title: 'Tessaly Oakhand',
            status: 'Active'
        });
        const retired = buildSummary({
            id: 'players:old-hero',
            section: CodexSection.Players,
            slug: 'old-hero',
            title: 'Old Hero',
            status: 'Retired'
        });

        // Act
        const players = selectActivePlayerEntries.projector(
            selectPlayerEntries.projector([active, retired, OTHER_SECTION])
        );

        // Assert
        expect(players.map((player) => player.id)).toEqual(['players:tessaly-oakhand']);
    });

    it('should list the sorted unique tags of the active section', () => {
        // Arrange
        const entries = [REVEALED, HIDDEN, OTHER_SECTION];

        // Act
        const tags = selectSectionTags.projector(entries, CodexSection.Npcs);

        // Assert
        expect(tags).toEqual(['ally', 'ashen-choir', 'silver-ledger']);
    });

    it('should resolve recent entries of the active section only', () => {
        // Arrange
        const state = buildState({ recentIds: ['places:ashfall-city', 'npcs:vaelith-corrun'] });

        // Act
        const recent = selectRecentEntries.projector(state, [REVEALED, HIDDEN, OTHER_SECTION]);

        // Assert
        expect(recent.length).toBe(1);
        expect(recent[0].id).toBe('npcs:vaelith-corrun');
    });

    it('should list entries whose excerpt mentions the open entry', () => {
        // Arrange
        const openEntry = buildEntry();

        // Act
        const referencing = selectReferencingEntries.projector([REVEALED, HIDDEN], openEntry);

        // Assert
        expect(referencing.length).toBe(1);
        expect(referencing[0].id).toBe(HIDDEN.id);
    });

    it('should list entries whose title mentions the open entry', () => {
        // Arrange
        const openEntry = buildEntry();
        const titled = buildSummary({
            id: 'places:vaelith-corrun-manor',
            section: CodexSection.Places,
            slug: 'vaelith-corrun-manor',
            title: "Vaelith Corrun's manor",
            excerpt: ''
        });

        // Act
        const referencing = selectReferencingEntries.projector([REVEALED, titled], openEntry);

        // Assert
        expect(referencing.map((entry) => entry.id)).toEqual([titled.id]);
    });

    it('should list entries whose tags mention the open entry', () => {
        // Arrange
        const openEntry = buildEntry();
        const tagged = buildSummary({
            id: 'organizations:silver-ledger',
            section: CodexSection.Organizations,
            slug: 'silver-ledger',
            title: 'Silver ledger',
            excerpt: '',
            tags: ['Vaelith Corrun']
        });

        // Act
        const referencing = selectReferencingEntries.projector([REVEALED, tagged], openEntry);

        // Assert
        expect(referencing.map((entry) => entry.id)).toEqual([tagged.id]);
    });

    it('should list entries with a reference field pointing at the open entry', () => {
        // Arrange
        const openEntry = buildEntry();
        const linked = buildSummary({
            id: 'organizations:silver-ledger',
            section: CodexSection.Organizations,
            slug: 'silver-ledger',
            title: 'Silver ledger',
            excerpt: '',
            fields: { leader: openEntry.id }
        });

        // Act
        const referencing = selectReferencingEntries.projector([REVEALED, linked], openEntry);

        // Assert
        expect(referencing.map((entry) => entry.id)).toEqual([linked.id]);
    });

    it('should return no references when nothing is open', () => {
        // Arrange
        const state = buildState();

        // Act
        const openEntry = selectOpenEntry.projector(state);
        const referencing = selectReferencingEntries.projector([REVEALED], openEntry);

        // Assert
        expect(openEntry === null).toBe(true);
        expect(referencing.length).toBe(0);
    });

    it('should list entries whose title the open entry title mentions', () => {
        // Arrange
        const openEntry = buildEntry({ id: 'places:vaelith-corrun-manor', title: "Vaelith Corrun's manor" });

        // Act
        const referenced = selectReferencedEntries.projector([REVEALED], openEntry);

        // Assert
        expect(referenced.map((entry) => entry.id)).toEqual([REVEALED.id]);
    });

    it('should list entries mentioned in the open entry body', () => {
        // Arrange
        const openEntry = buildEntry({ body: 'Owes a favour to the Silver ledger.' });
        const mentioned = buildSummary({
            id: 'organizations:silver-ledger',
            section: CodexSection.Organizations,
            slug: 'silver-ledger',
            title: 'Silver ledger',
            excerpt: ''
        });

        // Act
        const referenced = selectReferencedEntries.projector([mentioned], openEntry);

        // Assert
        expect(referenced.map((entry) => entry.id)).toEqual([mentioned.id]);
    });

    it('should list entries mentioned in the open entry tags', () => {
        // Arrange
        const openEntry = buildEntry({ tags: ['Silver ledger'] });
        const mentioned = buildSummary({
            id: 'organizations:silver-ledger',
            section: CodexSection.Organizations,
            slug: 'silver-ledger',
            title: 'Silver ledger',
            excerpt: ''
        });

        // Act
        const referenced = selectReferencedEntries.projector([mentioned], openEntry);

        // Assert
        expect(referenced.map((entry) => entry.id)).toEqual([mentioned.id]);
    });

    it('should list entries pointed at by a reference field on the open entry', () => {
        // Arrange
        const mentioned = buildSummary({
            id: 'organizations:silver-ledger',
            section: CodexSection.Organizations,
            slug: 'silver-ledger',
            title: 'Silver ledger',
            excerpt: ''
        });
        const openEntry = buildEntry({ fields: { affiliation: mentioned.id } });

        // Act
        const referenced = selectReferencedEntries.projector([mentioned], openEntry);

        // Assert
        expect(referenced.map((entry) => entry.id)).toEqual([mentioned.id]);
    });

    it('should not reference the open entry itself', () => {
        // Arrange
        const openEntry = buildEntry();

        // Act
        const referenced = selectReferencedEntries.projector([REVEALED], openEntry);

        // Assert
        expect(referenced.length).toBe(0);
    });

    it('should return no referenced entries when nothing is open', () => {
        // Arrange
        const state = buildState();

        // Act
        const openEntry = selectOpenEntry.projector(state);
        const referenced = selectReferencedEntries.projector([REVEALED], openEntry);

        // Assert
        expect(openEntry === null).toBe(true);
        expect(referenced.length).toBe(0);
    });

    it('should expose only the visible sections in configured order', () => {
        // Arrange
        const sections = DEFAULT_SECTION_DEFINITIONS.map((section) => ({
            ...section,
            hidden: section.section === CodexSection.Places
        }));

        // Act
        const visible = selectVisibleSections.projector(sections);

        // Assert
        expect(visible.some((section) => section.section === CodexSection.Places)).toBe(false);
        expect(visible[0].section).toBe(CodexSection.Npcs);
    });

    it('should find a section by id', () => {
        // Arrange
        const sections = [...DEFAULT_SECTION_DEFINITIONS];

        // Act
        const found = selectSectionById(CodexSection.Story).projector(sections);

        // Assert
        expect(found?.label).toBe('Story so far');
        expect(selectSectionById('unknown').projector(sections)).toBeNull();
    });

    it('should land on the first visible section', () => {
        // Arrange
        const sections = DEFAULT_SECTION_DEFINITIONS.filter((section) => section.section !== CodexSection.Npcs);

        // Act / Assert
        expect(selectDefaultSection.projector(sections)).toBe(CodexSection.Players);
        expect(selectDefaultSection.projector([])).toBe(CodexSection.Npcs);
    });

    it('should track section list status', () => {
        // Arrange
        const state = buildState({
            sectionsStatus: ApiCallStatus.Success,
            sectionsError: null,
            sectionsUpdatedAt: '2026-12-14T09:00:00.000Z'
        });

        // Act / Assert
        expect(selectSections.projector(state)).toEqual(state.sections);
        expect(selectSectionsLoading.projector({ ...state, sectionsStatus: ApiCallStatus.Pending })).toBe(true);
        expect(selectSectionsLoading.projector({ ...state, sectionsStatus: ApiCallStatus.Idle })).toBe(true);
        expect(selectSectionsLoading.projector(state)).toBe(false);
        expect(selectSectionsResolved.projector(state)).toBe(true);
        expect(selectSectionsResolved.projector({ ...state, sectionsStatus: ApiCallStatus.Failed })).toBe(true);
        expect(selectSectionsResolved.projector({ ...state, sectionsStatus: ApiCallStatus.Idle })).toBe(false);
        expect(selectSectionsError.projector(state)).toBeNull();
        expect(selectSectionsUpdatedAt.projector(state)).toBe('2026-12-14T09:00:00.000Z');
    });

    it('should let only a DM manage sections and not while previewing', () => {
        // Arrange
        const state = buildState({ dmPreview: false });

        // Act / Assert
        expect(selectCanManageSections.projector(state, 'dm')).toBe(true);
        expect(selectCanManageSections.projector({ ...state, dmPreview: true }, 'dm')).toBe(false);
        expect(selectCanManageSections.projector(state, 'player-plus')).toBe(false);
        expect(selectCanManageSections.projector(state, null)).toBe(false);
    });

    it('should exclude entries from hidden sections in global search for every role', () => {
        // Arrange
        const sections = DEFAULT_SECTION_DEFINITIONS.map((section) => ({
            ...section,
            hidden: section.section === CodexSection.Places
        }));

        // Act
        const searchable = selectSearchableEntries.projector(
            [REVEALED, OTHER_SECTION],
            sections.filter((section) => section.hidden !== true)
        );

        // Assert
        expect(searchable.map((entry) => entry.id)).toEqual([REVEALED.id]);
    });

    it('should keep the party list independent of the players section while filtering preview mode', () => {
        // Arrange
        const player = buildSummary({
            id: 'players:tessaly-oakhand',
            section: CodexSection.Players,
            slug: 'tessaly-oakhand',
            title: 'Tessaly Oakhand'
        });
        const state = buildState({ party: [player, HIDDEN], partyStatus: ApiCallStatus.Pending });

        // Act
        const full = selectPartyEntries.projector(state);
        const preview = selectPartyEntries.projector({ ...state, dmPreview: true });

        // Assert
        expect(full.length).toBe(2);
        expect(preview).toEqual([player]);
        expect(selectPartyLoading.projector(state)).toBe(true);
        expect(selectPartyLoading.projector({ ...state, partyStatus: ApiCallStatus.Success })).toBe(false);
    });
});
