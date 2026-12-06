import { CampaignRole } from './i-campaign';

export interface ICampaignMember {
    userId: string;
    displayName: string;
    role: CampaignRole;
    joinedAt: string;
    // Only returned for the signed-in user, or for every member to a super admin.
    email?: string;
}
