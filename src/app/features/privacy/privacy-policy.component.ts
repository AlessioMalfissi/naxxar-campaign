import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { Store } from '@ngrx/store';

import { IPublicConfig } from '@core/models';
import { selectConfig } from '@store/auth/auth.selectors';

@Component({
    selector: 'cdx-privacy-policy',
    standalone: true,
    imports: [MatButtonModule, MatIconModule, RouterLink],
    templateUrl: './privacy-policy.component.html',
    styleUrl: './privacy-policy.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class PrivacyPolicyComponent {
    private readonly store = inject(Store);

    private readonly config = toSignal(this.store.select(selectConfig), {
        initialValue: { googleClientId: null } as IPublicConfig
    });

    protected readonly contactEmail = computed(() => this.config().privacyContactEmail?.trim() || null);
    protected readonly controllerName = computed(
        () => this.config().privacyControllerName?.trim() || 'the operator of this Lore Codex deployment'
    );
    protected readonly policyVersion = computed(() => this.config().privacyPolicyVersion ?? '2026-12-04');
    protected readonly effectiveDate = computed(() => this.config().privacyPolicyEffectiveDate ?? '4 December 2026');
}
