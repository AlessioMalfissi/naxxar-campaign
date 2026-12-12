import { HttpError } from './http-error.js';

const campaignSummary = (campaign) => ({
    id: campaign._id,
    slug: campaign.slug,
    name: campaign.name,
    createdAt: campaign.createdAt
});

export const buildAccountExport = async (user, { memberships, campaigns, invites, sessions }) => {
    const membershipRows = await memberships.find({ userId: user._id }).toArray();
    const campaignIds = membershipRows.map((row) => row.campaignId);
    const memberCampaigns =
        campaignIds.length === 0 ? [] : await campaigns.find({ _id: { $in: campaignIds } }).toArray();
    const campaignsById = new Map(memberCampaigns.map((campaign) => [campaign._id, campaign]));

    const createdCampaigns = await campaigns.find({ createdBy: user._id }).toArray();
    const createdInvites = await invites.find({ createdBy: user._id }).toArray();
    const sessionRows = await sessions.find({ userId: user._id }).toArray();

    return {
        formatVersion: 1,
        exportedAt: new Date().toISOString(),
        account: {
            id: user._id,
            email: user.email,
            displayName: user.displayName,
            emailVerified: user.emailVerified !== false,
            hasPassword: typeof user.passwordHash === 'string' && user.passwordHash !== '',
            googleLinked: typeof user.googleSub === 'string' && user.googleSub !== '',
            isSuperAdmin: user.isSuperAdmin === true,
            ...(typeof user.pendingEmail === 'string' && user.pendingEmail !== ''
                ? { pendingEmail: user.pendingEmail }
                : {}),
            createdAt: user.createdAt,
            updatedAt: user.updatedAt,
            privacyAcceptedAt: user.privacyAcceptedAt ?? null,
            privacyPolicyVersion: user.privacyPolicyVersion ?? null
        },
        memberships: membershipRows
            .map((membership) => {
                const campaign = campaignsById.get(membership.campaignId);
                return campaign === undefined
                    ? null
                    : {
                          ...campaignSummary(campaign),
                          role: membership.role,
                          joinedAt: membership.createdAt
                      };
            })
            .filter((membership) => membership !== null)
            .sort((a, b) => a.name.localeCompare(b.name)),
        campaignsCreated: createdCampaigns.map(campaignSummary).sort((a, b) => a.name.localeCompare(b.name)),
        invitesCreated: createdInvites
            .map((invite) => ({
                campaignId: invite.campaignId,
                createdAt: invite.createdAt,
                expiresAt: invite.expiresAt,
                usedAt: invite.usedAt
            }))
            .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))),
        activeSessions: sessionRows
            .map((session) => ({ createdAt: session.createdAt, expiresAt: session.expiresAt }))
            .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
    };
};

const findDeletionPlan = async (user, { memberships, campaigns }) => {
    const ownMemberships = await memberships.find({ userId: user._id }).toArray();
    const soloCampaignIds = [];
    const blockedCampaignNames = [];

    for (const membership of ownMemberships) {
        const otherMembers = await memberships
            .find({ campaignId: membership.campaignId, userId: { $ne: user._id } })
            .toArray();

        if (otherMembers.length === 0) {
            soloCampaignIds.push(membership.campaignId);
            continue;
        }

        if (membership.role === 'dm' && !otherMembers.some((member) => member.role === 'dm')) {
            const campaign = await campaigns.findOne({ _id: membership.campaignId });
            if (campaign !== null) {
                blockedCampaignNames.push(campaign.name);
            }
        }
    }

    return { soloCampaignIds, blockedCampaignNames };
};

// Deletes the account and the personal links around it. Campaigns where the account is the only
// member are removed with their content; campaigns shared with other people stay in place. Deleting
// the only DM of a shared campaign is blocked so other members do not lose the ability to manage it.
export const deleteAccountData = async (
    user,
    {
        users,
        sessions,
        campaigns,
        memberships,
        invites,
        passwordResets,
        emailConfirmations,
        entries,
        inventory,
        purses,
        combat,
        maps,
        mapImages
    }
) => {
    const { soloCampaignIds, blockedCampaignNames } = await findDeletionPlan(user, {
        memberships,
        campaigns
    });

    if (blockedCampaignNames.length > 0) {
        const names = blockedCampaignNames.join(', ');
        throw new HttpError(
            409,
            `You are the only Dungeon Master of ${names}. Promote another member to Dungeon Master before deleting your account.`
        );
    }

    for (const campaignId of soloCampaignIds) {
        await Promise.all([
            entries.deleteMany({ campaignId }),
            inventory.deleteMany({ campaignId }),
            purses.deleteMany({ campaignId }),
            combat.deleteMany({ campaignId }),
            maps.deleteMany({ campaignId }),
            mapImages.deleteMany({ campaignId }),
            invites.deleteMany({ campaignId }),
            memberships.deleteMany({ campaignId })
        ]);
        await campaigns.deleteOne({ _id: campaignId });
    }

    // Campaigns shared with other members stay, but the deleted account must not remain attached to
    // them through createdBy. Invite history created by the account is removed for the same reason.
    const createdCampaigns = await campaigns.find({ createdBy: user._id }).toArray();
    for (const campaign of createdCampaigns) {
        await campaigns.replaceOne(
            { _id: campaign._id },
            { ...campaign, createdBy: null, updatedAt: new Date().toISOString() },
            { upsert: false }
        );
    }

    await invites.deleteMany({ createdBy: user._id });
    const usedInvites = await invites.find({ usedBy: user._id }).toArray();
    for (const invite of usedInvites) {
        await invites.replaceOne({ _id: invite._id }, { ...invite, usedBy: null }, { upsert: false });
    }

    await memberships.deleteMany({ userId: user._id });
    await sessions.deleteMany({ userId: user._id });
    await passwordResets.deleteMany({ userId: user._id });
    await emailConfirmations.deleteMany({ userId: user._id });
    await users.deleteOne({ _id: user._id });
};
