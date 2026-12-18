import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { RightOverlayComponent } from './right-overlay.component';

@Component({
    selector: 'cdx-right-overlay-host',
    standalone: true,
    imports: [RightOverlayComponent],
    template: `
        <cdx-right-overlay title="Inspect row" subtitle="Row details" (closed)="onClosed()">
            <p class="projected-body">Projected body</p>
            <button cdxRightOverlayActions type="button" class="projected-action">Act</button>
        </cdx-right-overlay>
    `
})
class RightOverlayHostComponent {
    closedCount = 0;

    onClosed(): void {
        this.closedCount += 1;
    }
}

describe('RightOverlayComponent', () => {
    let fixture: ComponentFixture<RightOverlayHostComponent>;
    let host: RightOverlayHostComponent;

    const element = <T extends HTMLElement = HTMLElement>(selector: string): T | null =>
        fixture.nativeElement.querySelector(selector) as T | null;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [RightOverlayHostComponent]
        }).compileComponents();

        fixture = TestBed.createComponent(RightOverlayHostComponent);
        host = fixture.componentInstance;
        fixture.detectChanges();
    });

    afterEach(() => {
        fixture.destroy();
        document.body.style.overflow = '';
    });

    it('should render a labelled modal dialog with its header and projected content', () => {
        // Arrange
        const panel = element('.cdx-right-overlay-panel');

        // Assert
        expect(panel?.getAttribute('role')).toBe('dialog');
        expect(panel?.getAttribute('aria-modal')).toBe('true');
        expect(panel?.getAttribute('aria-label')).toBe('Inspect row');
        expect(element('.cdx-right-overlay-title')?.textContent?.trim()).toBe('Inspect row');
        expect(element('.cdx-right-overlay-subtitle')?.textContent?.trim()).toBe('Row details');
        expect(element('.projected-body')?.textContent?.trim()).toBe('Projected body');
        expect(element('.projected-action')?.textContent?.trim()).toBe('Act');
    });

    it('should emit closed when the close button is clicked', () => {
        // Act
        element('.cdx-right-overlay-close')?.click();

        // Assert
        expect(host.closedCount).toBe(1);
    });

    it('should emit closed when the backdrop is clicked', () => {
        // Act
        element('.cdx-right-overlay-backdrop')?.click();

        // Assert
        expect(host.closedCount).toBe(1);
    });

    it('should emit closed when Escape is pressed', () => {
        // Act
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

        // Assert
        expect(host.closedCount).toBe(1);
    });

    it('should lock body scroll while open and restore it when destroyed', () => {
        // Arrange
        document.body.style.overflow = 'auto';

        // Act
        const second = TestBed.createComponent(RightOverlayHostComponent);
        second.detectChanges();

        // Assert
        expect(document.body.style.overflow).toBe('hidden');

        // Act
        second.destroy();

        // Assert
        expect(document.body.style.overflow).toBe('auto');
    });

    it('should focus the panel on render', () => {
        // Assert
        expect(document.activeElement).toBe(element('.cdx-right-overlay-panel'));
    });
});
