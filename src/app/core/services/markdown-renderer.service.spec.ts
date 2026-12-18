import { TestBed } from '@angular/core/testing';

import { MarkdownRendererService } from './markdown-renderer.service';

describe('MarkdownRendererService', () => {
    let service: MarkdownRendererService;

    beforeEach(() => {
        // Arrange
        TestBed.configureTestingModule({ providers: [MarkdownRendererService] });
        service = TestBed.inject(MarkdownRendererService);
    });

    it('should render headings, emphasis and lists', () => {
        // Arrange
        const markdown = '# Who he is\n\nBroker of **debts** and *memory*.\n\n- First\n- Second';

        // Act
        const html = service.render(markdown);

        // Assert
        expect(html.includes('<h1 class="codex-h1">Who he is</h1>')).toBe(true);
        expect(html.includes('<strong>debts</strong>')).toBe(true);
        expect(html.includes('<em>memory</em>')).toBe(true);
        expect(html.includes('<li>First</li>')).toBe(true);
    });

    it('should resolve entity links to titles', () => {
        // Arrange
        const markdown = 'Terrified of [[npcs:mother-ilsabeth]]';
        const titles = { 'npcs:mother-ilsabeth': 'Mother Ilsabeth' };

        // Act
        const html = service.render(markdown, { titles });

        // Assert
        expect(html.includes('data-entry-id="npcs:mother-ilsabeth"')).toBe(true);
        expect(html.includes('Mother Ilsabeth')).toBe(true);
    });

    it('should link entity references to the active campaign', () => {
        // Arrange
        const markdown = 'Terrified of [[npcs:mother-ilsabeth]]';

        // Act
        const html = service.render(markdown, { campaignSlug: 'naxxar' });

        // Assert
        expect(html.includes('href="/campaigns/naxxar/npcs/mother-ilsabeth"')).toBe(true);
        expect(html.includes('<a class="codex-entity-link"')).toBe(true);
    });

    it('should render a link to a hidden section as plain text', () => {
        // Arrange
        const markdown = 'Terrified of [[npcs:mother-ilsabeth]]';

        // Act
        const html = service.render(markdown, { campaignSlug: 'naxxar', visibleSectionIds: ['places'] });

        // Assert
        expect(html.includes('href=')).toBe(false);
        expect(html.includes('<span class="codex-entity-link"')).toBe(true);
    });

    it('should render inline entity references for entry fields', () => {
        // Arrange
        const text = 'Seen in [[places:ashfall-city]]';

        // Act
        const html = service.renderInline(text, { campaignSlug: 'naxxar' });

        // Assert
        expect(html.includes('href="/campaigns/naxxar/places/ashfall-city"')).toBe(true);
        expect(html.includes('ashfall city')).toBe(true);
    });

    it('should hide dm blocks when dm blocks are disabled', () => {
        // Arrange
        const markdown = 'Public line\n\n:::dm\nSecret line\n:::';

        // Act
        const html = service.render(markdown, { showDmBlocks: false });

        // Assert
        expect(html.includes('Public line')).toBe(true);
        expect(html.includes('Secret line')).toBe(false);
    });

    it('should escape raw html instead of rendering it', () => {
        // Arrange
        const markdown = 'Careful <script>alert(1)</script>';

        // Act
        const html = service.render(markdown);

        // Assert
        expect(html.includes('<script>')).toBe(false);
        expect(html.includes('&lt;script&gt;')).toBe(true);
    });

    it('should render pipe tables', () => {
        // Arrange
        const markdown = '| District | Standing |\n| --- | --- |\n| Cinderrow | Watched |';

        // Act
        const html = service.render(markdown);

        // Assert
        expect(html.includes('<table class="codex-table">')).toBe(true);
        expect(html.includes('<td>Cinderrow</td>')).toBe(true);
    });

    it('should wrap pipe tables in a horizontal scroll container for narrow screens', () => {
        // Arrange
        const markdown = '| District | Standing |\n| --- | --- |\n| Cinderrow | Watched |';

        // Act
        const html = service.render(markdown);

        // Assert
        expect(html.includes('<div class="codex-table-scroll"><table class="codex-table">')).toBe(true);
        expect(html.includes('</table></div>')).toBe(true);
    });
});
