import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Store } from '@ngrx/store';

import { IEmailConfirmationResponse } from '@core/models';
import { ApiError } from '@core/errors/api-error';
import { AuthApiService } from '@core/services/auth-api.service';
import * as AuthActions from '@store/auth/auth.actions';
import { selectAuthenticated } from '@store/auth/auth.selectors';

@Component({
    selector: 'cdx-confirm-email',
    standalone: true,
    imports: [MatButtonModule, RouterLink],
    templateUrl: './confirm-email.component.html',
    styleUrl: './auth-form.scss',
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class ConfirmEmailComponent implements OnInit {
    private readonly route = inject(ActivatedRoute);
    private readonly authApi = inject(AuthApiService);
    private readonly store = inject(Store);

    protected readonly token = this.route.snapshot.paramMap.get('token') ?? '';
    protected readonly authenticated = toSignal(this.store.select(selectAuthenticated), { initialValue: false });
    protected readonly state = signal<'confirming' | 'success' | 'error'>('confirming');
    protected readonly confirmation = signal<IEmailConfirmationResponse | null>(null);
    protected readonly error = signal<string | null>(null);

    ngOnInit(): void {
        if (this.token === '') {
            this.fail('This confirmation link is invalid or has expired.');
            return;
        }

        this.authApi.confirmEmail(this.token).subscribe({
            next: (confirmation) => {
                this.confirmation.set(confirmation);
                this.state.set('success');
                // An email change updates the signed-in account, so refresh the cached user.
                if (this.authenticated()) {
                    this.store.dispatch(AuthActions.checkSession.request({}));
                }
            },
            error: (error: ApiError) => this.fail(error.message || 'This confirmation link is invalid or has expired.')
        });
    }

    private fail(message: string): void {
        this.error.set(message);
        this.state.set('error');
    }
}
