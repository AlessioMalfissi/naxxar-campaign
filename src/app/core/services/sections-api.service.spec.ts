import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { DEFAULT_SECTION_DEFINITIONS, ISectionDraft } from '@core/models';
import { buildSummary } from '@testing/entry.fixtures';
import { CampaignContextService } from './campaign-context.service';
import { SectionsApiService } from './sections-api.service';

const DRAFT: ISectionDraft = {
    label: 'Factions',
    icon: 'flag',
    statuses: ['Active'],
    fields: [{ key: 'goal', label: 'Goal', kind: 'text' }],
    listColumns: ['goal'],
    supportsImage: false
};

describe('SectionsApiService', () => {
    let service: SectionsApiService;
    let httpMock: HttpTestingController;

    beforeEach(() => {
        // Arrange
        TestBed.configureTestingModule({
            providers: [
                provideHttpClient(),
                provideHttpClientTesting(),
                {
                    provide: CampaignContextService,
                    useValue: { baseUrl: () => '/api/campaigns/naxxar' }
                }
            ]
        });
        service = TestBed.inject(SectionsApiService);
        httpMock = TestBed.inject(HttpTestingController);
    });

    afterEach(() => {
        httpMock.verify();
    });

    it('should load the merged section list and default the timestamp to null', () => {
        // Arrange
        let sections = null as typeof DEFAULT_SECTION_DEFINITIONS | null;
        let updatedAt: string | null = 'unset';
        service.loadSections().subscribe((response) => {
            sections = response.sections;
            updatedAt = response.updatedAt;
        });

        // Act
        httpMock.expectOne('/api/campaigns/naxxar/sections').flush({ sections: [...DEFAULT_SECTION_DEFINITIONS] });

        // Assert
        expect(sections?.length).toBe(DEFAULT_SECTION_DEFINITIONS.length);
        expect(updatedAt).toBeNull();
    });

    it('should post a new custom section', () => {
        // Arrange
        service.createSection(DRAFT).subscribe();

        // Act
        const request = httpMock.expectOne('/api/campaigns/naxxar/sections');

        // Assert
        expect(request.request.method).toBe('POST');
        expect(request.request.body).toEqual(DRAFT);
        request.flush({ sections: [], updatedAt: '2026-12-14T09:00:00.000Z' });
    });

    it('should patch an existing section and escape its id', () => {
        // Arrange
        service.updateSection('custom section', { hidden: true }).subscribe();

        // Act
        const request = httpMock.expectOne('/api/campaigns/naxxar/sections/custom%20section');

        // Assert
        expect(request.request.method).toBe('PATCH');
        expect(request.request.body).toEqual({ hidden: true });
        request.flush({ sections: [], updatedAt: null });
    });

    it('should delete a section with the force flag when entries must be removed', () => {
        // Arrange
        let deletedEntries = 0;
        service.deleteSection('factions', true).subscribe((response) => {
            deletedEntries = response.deletedEntries;
        });

        // Act
        const request = httpMock.expectOne('/api/campaigns/naxxar/sections/factions?force=true');

        // Assert
        expect(request.request.method).toBe('DELETE');
        request.flush({ sections: [], deletedEntries: 3, updatedAt: null });
        expect(deletedEntries).toBe(3);
    });

    it('should delete a section without the force flag by default', () => {
        // Arrange
        service.deleteSection('factions').subscribe();

        // Act
        const request = httpMock.expectOne('/api/campaigns/naxxar/sections/factions');

        // Assert
        expect(request.request.url).toBe('/api/campaigns/naxxar/sections/factions');
        request.flush({ sections: [], deletedEntries: 0, updatedAt: null });
    });

    it('should put the full order when reordering', () => {
        // Arrange
        service.reorderSections(['story', 'npcs']).subscribe();

        // Act
        const request = httpMock.expectOne('/api/campaigns/naxxar/sections/order');

        // Assert
        expect(request.request.method).toBe('PUT');
        expect(request.request.body).toEqual({ order: ['story', 'npcs'] });
        request.flush({ sections: [], updatedAt: null });
    });

    it('should map the party payload onto entry summaries', () => {
        // Arrange
        let party: ReturnType<typeof buildSummary>[] = [];
        service.loadParty().subscribe((entries) => {
            party = entries;
        });

        // Act
        httpMock.expectOne('/api/campaigns/naxxar/party').flush({ party: [buildSummary()] });

        // Assert
        expect(party.length).toBe(1);
        expect(party[0].id).toBe('npcs:vaelith-corrun');
    });

    it('should keep the server error message on a failed request', () => {
        // Arrange
        const messages: string[] = [];
        service.loadSections().subscribe({ error: (error: Error) => messages.push(error.message) });

        // Act
        httpMock
            .expectOne('/api/campaigns/naxxar/sections')
            .flush({ error: 'Not the DM' }, { status: 403, statusText: 'Forbidden' });

        // Assert
        expect(messages).toEqual(['Not the DM']);
    });

    it('should fall back to a friendly message when the server sends no error body', () => {
        // Arrange
        const messages: string[] = [];
        service.createSection(DRAFT).subscribe({ error: (error: Error) => messages.push(error.message) });

        // Act
        httpMock.expectOne('/api/campaigns/naxxar/sections').flush(null, { status: 500, statusText: 'Server Error' });

        // Assert
        expect(messages).toEqual(["Couldn't create the section. Retry."]);
    });
});
