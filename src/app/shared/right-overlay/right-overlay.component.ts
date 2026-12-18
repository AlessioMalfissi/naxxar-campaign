import { DOCUMENT } from '@angular/common';
import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    DestroyRef,
    ElementRef,
    inject,
    input,
    output,
    viewChild
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

@Component({
    selector: 'cdx-right-overlay',
    standalone: true,
    imports: [MatButtonModule, MatIconModule],
    templateUrl: './right-overlay.component.html',
    styleUrl: './right-overlay.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: {
        '(document:keydown.escape)': 'close()'
    }
})
export class RightOverlayComponent {
    private readonly document = inject(DOCUMENT);
    private readonly destroyRef = inject(DestroyRef);
    private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');
    private readonly previousFocus = this.document.activeElement as HTMLElement | null;

    readonly title = input.required<string>();
    readonly subtitle = input<string>('');
    readonly closed = output<void>();

    constructor() {
        const body = this.document.body;
        const previousOverflow = body.style.overflow;
        body.style.overflow = 'hidden';

        this.destroyRef.onDestroy(() => {
            body.style.overflow = previousOverflow;
            this.previousFocus?.focus();
        });

        afterNextRender(() => this.panel().nativeElement.focus());
    }

    protected close(): void {
        this.closed.emit();
    }
}
