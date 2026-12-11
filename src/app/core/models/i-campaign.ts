export type CampaignRole = 'dm' | 'player' | 'player-plus';

export interface ICampaignSummary {
    id: string;
    slug: string;
    name: string;
    role: CampaignRole;
}
