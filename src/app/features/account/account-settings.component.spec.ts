import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { of } from 'rxjs';

import { GuestModeService } from '@core/guest/guest-mode.service';
import { IUser } from '@core/models';
import { AuthApiService } from '@core/services/auth-api.service';
import * as AuthActions from '@store/auth/auth.actions';
import { selectUser } from '@store/auth/auth.selectors';
import { AccountSettingsComponent } from './account-settings.component';

const USER: IUser = {
    id: 'user-1',
    email: 'player@example.com',
    displayName: 'Player One',
    emailVerified: true,
    hasPassword: true
};

describe('AccountSettingsComponent', () => {
    let fixture: ComponentFixture<AccountSettingsComponent>;
    let component: AccountSettingsComponent;
    let store: MockStore;
    let guest: WritableSignal<boolean>;
    let authApi: {
        updateProfile: jest.Mock;
        requestEmailChange: jest.Mock;
        changePassword: jest.Mock;
        exportAccountData: jest.Mock;
        deleteAccount: jest.Mock;
    };

    const create = async (user: IUser = USER, isGuest = false): Promise<void> => {
        guest.set(isGuest);
        await TestBed.configureTestingModule({
            imports: [AccountSettingsComponent, NoopAnimationsModule],
            providers: [
                provideMockStore({ initialState: {} }),
                provideRouter([]),
                { provide: GuestModeService, useValue: { isGuest: guest } },
                { provide: AuthApiService, useValue: authApi }
            ]
        }).compileComponents();

        store = TestBed.inject(MockStore);
        store.overrideSelector(selectUser, user);

        fixture = TestBed.createComponent(AccountSettingsComponent);
        component = fixture.componentInstance;
        fixture.detectChanges();
    };

    beforeEach(() => {
        guest = signal(false);
        authApi = {
            updateProfile: jest.fn().mockReturnValue(of(USER)),
            requestEmailChange: jest.fn().mockReturnValue(of({ ...USER, pendingEmail: 'new@example.com' })),
            changePassword: jest.fn().mockReturnValue(of(USER)),
            exportAccountData: jest.fn().mockReturnValue(of({ account: { email: USER.email } })),
            deleteAccount: jest.fn().mockReturnValue(of(undefined))
        };
    });

    it('should save the display name and update the store', async () => {
        // Arrange
        await create();
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        component['displayNameControl'].setValue(' Renamed Player ');

        // Act
        component['saveDisplayName']();
        fixture.detectChanges();

        // Assert
        expect(authApi.updateProfile).toHaveBeenCalledWith('Renamed Player');
        expect(dispatchSpy).toHaveBeenCalledWith(AuthActions.profileUpdated({ user: USER }));
        expect(fixture.nativeElement.textContent).toContain('Display name updated.');
    });

    it('should request an email change and show the pending address', async () => {
        // Arrange
        await create();
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        component['emailControl'].setValue('new@example.com');
        component['emailPasswordControl'].setValue('secret123');

        // Act
        component['requestEmailChange']();
        fixture.detectChanges();

        // Assert
        expect(authApi.requestEmailChange).toHaveBeenCalledWith('new@example.com', 'secret123');
        expect(dispatchSpy).toHaveBeenCalledWith(
            AuthActions.profileUpdated({ user: { ...USER, pendingEmail: 'new@example.com' } })
        );
        expect(component['emailNotice']()).toContain('Confirmation sent to new@example.com');
    });

    it('should require the current password before changing the email', async () => {
        // Arrange
        await create();
        component['emailControl'].setValue('new@example.com');

        // Act
        component['requestEmailChange']();

        // Assert
        expect(authApi.requestEmailChange).not.toHaveBeenCalled();
        expect(component['emailError']()).toBe('Enter your current password.');
    });

    it('should change the password and clear the form', async () => {
        // Arrange
        await create();
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        component['currentPasswordControl'].setValue('old-secret');
        component['newPasswordControl'].setValue('new-secret');
        component['confirmPasswordControl'].setValue('new-secret');

        // Act
        component['changePassword']();
        fixture.detectChanges();

        // Assert
        expect(authApi.changePassword).toHaveBeenCalledWith('old-secret', 'new-secret');
        expect(dispatchSpy).toHaveBeenCalledWith(AuthActions.profileUpdated({ user: USER }));
        expect(component['newPasswordControl'].value).toBe('');
        expect(fixture.nativeElement.textContent).toContain('Password changed.');
    });

    it('should require the current password before changing the password', async () => {
        // Arrange
        await create();
        component['newPasswordControl'].setValue('new-secret');
        component['confirmPasswordControl'].setValue('new-secret');

        // Act
        component['changePassword']();

        // Assert
        expect(authApi.changePassword).not.toHaveBeenCalled();
        expect(component['passwordError']()).toBe('Enter your current password.');
    });

    it('should refuse mismatched passwords', async () => {
        // Arrange
        await create();
        component['currentPasswordControl'].setValue('old-secret');
        component['newPasswordControl'].setValue('new-secret');
        component['confirmPasswordControl'].setValue('different');

        // Act
        component['changePassword']();

        // Assert
        expect(authApi.changePassword).not.toHaveBeenCalled();
        expect(component['passwordMismatch']()).toBe(true);
    });

    it('should let a Google-only account set its first password without the current one', async () => {
        // Arrange
        await create({ ...USER, hasPassword: false });

        // Act
        fixture.detectChanges();

        // Assert
        expect(fixture.nativeElement.textContent).toContain('You currently sign in with Google.');
        expect(fixture.nativeElement.textContent).toContain('Set password');
    });

    it('should download the account data export', async () => {
        // Arrange
        await create();
        const createObjectUrl = jest.fn(() => 'blob:export');
        const revokeObjectUrl = jest.fn();
        Object.defineProperty(URL, 'createObjectURL', { value: createObjectUrl, configurable: true });
        Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectUrl, configurable: true });

        // Act
        component['downloadData']();
        fixture.detectChanges();

        // Assert
        expect(authApi.exportAccountData).toHaveBeenCalled();
        expect(createObjectUrl).toHaveBeenCalled();
        expect(revokeObjectUrl).toHaveBeenCalledWith('blob:export');
        expect(component['exportState']()).toBe('saved');
    });

    it('should require the current password and typed confirmation before deleting', async () => {
        // Arrange
        await create();
        component['deletePasswordControl'].setValue('secret123');
        component['deleteConfirmationControl'].setValue('delete');

        // Act
        component['deleteAccount']();

        // Assert
        expect(authApi.deleteAccount).not.toHaveBeenCalled();
        expect(component['deleteError']()).toBe('Type DELETE to confirm account deletion.');
    });

    it('should delete the account and return to the sign-in screen', async () => {
        // Arrange
        await create();
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        const navigateSpy = jest.spyOn(TestBed.inject(Router), 'navigateByUrl');
        component['deletePasswordControl'].setValue('secret123');
        component['deleteConfirmationControl'].setValue('DELETE');

        // Act
        component['deleteAccount']();

        // Assert
        expect(authApi.deleteAccount).toHaveBeenCalledWith('secret123', 'DELETE');
        expect(dispatchSpy).toHaveBeenCalledWith(AuthActions.sessionExpired());
        expect(navigateSpy).toHaveBeenCalledWith('/login?deleted=1');
    });

    it('should show a read-only notice for the guest demo', async () => {
        // Arrange / Act
        await create(USER, true);

        // Assert
        expect(fixture.nativeElement.textContent).toContain('Demo account');
        expect(fixture.nativeElement.querySelector('.cdx-account-field')).toBeNull();
    });
});
