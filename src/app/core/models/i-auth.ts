import { ICampaignSummary } from './i-campaign';
import { IUser } from './i-user';

export interface IAuthResponse {
    user: IUser;
    campaigns: ICampaignSummary[];
}

// `GET /api/auth/me` always answers 200, with a null user when no session exists.
export interface ISessionResponse {
    user: IUser | null;
    campaigns: ICampaignSummary[];
}

export interface IInviteAuthResponse extends IAuthResponse {
    campaign: ICampaignSummary;
}

// Password registration through an invite does not sign the user in until the email is confirmed.
export interface IInviteRegistrationResponse {
    requiresEmailConfirmation: true;
    email: string;
    campaign: ICampaignSummary;
}

export type EmailConfirmationPurpose = 'signup' | 'email-change';

export interface IEmailConfirmationResponse {
    ok: true;
    purpose: EmailConfirmationPurpose;
    email: string;
}
