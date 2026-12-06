import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MockStore, provideMockStore } from '@ngrx/store/testing';

import { of, throwError } from 'rxjs';

import { ApiError } from '@core/errors/api-error';
import { AuthApiService } from '@core/services/auth-api.service';
import { GoogleSignInService } from '@core/services/google-sign-in.service';
import * as AuthActions from '@store/auth/auth.actions';
import { selectAuthError, selectAuthErrorStatus, selectAuthPending, selectConfig } from '@store/auth/auth.selectors';
import { LoginComponent } from './login.component';

describe('LoginComponent', () => {
    let fixture: ComponentFixture<LoginComponent>;
    let component: LoginComponent;
    let store: MockStore;
    let googleSignIn: { renderButton: jest.Mock };
    let authApi: { resendEmailConfirmation: jest.Mock };

    const configure = async (queryParams: Record<string, string> = {}): Promise<void> => {
        await TestBed.configureTestingModule({
            imports: [LoginComponent, NoopAnimationsModule],
            providers: [
                provideMockStore({ initialState: {} }),
                provideRouter([]),
                { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(queryParams) } } },
                { provide: GoogleSignInService, useValue: googleSignIn },
                { provide: AuthApiService, useValue: authApi }
            ]
        }).compileComponents();

        store = TestBed.inject(MockStore);
        store.overrideSelector(selectAuthPending, false);
        store.overrideSelector(selectAuthError, null);
        store.overrideSelector(selectAuthErrorStatus, null);
        store.overrideSelector(selectConfig, { googleClientId: null });

        fixture = TestBed.createComponent(LoginComponent);
        component = fixture.componentInstance;
        fixture.detectChanges();
    };

    beforeEach(() => {
        googleSignIn = { renderButton: jest.fn().mockResolvedValue(undefined) };
        authApi = { resendEmailConfirmation: jest.fn().mockReturnValue(of(undefined)) };
    });

    it('should dispatch the trimmed email and password on submit', async () => {
        // Arrange
        await configure();
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        component['emailControl'].setValue(' dm@naxxar.local ');
        component['passwordControl'].setValue('secret');

        // Act
        component['submit']();

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(
            AuthActions.login.request({ email: 'dm@naxxar.local', password: 'secret' })
        );
    });

    it('should not submit an invalid form', async () => {
        // Arrange
        await configure();
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        component['emailControl'].setValue('not-an-email');
        component['passwordControl'].setValue('');

        // Act
        component['submit']();

        // Assert
        expect(dispatchSpy).not.toHaveBeenCalled();
        expect(component['emailControl'].touched).toBe(true);
        expect(component['passwordControl'].touched).toBe(true);
    });

    it('should disable the submit button while a login is pending', async () => {
        // Arrange
        await configure();
        store.overrideSelector(selectAuthPending, true);
        store.refreshState();

        // Act
        fixture.detectChanges();

        // Assert
        const button: HTMLButtonElement = fixture.nativeElement.querySelector('.cdx-login-submit');
        expect(button.disabled).toBe(true);
        expect(button.textContent).toContain('Signing in');
    });

    it('should show the auth error', async () => {
        // Arrange
        await configure();
        store.overrideSelector(selectAuthError, 'Incorrect email or password.');
        store.refreshState();

        // Act
        fixture.detectChanges();

        // Assert
        const error: HTMLElement = fixture.nativeElement.querySelector('.cdx-login-error');
        expect(error.textContent).toContain('Incorrect email or password.');
    });

    it('should show the reset notice after a password change', async () => {
        // Arrange
        await configure({ reset: '1' });

        // Assert
        const notice: HTMLElement = fixture.nativeElement.querySelector('.cdx-login-notice');
        expect(notice.textContent).toContain('Your password has been changed.');
    });

    it('should render the Google button when a client id is configured', async () => {
        // Arrange
        await configure();
        store.overrideSelector(selectConfig, { googleClientId: 'client-id' });
        store.refreshState();

        // Act
        fixture.detectChanges();
        await fixture.whenStable();

        // Assert
        expect(googleSignIn.renderButton).toHaveBeenCalledWith(
            expect.any(HTMLElement),
            'client-id',
            expect.any(Function)
        );
    });

    it('should dispatch the Google credential', async () => {
        // Arrange
        await configure();
        store.overrideSelector(selectConfig, { googleClientId: 'client-id' });
        store.refreshState();
        const dispatchSpy = jest.spyOn(store, 'dispatch');
        fixture.detectChanges();
        await fixture.whenStable();

        // Act
        const callback = googleSignIn.renderButton.mock.calls[0][2] as (credential: string) => void;
        callback('credential');

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(AuthActions.googleLogin.request({ credential: 'credential' }));
    });

    it('should explain when Google sign-in cannot load', async () => {
        // Arrange
        googleSignIn.renderButton.mockRejectedValue(new Error('nope'));
        await configure();
        store.overrideSelector(selectConfig, { googleClientId: 'client-id' });
        store.refreshState();

        // Act
        fixture.detectChanges();
        await fixture.whenStable();
        await Promise.resolve();
        fixture.detectChanges();

        // Assert
        const error: HTMLElement = fixture.nativeElement.querySelector('.cdx-login-error');
        expect(error.textContent).toContain('Google sign-in is unavailable.');
    });

    it('should keep the returnUrl on the forgot-password link', async () => {
        // Arrange / Act
        await configure({ returnUrl: '/campaigns/naxxar/npcs' });

        // Assert
        const link: HTMLAnchorElement = fixture.nativeElement.querySelector('.cdx-login-link');
        expect(link.getAttribute('href')).toContain('/forgot-password');
        expect(link.getAttribute('href')).toContain('returnUrl=%2Fcampaigns%2Fnaxxar%2Fnpcs');
    });

    it('should offer a read-only demo from the sign-in screen', async () => {
        // Arrange / Act
        await configure();

        // Assert
        const link: HTMLAnchorElement = fixture.nativeElement.querySelector('.cdx-login-demo');
        expect(link.getAttribute('href')).toBe('/demo');
    });

    it('should show the Lore Codex app name', async () => {
        // Arrange / Act
        await configure();

        // Assert
        const title: HTMLElement = fixture.nativeElement.querySelector('.cdx-login-title');
        expect(title.textContent).toContain('Lore Codex');
    });

    it('should show a verified notice after email confirmation', async () => {
        // Arrange / Act
        await configure({ verified: '1' });

        // Assert
        const notice: HTMLElement = fixture.nativeElement.querySelector('.cdx-login-notice');
        expect(notice.textContent).toContain('Your email is confirmed.');
    });

    it('should show a notice after account deletion', async () => {
        // Arrange / Act
        await configure({ deleted: '1' });

        // Assert
        const notice: HTMLElement = fixture.nativeElement.querySelector('.cdx-login-notice');
        expect(notice.textContent).toContain('account and personal data have been deleted');
    });

    it('should link to the privacy policy', async () => {
        // Arrange / Act
        await configure();

        // Assert
        const link: HTMLAnchorElement = fixture.nativeElement.querySelector('.cdx-login-legal a');
        expect(link.getAttribute('href')).toBe('/privacy');
    });

    it('should offer to resend the confirmation when the account is unverified', async () => {
        // Arrange
        await configure();
        store.overrideSelector(selectAuthErrorStatus, 403);
        store.overrideSelector(selectAuthError, 'Confirm your email before signing in. Check your inbox.');
        store.refreshState();
        component['emailControl'].setValue('player@example.com');

        // Act
        fixture.detectChanges();
        const button: HTMLButtonElement = fixture.nativeElement.querySelector('.cdx-login-resend');
        button.click();

        // Assert
        expect(component['unverified']()).toBe(true);
        expect(authApi.resendEmailConfirmation).toHaveBeenCalledWith('player@example.com');
    });

    it('should explain when a confirmation email cannot be sent', async () => {
        // Arrange
        authApi.resendEmailConfirmation.mockReturnValue(
            throwError(() => new ApiError(500, "Couldn't send the confirmation email. Retry."))
        );
        await configure();
        store.overrideSelector(selectAuthErrorStatus, 403);
        store.overrideSelector(selectAuthError, 'Confirm your email before signing in. Check your inbox.');
        store.refreshState();
        component['emailControl'].setValue('player@example.com');
        fixture.detectChanges();

        // Act
        component['resendConfirmation']();
        fixture.detectChanges();

        // Assert
        expect(component['resendState']()).toBe('error');
        expect(component['resendError']()).toContain("Couldn't send the confirmation email.");
    });
});
