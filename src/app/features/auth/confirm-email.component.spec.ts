import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { of, throwError } from 'rxjs';

import { ApiError } from '@core/errors/api-error';
import { IEmailConfirmationResponse } from '@core/models';
import { AuthApiService } from '@core/services/auth-api.service';
import * as AuthActions from '@store/auth/auth.actions';
import { selectAuthenticated } from '@store/auth/auth.selectors';
import { ConfirmEmailComponent } from './confirm-email.component';

const SIGNUP_CONFIRMATION: IEmailConfirmationResponse = {
    ok: true,
    purpose: 'signup',
    email: 'player@example.com'
};

describe('ConfirmEmailComponent', () => {
    let fixture: ComponentFixture<ConfirmEmailComponent>;
    let component: ConfirmEmailComponent;
    let store: MockStore;
    let authApi: { confirmEmail: jest.Mock };

    const create = async (
        token = 'confirm-token',
        authenticated = false,
        response: IEmailConfirmationResponse | ApiError = SIGNUP_CONFIRMATION
    ): Promise<void> => {
        authApi.confirmEmail.mockReturnValue(response instanceof ApiError ? throwError(() => response) : of(response));
        await TestBed.configureTestingModule({
            imports: [ConfirmEmailComponent, NoopAnimationsModule],
            providers: [
                provideMockStore({ initialState: {} }),
                provideRouter([]),
                {
                    provide: ActivatedRoute,
                    useValue: { snapshot: { paramMap: convertToParamMap({ token }) } }
                },
                { provide: AuthApiService, useValue: authApi }
            ]
        }).compileComponents();

        store = TestBed.inject(MockStore);
        store.overrideSelector(selectAuthenticated, authenticated);

        fixture = TestBed.createComponent(ConfirmEmailComponent);
        component = fixture.componentInstance;
        fixture.detectChanges();
    };

    beforeEach(() => {
        authApi = { confirmEmail: jest.fn() };
    });

    it('should confirm the token and offer sign in for a new account', async () => {
        // Arrange / Act
        await create();

        // Assert
        expect(authApi.confirmEmail).toHaveBeenCalledWith('confirm-token');
        expect(component['state']()).toBe('success');
        expect(fixture.nativeElement.textContent).toContain('Email confirmed');
        const link: HTMLAnchorElement = fixture.nativeElement.querySelector('a[href*="verified"]');
        expect(link.getAttribute('href')).toContain('/login?verified=1');
    });

    it('should show the updated address after an email change', async () => {
        // Arrange / Act
        await create('confirm-token', true, {
            ok: true,
            purpose: 'email-change',
            email: 'new@example.com'
        });

        // Assert
        expect(fixture.nativeElement.textContent).toContain('Email address updated');
        expect(fixture.nativeElement.textContent).toContain('new@example.com');
        expect(fixture.nativeElement.querySelector('a[href="/account"]')).not.toBeNull();
    });

    it('should refresh the signed-in user after an email change', async () => {
        // Arrange
        await create('confirm-token', true, {
            ok: true,
            purpose: 'email-change',
            email: 'new@example.com'
        });
        const dispatchSpy = jest.spyOn(store, 'dispatch');

        // Act
        component['ngOnInit']();

        // Assert
        expect(dispatchSpy).toHaveBeenCalledWith(AuthActions.checkSession.request({}));
    });

    it('should show an error for a missing token', async () => {
        // Arrange / Act
        await create('');

        // Assert
        expect(authApi.confirmEmail).not.toHaveBeenCalled();
        expect(component['state']()).toBe('error');
        expect(fixture.nativeElement.textContent).toContain("Couldn't confirm your email");
    });

    it('should show the API error when the link is invalid', async () => {
        // Arrange / Act
        await create('confirm-token', false, new ApiError(400, 'This confirmation link is invalid or has expired.'));

        // Assert
        expect(component['state']()).toBe('error');
        expect(fixture.nativeElement.textContent).toContain('This confirmation link is invalid or has expired.');
    });
});
