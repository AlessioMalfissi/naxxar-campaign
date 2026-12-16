import { ChangeDetectionStrategy, Component, effect, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { Store } from '@ngrx/store';

import { CampaignContextService } from '@core/services/campaign-context.service';
import { selectDefaultSection, selectSectionsResolved } from '@store/codex/codex.selectors';

// The campaign home is dynamic: a campaign can hide or reorder any section, so the landing route
// is the first visible section in the DM's configured order rather than a fixed `npcs`.
@Component({
    selector: 'cdx-campaign-home',
    standalone: true,
    template: '<p class="cdx-campaign-home">Opening the codex…</p>',
    styles: `
        .cdx-campaign-home {
            display: flex;
            align-items: center;
            justify-content: center;
            min-height: 40vh;
            margin: 0;
            color: var(--cdx-text-secondary);
            font-size: 13px;
        }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class CampaignHomeComponent {
    private readonly store = inject(Store);
    private readonly router = inject(Router);
    private readonly campaignContext = inject(CampaignContextService);

    private readonly resolved = toSignal(this.store.select(selectSectionsResolved), { initialValue: false });
    private readonly defaultSection = toSignal(this.store.select(selectDefaultSection), { initialValue: null });

    constructor() {
        effect(() => {
            const slug = this.campaignContext.slug();
            const section = this.defaultSection();
            if (!this.resolved() || slug === null || section === null) {
                return;
            }

            void this.router.navigate(['/campaigns', slug, section], { replaceUrl: true });
        });
    }
}
