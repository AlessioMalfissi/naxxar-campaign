import { TestBed } from '@angular/core/testing';
import { provideMockActions } from '@ngrx/effects/testing';
import { Action } from '@ngrx/store';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { Observable, of, ReplaySubject, throwError } from 'rxjs';

import { CodexSection, EntryVisibility } from '@core/models';
import { CodexApiService } from '@core/services/codex-api.service';
import { SectionsApiService } from '@core/services/sections-api.service';
import { buildEntry, buildSummary } from '@testing/entry.fixtures';
import * as CodexActions from './codex.actions';
import { CodexEffects } from './codex.effects';
import { selectCodexState } from './codex.selectors';
import { INITIAL_CODEX_STATE } from './codex.state';

describe('CodexEffects', () => {
    let actions$: ReplaySubject<Action>;
    let effects: CodexEffects;
    let store: MockStore;
    let codexApi: jest.Mocked<
        Pick<CodexApiService, 'loadIndex' | 'loadEntry' | 'saveEntry' | 'createEntry' | 'deleteEntry'>
    >;
    let sectionsApi: {
        loadSections: jest.Mock;
        createSection: jest.Mock;
        updateSection: jest.Mock;
        deleteSection: jest.Mock;
        reorderSections: jest.Mock;
        loadParty: jest.Mock;
    };

    const dispatched = <T>(source: Observable<T>): Promise<T> =>
        new Promise<T>((resolve) => source.subscribe((action) => resolve(action)));

    beforeEach(() => {
        // Arrange
        actions$ = new ReplaySubject<Action>(1);
        codexApi = {
            loadIndex: jest.fn(),
            loadEntry: jest.fn(),
            saveEntry: jest.fn(),
            createEntry: jest.fn(),
            deleteEntry: jest.fn()
        };
        sectionsApi = {
            loadSections: jest.fn(),
            createSection: jest.fn(),
            updateSection: jest.fn(),
            deleteSection: jest.fn(),
            reorderSections: jest.fn(),
            loadParty: jest.fn()
        };

        TestBed.configureTestingModule({
            providers: [
                CodexEffects,
                provideMockActions(() => actions$),
                provideMockStore({ initialState: {} }),
                { provide: CodexApiService, useValue: codexApi },
                { provide: SectionsApiService, useValue: sectionsApi }
            ]
        });

        effects = TestBed.inject(CodexEffects);
        store = TestBed.inject(MockStore);
        store.overrideSelector(selectCodexState, { ...INITIAL_CODEX_STATE, entries: [buildSummary()] });
    });

    it('should map a loaded index onto a success action', async () => {
        // Arrange
        const entries = [buildSummary()];
        codexApi.loadIndex.mockReturnValue(of(entries));
        actions$.next(CodexActions.loadIndex.request({}));

        // Act
        const result = await dispatched(effects.loadIndex$);

        // Assert
        expect(result).toEqual(CodexActions.loadIndex.success({ entries }));
    });

    it('should map an index error onto a failure action', async () => {
        // Arrange
        codexApi.loadIndex.mockReturnValue(throwError(() => new Error('offline')));
        actions$.next(CodexActions.loadIndex.request({}));

        // Act
        const result = await dispatched(effects.loadIndex$);

        // Assert
        expect(result.type).toBe(CodexActions.loadIndex.failure.type);
    });

    it('should load the entry that matches the requested id', async () => {
        // Arrange
        const entry = buildEntry();
        codexApi.loadEntry.mockReturnValue(of(entry));
        actions$.next(CodexActions.loadEntry.request({ id: entry.id }));

        // Act
        const result = await dispatched(effects.loadEntry$);

        // Assert
        expect(codexApi.loadEntry).toHaveBeenCalledWith({
            section: 'npcs',
            slug: 'vaelith-corrun',
            id: 'npcs:vaelith-corrun'
        });
        expect(result).toEqual(CodexActions.loadEntry.success({ entry }));
    });

    it('should load an entry that is not in the index yet', async () => {
        // Arrange
        const entry = buildEntry();
        store.overrideSelector(selectCodexState, { ...INITIAL_CODEX_STATE, entries: [] });
        codexApi.loadEntry.mockReturnValue(of(entry));
        actions$.next(CodexActions.loadEntry.request({ id: entry.id }));

        // Act
        const result = await dispatched(effects.loadEntry$);

        // Assert
        expect(result).toEqual(CodexActions.loadEntry.success({ entry }));
    });

    it('should fail when the requested id is malformed', async () => {
        // Arrange
        actions$.next(CodexActions.loadEntry.request({ id: 'nonsense' }));

        // Act
        const result = await dispatched(effects.loadEntry$);

        // Assert
        expect(result).toEqual(CodexActions.loadEntry.failure({ error: 'That entry no longer exists.' }));
    });

    it('should fail when the entry cannot be fetched', async () => {
        // Arrange
        codexApi.loadEntry.mockReturnValue(throwError(() => new Error('404')));
        actions$.next(CodexActions.loadEntry.request({ id: 'npcs:vaelith-corrun' }));

        // Act
        const result = await dispatched(effects.loadEntry$);

        // Assert
        expect(result).toEqual(CodexActions.loadEntry.failure({ error: "Couldn't load that entry. Retry." }));
    });

    it('should map a saved entry onto a success action', async () => {
        // Arrange
        const entry = buildEntry();
        codexApi.saveEntry.mockReturnValue(of(entry));
        actions$.next(CodexActions.saveEntry.request({ entry }));

        // Act
        const result = await dispatched(effects.saveEntry$);

        // Assert
        expect(result).toEqual(CodexActions.saveEntry.success({ entry }));
    });

    it('should surface the save error message', async () => {
        // Arrange
        codexApi.saveEntry.mockReturnValue(throwError(() => new Error('storage full')));
        actions$.next(CodexActions.saveEntry.request({ entry: buildEntry() }));

        // Act
        const result = await dispatched(effects.saveEntry$);

        // Assert
        expect(result).toEqual(CodexActions.saveEntry.failure({ error: 'storage full' }));
    });

    it('should request an entry to be created with the full payload', async () => {
        // Arrange
        const entry = buildEntry();
        codexApi.createEntry.mockReturnValue(of(entry));
        actions$.next(
            CodexActions.createEntry.request({
                section: CodexSection.Npcs,
                title: 'Vaelith Corrun',
                status: 'Alive',
                tags: ['merchant'],
                visibility: EntryVisibility.Dm,
                fields: { race: 'Elf' }
            })
        );

        // Act
        const result = await dispatched(effects.createEntry$);

        // Assert
        expect(codexApi.createEntry).toHaveBeenCalledWith(
            CodexSection.Npcs,
            'Vaelith Corrun',
            'Alive',
            ['merchant'],
            EntryVisibility.Dm,
            { race: 'Elf' }
        );
        expect(result).toEqual(CodexActions.createEntry.success({ entry }));
    });

    it('should surface the create error message', async () => {
        // Arrange
        codexApi.createEntry.mockReturnValue(throwError(() => new Error('taken')));
        actions$.next(
            CodexActions.createEntry.request({
                section: CodexSection.Npcs,
                title: 'Vaelith',
                status: 'Alive',
                tags: [],
                visibility: EntryVisibility.Dm,
                fields: {}
            })
        );

        // Act
        const result = await dispatched(effects.createEntry$);

        // Assert
        expect(result).toEqual(CodexActions.createEntry.failure({ error: 'taken' }));
    });

    it('should confirm a deletion', async () => {
        // Arrange
        codexApi.deleteEntry.mockReturnValue(of('npcs:vaelith-corrun'));
        actions$.next(CodexActions.deleteEntry.request({ id: 'npcs:vaelith-corrun' }));

        // Act
        const result = await dispatched(effects.deleteEntry$);

        // Assert
        expect(result).toEqual(CodexActions.deleteEntry.success({ id: 'npcs:vaelith-corrun' }));
    });

    it('should map a deletion error onto a failure action', async () => {
        // Arrange
        codexApi.deleteEntry.mockReturnValue(throwError(() => new Error('locked')));
        actions$.next(CodexActions.deleteEntry.request({ id: 'npcs:vaelith-corrun' }));

        // Act
        const result = await dispatched(effects.deleteEntry$);

        // Assert
        expect(result.type).toBe(CodexActions.deleteEntry.failure.type);
    });

    it('should load the campaign sections', async () => {
        // Arrange
        sectionsApi.loadSections.mockReturnValue(of({ sections: [], updatedAt: '2026-12-14T09:00:00.000Z' }));
        actions$.next(CodexActions.loadSections.request({}));

        // Act
        const result = await dispatched(effects.loadSections$);

        // Assert
        expect(result).toEqual(
            CodexActions.loadSections.success({ sections: [], updatedAt: '2026-12-14T09:00:00.000Z' })
        );
    });

    it('should map a section load error onto a failure action', async () => {
        // Arrange
        sectionsApi.loadSections.mockReturnValue(throwError(() => new Error('offline')));
        actions$.next(CodexActions.loadSections.request({}));

        // Act
        const result = await dispatched(effects.loadSections$);

        // Assert
        expect(result.type).toBe(CodexActions.loadSections.failure.type);
    });

    it('should create a custom section', async () => {
        // Arrange
        const draft = {
            label: 'Factions',
            icon: 'flag',
            statuses: [],
            fields: [],
            listColumns: [],
            supportsImage: false
        };
        sectionsApi.createSection.mockReturnValue(of({ sections: [], updatedAt: null }));
        actions$.next(CodexActions.createSection.request({ draft }));

        // Act
        const result = await dispatched(effects.createSection$);

        // Assert
        expect(sectionsApi.createSection).toHaveBeenCalledWith(draft);
        expect(result).toEqual(CodexActions.createSection.success({ sections: [], updatedAt: null }));
    });

    it('should surface the section create error message', async () => {
        // Arrange
        sectionsApi.createSection.mockReturnValue(throwError(() => new Error('Too many sections')));
        actions$.next(
            CodexActions.createSection.request({
                draft: {
                    label: 'Factions',
                    icon: 'flag',
                    statuses: [],
                    fields: [],
                    listColumns: [],
                    supportsImage: false
                }
            })
        );

        // Act
        const result = await dispatched(effects.createSection$);

        // Assert
        expect(result).toEqual(expect.objectContaining({ error: 'Too many sections' }));
    });

    it('should update a section', async () => {
        // Arrange
        sectionsApi.updateSection.mockReturnValue(of({ sections: [], updatedAt: null }));
        actions$.next(CodexActions.updateSection.request({ sectionId: 'factions', changes: { hidden: true } }));

        // Act
        const result = await dispatched(effects.updateSection$);

        // Assert
        expect(sectionsApi.updateSection).toHaveBeenCalledWith('factions', { hidden: true });
        expect(result.type).toBe(CodexActions.updateSection.success.type);
    });

    it('should map a section update error onto a failure action', async () => {
        // Arrange
        sectionsApi.updateSection.mockReturnValue(throwError(() => new Error('locked')));
        actions$.next(CodexActions.updateSection.request({ sectionId: 'npcs', changes: { hidden: true } }));

        // Act
        const result = await dispatched(effects.updateSection$);

        // Assert
        expect(result.type).toBe(CodexActions.updateSection.failure.type);
    });

    it('should delete a section and report the removed entries', async () => {
        // Arrange
        sectionsApi.deleteSection.mockReturnValue(of({ sections: [], deletedEntries: 4, updatedAt: null }));
        actions$.next(CodexActions.deleteSection.request({ sectionId: 'factions', force: true }));

        // Act
        const result = await dispatched(effects.deleteSection$);

        // Assert
        expect(sectionsApi.deleteSection).toHaveBeenCalledWith('factions', true);
        expect(result).toEqual(
            CodexActions.deleteSection.success({
                sectionId: 'factions',
                sections: [],
                deletedEntries: 4,
                updatedAt: null
            })
        );
    });

    it('should map a section delete error onto a failure action', async () => {
        // Arrange
        sectionsApi.deleteSection.mockReturnValue(throwError(() => new Error('has entries')));
        actions$.next(CodexActions.deleteSection.request({ sectionId: 'factions' }));

        // Act
        const result = await dispatched(effects.deleteSection$);

        // Assert
        expect(result).toEqual(expect.objectContaining({ error: 'has entries' }));
    });

    it('should reorder the sections', async () => {
        // Arrange
        sectionsApi.reorderSections.mockReturnValue(of({ sections: [], updatedAt: null }));
        actions$.next(CodexActions.reorderSections.request({ order: ['story', 'npcs'] }));

        // Act
        const result = await dispatched(effects.reorderSections$);

        // Assert
        expect(sectionsApi.reorderSections).toHaveBeenCalledWith(['story', 'npcs']);
        expect(result.type).toBe(CodexActions.reorderSections.success.type);
    });

    it('should map a reorder error onto a failure action', async () => {
        // Arrange
        sectionsApi.reorderSections.mockReturnValue(throwError(() => new Error('order')));
        actions$.next(CodexActions.reorderSections.request({ order: ['story'] }));

        // Act
        const result = await dispatched(effects.reorderSections$);

        // Assert
        expect(result.type).toBe(CodexActions.reorderSections.failure.type);
    });

    it('should load the party independently of the players section', async () => {
        // Arrange
        sectionsApi.loadParty.mockReturnValue(of([buildSummary()]));
        actions$.next(CodexActions.loadParty.request({}));

        // Act
        const result = await dispatched(effects.loadParty$);

        // Assert
        expect(result).toEqual(CodexActions.loadParty.success({ party: [buildSummary()] }));
    });

    it('should map a party error onto a failure action', async () => {
        // Arrange
        sectionsApi.loadParty.mockReturnValue(throwError(() => new Error('offline')));
        actions$.next(CodexActions.loadParty.request({}));

        // Act
        const result = await dispatched(effects.loadParty$);

        // Assert
        expect(result.type).toBe(CodexActions.loadParty.failure.type);
    });
});
