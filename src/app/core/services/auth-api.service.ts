import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, map, Observable, throwError } from 'rxjs';

import { toApiError } from '../errors/api-error';
import {
    IAuthResponse,
    IEmailConfirmationResponse,
    IInviteAuthResponse,
    IInviteRegistrationResponse,
    IPublicConfig,
    ISessionResponse,
    IUser
} from '../models';

const AUTH_URL = '/api/auth';
const INVITES_URL = '/api/invites';

@Injectable({ providedIn: 'root' })
export class AuthApiService {
    private readonly http = inject(HttpClient);

    checkSession(): Observable<ISessionResponse> {
        return this.http
            .get<ISessionResponse>(`${AUTH_URL}/me`)
            .pipe(catchError(this.toFriendlyError("Couldn't check your session.")));
    }

    login(email: string, password: string): Observable<IAuthResponse> {
        return this.http
            .post<IAuthResponse>(`${AUTH_URL}/login`, { email, password })
            .pipe(catchError(this.toFriendlyError('Incorrect email or password.')));
    }

    googleLogin(credential: string): Observable<IAuthResponse> {
        return this.http
            .post<IAuthResponse>(`${AUTH_URL}/google`, { credential })
            .pipe(catchError(this.toFriendlyError('Google sign-in failed.')));
    }

    // Password registration waits for email confirmation; Google registration signs in immediately.
    registerWithInvite(
        token: string,
        credentials: {
            displayName: string;
            email: string;
            password: string;
            privacyAccepted: boolean;
        }
    ): Observable<IInviteRegistrationResponse> {
        return this.http
            .post<IInviteRegistrationResponse>(`${INVITES_URL}/${encodeURIComponent(token)}/register`, credentials)
            .pipe(catchError(this.toFriendlyError("Couldn't create your account. Retry.")));
    }

    registerWithGoogleInvite(
        token: string,
        credentials: { credential: string; displayName?: string; privacyAccepted: boolean }
    ): Observable<IInviteAuthResponse> {
        return this.http
            .post<IInviteAuthResponse>(`${INVITES_URL}/${encodeURIComponent(token)}/google`, credentials)
            .pipe(catchError(this.toFriendlyError("Couldn't create your account with Google.")));
    }

    exportAccountData(): Observable<Record<string, unknown>> {
        return this.http
            .get<Record<string, unknown>>(`${AUTH_URL}/export`)
            .pipe(catchError(this.toFriendlyError("Couldn't prepare your data export.")));
    }

    deleteAccount(currentPassword: string, confirmation: string): Observable<void> {
        return this.http
            .delete<{ ok: boolean }>(`${AUTH_URL}/account`, {
                body: { currentPassword, confirmation }
            })
            .pipe(
                map(() => undefined),
                catchError(this.toFriendlyError("Couldn't delete your account."))
            );
    }

    updateProfile(displayName: string): Observable<IUser> {
        return this.http.patch<{ user: IUser }>(`${AUTH_URL}/profile`, { displayName }).pipe(
            map((response) => response.user),
            catchError(this.toFriendlyError("Couldn't save your display name."))
        );
    }

    requestEmailChange(email: string, currentPassword: string): Observable<IUser> {
        return this.http.post<{ user: IUser }>(`${AUTH_URL}/email-change`, { email, currentPassword }).pipe(
            map((response) => response.user),
            catchError(this.toFriendlyError("Couldn't send the confirmation email."))
        );
    }

    changePassword(currentPassword: string, newPassword: string): Observable<IUser> {
        return this.http.post<{ user: IUser }>(`${AUTH_URL}/password-change`, { currentPassword, newPassword }).pipe(
            map((response) => response.user),
            catchError(this.toFriendlyError("Couldn't change your password."))
        );
    }

    confirmEmail(token: string): Observable<IEmailConfirmationResponse> {
        return this.http
            .post<IEmailConfirmationResponse>(`${AUTH_URL}/confirm-email`, { token })
            .pipe(catchError(this.toFriendlyError('This confirmation link is invalid or has expired.')));
    }

    resendEmailConfirmation(email: string): Observable<void> {
        return this.http.post<{ ok: boolean }>(`${AUTH_URL}/confirm-email/resend`, { email }).pipe(
            map(() => undefined),
            catchError(this.toFriendlyError("Couldn't send the confirmation email. Retry."))
        );
    }

    logout(): Observable<void> {
        return this.http.post<{ ok: boolean }>(`${AUTH_URL}/logout`, {}).pipe(
            map(() => undefined),
            catchError(this.toFriendlyError("Couldn't sign out."))
        );
    }

    loadConfig(): Observable<IPublicConfig> {
        return this.http
            .get<IPublicConfig>('/api/config')
            .pipe(catchError(this.toFriendlyError("Couldn't load the app configuration.")));
    }

    forgotPassword(email: string): Observable<void> {
        return this.http.post<{ ok: boolean }>(`${AUTH_URL}/forgot-password`, { email }).pipe(
            map(() => undefined),
            catchError(this.toFriendlyError("Couldn't send the reset email. Retry."))
        );
    }

    resetPassword(token: string, password: string): Observable<void> {
        return this.http.post<{ ok: boolean }>(`${AUTH_URL}/reset-password`, { token, password }).pipe(
            map(() => undefined),
            catchError(this.toFriendlyError('This reset link is invalid or has expired.'))
        );
    }

    private toFriendlyError(defaultMessage: string) {
        return (error: unknown): Observable<never> => throwError(() => toApiError(error, defaultMessage));
    }
}
