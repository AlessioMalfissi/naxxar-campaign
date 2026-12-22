import { HelpCategory, HelpPage, IHelpTopic } from '@core/models';

// Each topic's `id` must match a `data-help` attribute somewhere in the campaign shell. Topics
// whose element isn't rendered (e.g. DM-only controls in player view) are skipped by the overlay.

export const HELP_PAGE_LABELS: Readonly<Record<HelpPage, string>> = {
    [HelpPage.Section]: 'Section list',
    [HelpPage.Entry]: 'Entry',
    [HelpPage.Inventory]: 'Inventory',
    [HelpPage.Combat]: 'Combat',
    [HelpPage.Members]: 'Members',
    [HelpPage.Maps]: 'Maps',
    [HelpPage.Settings]: 'Section settings',
    [HelpPage.Appearance]: 'Settings'
};

const SECTION_TOPICS: readonly IHelpTopic[] = [
    {
        id: 'section-view',
        category: HelpCategory.Navigation,
        title: 'Table or cards',
        body: 'Switch between a compact table and a grid of cards with excerpts. The choice applies to every section.'
    },
    {
        id: 'section-status-filter',
        category: HelpCategory.Filtering,
        title: 'Filter by status',
        body: 'Pick a status to show only matching entries. Click the same chip again to clear it.'
    },
    {
        id: 'section-tag-filter',
        category: HelpCategory.Filtering,
        title: 'Filter by tag',
        body: 'Select one or more tags to narrow the list down. Tags come from the entries in this section.'
    },
    {
        id: 'section-entries',
        category: HelpCategory.Navigation,
        title: 'Open an entry',
        body: 'Click a row or card (or focus it and press Enter) to open the full entry.'
    }
];

const ENTRY_TOPICS: readonly IHelpTopic[] = [
    {
        id: 'entry-favourite',
        category: HelpCategory.Actions,
        title: 'Favourite',
        body: 'Star an entry to mark it as one to keep an eye on.'
    },
    {
        id: 'entry-status',
        category: HelpCategory.Editing,
        title: 'Change status',
        body: 'Set the entry status, e.g. mark an NPC as dead or a place as visited. It saves straight away.'
    },
    {
        id: 'entry-actions',
        category: HelpCategory.Actions,
        title: 'Entry actions',
        body: 'DMs and Player+ members can edit the title, status, tags, fields and image. DMs can also change visibility or delete the entry. Everyone can export it as a markdown file.'
    },
    {
        id: 'entry-fields',
        category: HelpCategory.Navigation,
        title: 'Entry details',
        body: 'The structured fields for this section. DMs and Player+ members change them from the actions menu under "Edit details".'
    },
    {
        id: 'entry-image',
        category: HelpCategory.Editing,
        title: 'Entry image',
        body: 'NPC, player, place and organization entries can carry an image. DMs and Player+ members add, change or remove it here; it appears as a thumbnail on cards and at the top of the entry. PNG, JPEG, WebP or GIF, up to 5 MB.'
    },
    {
        id: 'entry-toolbar',
        category: HelpCategory.Editing,
        title: 'Formatting toolbar',
        body: 'Apply bold, headings, lists, links and more. Hover a button to see its keyboard shortcut. The eye button opens the edit, split and preview modes.'
    },
    {
        id: 'entry-editor',
        category: HelpCategory.Editing,
        title: 'Write in markdown',
        body: 'The body is plain markdown. Link another entry with [[section:slug]], e.g. [[npcs:vaelith-corrun]].'
    },
    {
        id: 'entry-save',
        category: HelpCategory.Actions,
        title: 'Saving',
        body: 'Changes save automatically a couple of seconds after you stop typing. Save entry saves now; Cancel discards unsaved changes.'
    },
    {
        id: 'entry-references',
        category: HelpCategory.Navigation,
        title: 'References',
        body: 'Entries this one mentions, and entries that mention it. Click one to jump there.'
    }
];

const INVENTORY_TOPICS: readonly IHelpTopic[] = [
    {
        id: 'inventory-filters',
        category: HelpCategory.Filtering,
        title: 'Find items',
        body: 'Search by name or description and filter by owner, rarity, status, for sale or IMP. Clear filters resets them all.'
    },
    {
        id: 'inventory-groups',
        category: HelpCategory.Navigation,
        title: 'Collapse groups',
        body: 'Click a party or player header to collapse or expand that block. Filtering by owner shows just that block.'
    },
    {
        id: 'inventory-add',
        category: HelpCategory.Editing,
        title: 'Add an item',
        body: 'Name the item, optionally add a description, then set its quantity, rarity, status and owner. Party items can also be flagged for sale or IMP.'
    },
    {
        id: 'inventory-gold',
        category: HelpCategory.Editing,
        title: 'Gold',
        body: 'Each group has its own gold purse. DMs and Player+ members can type a new amount to update it.'
    },
    {
        id: 'inventory-row',
        category: HelpCategory.Editing,
        title: 'Edit an item',
        body: 'DMs and Player+ members use - and + to change the quantity, the dropdowns to change rarity, status or owner, and the bin to delete the item.'
    },
    {
        id: 'inventory-flags',
        category: HelpCategory.Editing,
        title: 'Party item flags',
        body: 'On party items, DMs and Player+ members can flag an item for sale or as IMP, with an optional tag to group them.'
    },
    {
        id: 'inventory-inspect',
        category: HelpCategory.Navigation,
        title: 'Inspect an item',
        body: "Open the side panel to read an item's full description, quantity, rarity, status, owner and party flags. DMs and Player+ members can also edit the item from the panel."
    }
];

const COMBAT_TOPICS: readonly IHelpTopic[] = [
    {
        id: 'combat-refresh',
        category: HelpCategory.Actions,
        title: 'Refresh',
        body: 'Reload the encounter by hand. Live sync normally does this for you.'
    },
    {
        id: 'combat-live',
        category: HelpCategory.Navigation,
        title: 'Live sync',
        body: 'Every change made on any device shows up here straight away. Offline means the connection dropped; it reconnects on its own.'
    },
    {
        id: 'combat-controls',
        category: HelpCategory.Actions,
        title: 'Run the encounter',
        body: 'Start combat once the turn order is ready, then step through turns. Previous goes back a turn; End combat removes the enemies, keeps the party and resets the round.'
    },
    {
        id: 'combat-add-player',
        category: HelpCategory.Editing,
        title: 'Add a player',
        body: 'Pull a character from the Players section into the turn order.'
    },
    {
        id: 'combat-add-enemy',
        category: HelpCategory.Editing,
        title: 'Add enemies',
        body: 'Add one or several enemies at once; copies are numbered. Leave initiative blank to roll a separate d20 for each.'
    },
    {
        id: 'combat-initiative',
        category: HelpCategory.Editing,
        title: 'Initiative',
        body: "DMs and Player+ members edit a combatant's initiative to reorder them. The smaller box is a tie-break: among equal initiatives, the higher one acts first."
    },
    {
        id: 'combat-identity',
        category: HelpCategory.Editing,
        title: 'Name and colour',
        body: 'DMs and Player+ members can rename a combatant or pick a row colour to tell similar enemies apart.'
    },
    {
        id: 'combat-conditions',
        category: HelpCategory.Editing,
        title: 'Conditions',
        body: 'DMs and Player+ members can add conditions with an optional description and duration in rounds. Click a condition to edit it; hover it to read the description.'
    },
    {
        id: 'combat-dead',
        category: HelpCategory.Actions,
        title: 'Mark as dead',
        body: 'Mark a combatant as dead to skip their turns. They stay in the tracker so you can bring them back or remove them.'
    },
    {
        id: 'combat-legendary',
        category: HelpCategory.Editing,
        title: 'Legendary actions',
        body: 'Enemy rows track legendary actions (LA) and resistances (LR). DMs set each maximum with the number field, click the counters in the side panel to enable or spend uses, and use the eye button to show or hide each pool in the table (hidden by default).'
    },
    {
        id: 'combat-inspect',
        category: HelpCategory.Navigation,
        title: 'Inspect a combatant',
        body: "Open the side panel to read a combatant's initiative, hit points, conditions, legendary pools and linked codex entry. For an enemy in edit view, counters are interactive and each pool can be shown or hidden in the table (hidden by default)."
    }
];

const MEMBERS_TOPICS: readonly IHelpTopic[] = [
    {
        id: 'members-roster',
        category: HelpCategory.Navigation,
        title: 'Campaign roster',
        body: 'Everyone in this campaign and the role they hold. Super admin members appear as Support. A DM sees their own email; a super admin sees every email.'
    },
    {
        id: 'members-roles',
        category: HelpCategory.Actions,
        title: 'Manage roles',
        body: "DMs can promote a player to Player+ (create and edit player-visible entries, inventory, purses and combat) or Dungeon Master, and return them to Player. You cannot change your own role, and a super admin's Support role is read-only."
    },
    {
        id: 'members-invites',
        category: HelpCategory.Actions,
        title: 'Invite players',
        body: 'Create a single-use invite link. It expires after seven days; copy it straight away because it is only shown once.'
    }
];

const MAPS_TOPICS: readonly IHelpTopic[] = [
    {
        id: 'maps-grid',
        category: HelpCategory.Navigation,
        title: 'Map cards',
        body: 'Every map in the campaign is a card with a thumbnail, a short description and the date it last changed. Select a card to open the full map.'
    },
    {
        id: 'maps-add',
        category: HelpCategory.Actions,
        title: 'Add or edit a map',
        body: 'DMs and Player+ members see an Add map card. Name the map, give it a one-line description, then upload the image from the viewer. The pencil and bin on a card rename, re-describe or delete it.'
    },
    {
        id: 'maps-toolbar',
        category: HelpCategory.Navigation,
        title: 'Map toolbar',
        body: 'The bar above the map holds the zoom and fit controls, the pin-list toggle, image upload and the map actions. DMs and Player+ members can upload, edit or delete; everyone can zoom, pan and close the map.'
    },
    {
        id: 'maps-image',
        category: HelpCategory.Editing,
        title: 'Map image',
        body: 'Upload a PNG, JPEG, WebP or GIF up to 10 MB. Large images are scaled down and a small thumbnail is generated for the grid; removing the image keeps the pins.'
    },
    {
        id: 'maps-zoom',
        category: HelpCategory.Navigation,
        title: 'Zoom and pan',
        body: 'Drag the map to pan. Use the + and − buttons, the mouse wheel or the keyboard to zoom, and the fit button (or 0) to return to the whole map.'
    },
    {
        id: 'maps-canvas',
        category: HelpCategory.Editing,
        title: 'Place or edit a pin',
        body: 'Choose Place pin, search for a codex entry to link, pick a colour, then click the map where the pin belongs. Leave the label empty to name the pin after the linked entry. The pencil beside a pin reopens the same form to change its label, link or colour.'
    },
    {
        id: 'maps-pins',
        category: HelpCategory.Navigation,
        title: 'Pins',
        body: 'Every pin on the open map. Click a linked pin to open its codex entry. DMs and Player+ members can edit a pin’s label, linked entry and colour, or delete it from this list.'
    }
];

const SHELL_TOPICS: readonly IHelpTopic[] = [
    {
        id: 'search',
        category: HelpCategory.Navigation,
        title: 'Search the codex',
        body: 'Type at least two letters to search titles, excerpts and tags across every section, then pick a result to open it.'
    },
    {
        id: 'campaign-switcher',
        category: HelpCategory.Navigation,
        title: 'Switch campaign',
        body: 'Jump to another campaign you belong to, or go to All campaigns. Super admins see every campaign in this list.'
    },
    {
        id: 'account-menu',
        category: HelpCategory.Actions,
        title: 'Account',
        body: 'Open the members page, all campaigns or your account settings. DMs can also preview the player view, and you can sign out here.'
    },
    {
        id: 'sidebar-toggle',
        category: HelpCategory.Navigation,
        title: 'Sidebar',
        body: 'Collapse the sidebar to an icon rail to make room for content, or expand it again.'
    },
    {
        id: 'new-entry',
        category: HelpCategory.Editing,
        title: 'New entry',
        body: 'Create an entry in the current section. Fill in its title, status, tags, visibility and fields in the dialog, then write the body once it opens.'
    },
    {
        id: 'sections-nav',
        category: HelpCategory.Navigation,
        title: 'Sections',
        body: 'Jump between the codex sections. Most sections show how many entries they hold.'
    },
    {
        id: 'party-nav',
        category: HelpCategory.Navigation,
        title: 'Party',
        body: 'The shared inventory, the combat tracker and the members page. The tracker shows the current round while a fight is on.'
    },
    {
        id: 'preferences-nav',
        category: HelpCategory.Navigation,
        title: 'Preferences',
        body: 'Personal and campaign setup. Settings holds browser-local preferences such as the main color; Sections lets the Dungeon Master add, reorder and hide codex sections.'
    },
    {
        id: 'recent-entries',
        category: HelpCategory.Navigation,
        title: 'Recent entries',
        body: 'Entries you opened recently in the current section, for quick back-and-forth.'
    },
    {
        id: 'dice-roller',
        category: HelpCategory.Actions,
        title: 'Dice roller',
        body: 'Open the dice tray from any page. Pick one or more die types, adjust each amount and the modifier, then Roll. A single d20 roll can use advantage or disadvantage. Your recent rolls are kept in this browser only.'
    }
];

const SECTION_SETTINGS_TOPICS: readonly IHelpTopic[] = [
    {
        id: 'sections-settings',
        category: HelpCategory.Navigation,
        title: 'Section settings',
        body: 'Drag a row or use the arrows to reorder sections. The eye switch hides a section from players; built-in sections keep their fields and can only be hidden.'
    },
    {
        id: 'sections-add',
        category: HelpCategory.Editing,
        title: 'Add a section',
        body: 'Give the section a name and a Material icon, then add statuses and fields. Choose up to four extra fields to show as columns in the list view.'
    },
    {
        id: 'sections-delete',
        category: HelpCategory.Actions,
        title: 'Delete a custom section',
        body: 'Deleting a custom section also deletes its entries. Built-in sections cannot be deleted, only hidden. At least one section must stay visible.'
    }
];

const APPEARANCE_TOPICS: readonly IHelpTopic[] = [
    {
        id: 'appearance-settings',
        category: HelpCategory.Navigation,
        title: 'Settings',
        body: 'Personal preferences for this browser. They are stored locally on this device and do not affect other campaign members.'
    },
    {
        id: 'appearance-color',
        category: HelpCategory.Navigation,
        title: 'Main color',
        body: 'Choose the main color used across the app. Your choice is saved in this browser only.'
    }
];

const PAGE_TOPICS: Readonly<Record<HelpPage, readonly IHelpTopic[]>> = {
    [HelpPage.Section]: SECTION_TOPICS,
    [HelpPage.Entry]: ENTRY_TOPICS,
    [HelpPage.Inventory]: INVENTORY_TOPICS,
    [HelpPage.Combat]: COMBAT_TOPICS,
    [HelpPage.Members]: MEMBERS_TOPICS,
    [HelpPage.Maps]: MAPS_TOPICS,
    [HelpPage.Settings]: SECTION_SETTINGS_TOPICS,
    [HelpPage.Appearance]: APPEARANCE_TOPICS
};

// Page topics come first so the tour starts with what's specific to the current page.
export const helpTopicsFor = (page: HelpPage | null): readonly IHelpTopic[] =>
    page === null ? SHELL_TOPICS : [...PAGE_TOPICS[page], ...SHELL_TOPICS];
