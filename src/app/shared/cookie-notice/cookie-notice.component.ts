import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

const STORAGE_KEY = 'lore-codex.cookie-notice.v1';

@Component({
    selector: 'cdx-cookie-notice',
    standalone: true,
    imports: [RouterLink],
    template: `
        @if (visible()) {
            <aside class="cdx-cookie-notice" role="status" aria-live="polite">
                <p class="cdx-cookie-text">
                    Lore Codex uses one essential cookie to keep you signed in. No analytics or advertising cookies are
                    used.
                    <a routerLink="/privacy" class="cdx-cookie-link">Privacy &amp; cookies</a>
                </p>
                <button type="button" class="cdx-cookie-dismiss" (click)="dismiss()">Got it</button>
            </aside>
        }
    `,
    styles: `
        .cdx-cookie-notice {
            position: fixed;
            right: 20px;
            bottom: 20px;
            z-index: 1000;
            box-sizing: border-box;
            display: flex;
            align-items: flex-start;
            gap: 14px;
            width: min(430px, calc(100vw - 32px));
            padding: 14px 16px;
            border: 1px solid var(--cdx-border-strong);
            border-radius: 12px;
            background: var(--cdx-surface-2);
            box-shadow: 0 12px 32px rgb(0 0 0 / 35%);
        }

        .cdx-cookie-text {
            flex: 1;
            margin: 0;
            color: var(--cdx-text-secondary);
            font-size: 12px;
            line-height: 1.55;
        }

        .cdx-cookie-link {
            color: var(--cdx-primary-text);
            text-decoration: none;
            white-space: nowrap;
        }

        .cdx-cookie-link:hover {
            text-decoration: underline;
        }

        .cdx-cookie-dismiss {
            flex: none;
            padding: 6px 10px;
            border: 1px solid var(--cdx-primary-text);
            border-radius: 8px;
            background: var(--cdx-primary-tint);
            color: var(--cdx-primary-text);
            font: inherit;
            font-size: 12px;
            cursor: pointer;
        }

        .cdx-cookie-dismiss:hover {
            background: var(--cdx-primary-hover);
            color: var(--cdx-on-primary);
        }

        @media (width <= 599px) {
            .cdx-cookie-notice {
                right: 16px;
                bottom: calc(16px + env(safe-area-inset-bottom));
                left: 16px;
                width: auto;
                flex-wrap: wrap;
            }
        }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class CookieNoticeComponent {
    protected readonly visible = signal(this.readDismissed() === false);

    protected dismiss(): void {
        this.visible.set(false);
        try {
            localStorage.setItem(STORAGE_KEY, '1');
        } catch {
            // Storage can be unavailable in private or restricted browser contexts.
        }
    }

    private readDismissed(): boolean {
        try {
            return localStorage.getItem(STORAGE_KEY) === '1';
        } catch {
            return false;
        }
    }
}
