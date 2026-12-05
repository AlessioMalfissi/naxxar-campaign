import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { Router, RouterLink } from '@angular/router';
import { Store } from '@ngrx/store';

import { ApiError } from '@core/errors/api-error';
import { GuestModeService } from '@core/guest/guest-mode.service';
import { AuthApiService } from '@core/services/auth-api.service';
import * as AuthActions from '@store/auth/auth.actions';
import { selectUser } from '@store/auth/auth.selectors';

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

@Component({
    selector: 'cdx-account-settings',
    standalone: true,
    imports: [ReactiveFormsModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, RouterLink],
    templateUrl: './account-settings.component.html',
    styleUrl: './account-settings.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class AccountSettingsComponent {
    private readonly store = inject(Store);
    private readonly authApi = inject(AuthApiService);
    private readonly guestMode = inject(GuestModeService);
    private readonly router = inject(Router);
    private readonly document = inject(DOCUMENT);

    protected readonly user = toSignal(this.store.select(selectUser), { initialValue: null });
    protected readonly guest = this.guestMode.isGuest;
    protected readonly hasPassword = computed(() => this.user()?.hasPassword === true);
    protected readonly emailVerified = computed(() => this.user()?.emailVerified !== false);
    protected readonly pendingEmail = computed(() => this.user()?.pendingEmail ?? null);

    protected readonly displayNameControl = new FormControl<string>(this.user()?.displayName ?? '', {
        nonNullable: true,
        validators: [Validators.required, Validators.maxLength(80)]
    });
    protected readonly displayNameState = signal<SaveState>('idle');
    protected readonly displayNameError = signal<string | null>(null);

    protected readonly emailControl = new FormControl<string>('', {
        nonNullable: true,
        validators: [Validators.required, Validators.email]
    });
    protected readonly emailPasswordControl = new FormControl<string>('', { nonNullable: true });
    protected readonly emailState = signal<SaveState>('idle');
    protected readonly emailError = signal<string | null>(null);
    protected readonly emailNotice = signal<string | null>(null);

    protected readonly currentPasswordControl = new FormControl<string>('', { nonNullable: true });
    protected readonly newPasswordControl = new FormControl<string>('', {
        nonNullable: true,
        validators: [Validators.required, Validators.minLength(8), Validators.maxLength(128)]
    });
    protected readonly confirmPasswordControl = new FormControl<string>('', { nonNullable: true });
    protected readonly passwordState = signal<SaveState>('idle');
    protected readonly passwordError = signal<string | null>(null);
    protected readonly passwordNotice = signal<string | null>(null);
    protected readonly passwordMismatch = signal(false);

    protected readonly exportState = signal<SaveState>('idle');
    protected readonly exportError = signal<string | null>(null);
    protected readonly deleteConfirmationControl = new FormControl<string>('', { nonNullable: true });
    protected readonly deletePasswordControl = new FormControl<string>('', { nonNullable: true });
    protected readonly deleteState = signal<SaveState>('idle');
    protected readonly deleteError = signal<string | null>(null);

    constructor() {
        // The guard usually loads the user before this page renders, but keep the form in sync if
        // the store hydrates later and the user has not started editing.
        effect(() => {
            const displayName = this.user()?.displayName ?? '';
            if (
                displayName !== '' &&
                this.displayNameControl.pristine &&
                this.displayNameControl.value !== displayName
            ) {
                this.displayNameControl.setValue(displayName);
            }
        });
    }

    protected saveDisplayName(): void {
        const displayName = this.displayNameControl.value.trim();
        this.displayNameControl.setValue(displayName);

        if (this.displayNameControl.invalid) {
            this.displayNameControl.markAsTouched();
            return;
        }

        this.displayNameState.set('saving');
        this.displayNameError.set(null);
        this.authApi.updateProfile(displayName).subscribe({
            next: (user) => {
                this.store.dispatch(AuthActions.profileUpdated({ user }));
                this.displayNameState.set('saved');
            },
            error: (error: ApiError) => {
                this.displayNameError.set(error.message || "Couldn't save your display name.");
                this.displayNameState.set('error');
            }
        });
    }

    protected requestEmailChange(): void {
        const email = this.emailControl.value.trim();
        this.emailControl.setValue(email);
        this.emailNotice.set(null);

        if (this.emailControl.invalid) {
            this.emailControl.markAsTouched();
            return;
        }
        if (this.hasPassword() && this.emailPasswordControl.value === '') {
            this.emailPasswordControl.markAsTouched();
            this.emailError.set('Enter your current password.');
            this.emailState.set('error');
            return;
        }

        this.emailState.set('saving');
        this.emailError.set(null);
        this.authApi.requestEmailChange(email, this.emailPasswordControl.value).subscribe({
            next: (user) => {
                this.store.dispatch(AuthActions.profileUpdated({ user }));
                this.emailNotice.set(
                    `Confirmation sent to ${user.pendingEmail ?? email}. Your current email stays active until you confirm the change.`
                );
                this.emailControl.reset('');
                this.emailPasswordControl.reset('');
                this.emailState.set('saved');
            },
            error: (error: ApiError) => {
                this.emailError.set(error.message || "Couldn't send the confirmation email.");
                this.emailState.set('error');
            }
        });
    }

    protected changePassword(): void {
        const currentPassword = this.currentPasswordControl.value;
        const newPassword = this.newPasswordControl.value;
        const confirmPassword = this.confirmPasswordControl.value;
        this.passwordNotice.set(null);
        this.passwordError.set(null);

        if (this.hasPassword() && currentPassword === '') {
            this.currentPasswordControl.markAsTouched();
            this.passwordError.set('Enter your current password.');
            return;
        }
        if (this.newPasswordControl.invalid || newPassword !== confirmPassword) {
            this.currentPasswordControl.markAsTouched();
            this.newPasswordControl.markAsTouched();
            this.confirmPasswordControl.markAsTouched();
            this.passwordMismatch.set(newPassword !== confirmPassword);
            return;
        }

        this.passwordMismatch.set(false);
        this.passwordState.set('saving');
        this.authApi.changePassword(currentPassword, newPassword).subscribe({
            next: (user) => {
                this.store.dispatch(AuthActions.profileUpdated({ user }));
                this.currentPasswordControl.reset('');
                this.newPasswordControl.reset('');
                this.confirmPasswordControl.reset('');
                this.passwordNotice.set('Password changed. Other sessions have been signed out.');
                this.passwordState.set('saved');
            },
            error: (error: ApiError) => {
                this.passwordError.set(error.message || "Couldn't change your password.");
                this.passwordState.set('error');
            }
        });
    }

    protected downloadData(): void {
        this.exportState.set('saving');
        this.exportError.set(null);

        this.authApi.exportAccountData().subscribe({
            next: (data) => {
                const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const link = this.document.createElement('a');
                link.href = url;
                link.download = 'lore-codex-account-export.json';
                link.click();
                URL.revokeObjectURL(url);
                this.exportState.set('saved');
            },
            error: (error: ApiError) => {
                this.exportError.set(error.message || "Couldn't prepare your data export.");
                this.exportState.set('error');
            }
        });
    }

    protected deleteAccount(): void {
        const currentPassword = this.deletePasswordControl.value;
        const confirmation = this.deleteConfirmationControl.value.trim();
        this.deleteError.set(null);

        if (this.hasPassword() && currentPassword === '') {
            this.deletePasswordControl.markAsTouched();
            this.deleteError.set('Enter your current password.');
            return;
        }
        if (confirmation !== 'DELETE') {
            this.deleteConfirmationControl.markAsTouched();
            this.deleteError.set('Type DELETE to confirm account deletion.');
            return;
        }

        this.deleteState.set('saving');
        this.authApi.deleteAccount(currentPassword, confirmation).subscribe({
            next: () => {
                this.store.dispatch(AuthActions.sessionExpired());
                void this.router.navigateByUrl('/login?deleted=1');
            },
            error: (error: ApiError) => {
                this.deleteError.set(error.message || "Couldn't delete your account.");
                this.deleteState.set('error');
            }
        });
    }
}
