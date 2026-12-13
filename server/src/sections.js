import { HttpError } from './http-error.js';
import { slugify } from './slugify.js';

export const MAX_SECTIONS = 30;
export const MAX_FIELDS = 20;
export const MAX_STATUSES = 20;
export const MAX_LIST_COLUMNS = 4;
export const MAX_LABEL_LENGTH = 40;
export const SECTION_ID_PATTERN = /^[a-z][a-z0-9-]{0,39}$/;
export const FIELD_KEY_PATTERN = /^[a-z][a-zA-Z0-9]{0,39}$/;
export const ICON_PATTERN = /^[a-z0-9_]{1,40}$/;

// Sections that collide with fixed campaign pages or the settings route.
export const RESERVED_SECTION_IDS = new Set(['api', 'combat', 'inventory', 'maps', 'members', 'party', 'settings']);

// Built-in definitions are owned by the application. Campaigns can hide and reorder them, but never
// change their IDs, labels, icons, statuses, fields or image support.
export const DEFAULT_SECTIONS = [
    {
        section: 'npcs',
        label: 'NPCs',
        icon: 'group',
        statuses: ['Alive', 'Dead', 'Missing', 'Unknown'],
        fields: [
            { key: 'race', label: 'Race', kind: 'text' },
            { key: 'role', label: 'Role', kind: 'text' },
            { key: 'affiliation', label: 'Affiliation', kind: 'reference' },
            { key: 'location', label: 'Location', kind: 'reference' },
            { key: 'disposition', label: 'Disposition', kind: 'text' },
            { key: 'firstAppearance', label: 'First appearance', kind: 'reference' }
        ],
        listColumns: ['race', 'role'],
        supportsImage: true,
        locked: true
    },
    {
        section: 'players',
        label: 'Players',
        icon: 'person',
        statuses: ['Active', 'Retired', 'Deceased'],
        fields: [
            { key: 'player', label: 'Player', kind: 'text' },
            { key: 'character', label: 'Character', kind: 'text' },
            { key: 'class', label: 'Class and level', kind: 'text' },
            { key: 'race', label: 'Race', kind: 'text' },
            { key: 'gender', label: 'Gender', kind: 'text' },
            { key: 'background', label: 'Background', kind: 'text' },
            { key: 'ties', label: 'Ties', kind: 'reference' }
        ],
        listColumns: ['player', 'class'],
        supportsImage: true,
        locked: true
    },
    {
        section: 'places',
        label: 'Places',
        icon: 'place',
        statuses: ['Visited', 'Unvisited', 'Destroyed'],
        fields: [
            { key: 'type', label: 'Type', kind: 'text' },
            { key: 'parent', label: 'Parent place', kind: 'reference' },
            { key: 'ruledBy', label: 'Ruled by', kind: 'reference' },
            { key: 'notableNpcs', label: 'Notable NPCs', kind: 'reference' }
        ],
        listColumns: ['type', 'ruledBy'],
        supportsImage: true,
        locked: true
    },
    {
        section: 'organizations',
        label: 'Organizations',
        icon: 'shield',
        statuses: ['Active', 'Disbanded', 'Hostile'],
        fields: [
            { key: 'type', label: 'Type', kind: 'text' },
            { key: 'headquarters', label: 'Headquarters', kind: 'reference' },
            { key: 'leader', label: 'Leader', kind: 'reference' },
            { key: 'members', label: 'Members', kind: 'text' },
            { key: 'standing', label: 'Party standing', kind: 'text' }
        ],
        listColumns: ['type', 'leader'],
        supportsImage: true,
        locked: true
    },
    {
        section: 'story',
        label: 'Story so far',
        icon: 'book',
        statuses: ['Draft', 'Published'],
        fields: [
            { key: 'session', label: 'Session', kind: 'text' },
            { key: 'inWorldDate', label: 'In-world date', kind: 'text' },
            { key: 'realDate', label: 'Real date', kind: 'date' },
            { key: 'attending', label: 'Attending', kind: 'text' }
        ],
        listColumns: ['session', 'realDate'],
        supportsImage: false,
        locked: true
    },
    {
        section: 'rules',
        label: 'House rules',
        icon: 'gavel',
        statuses: ['In force', 'Retired'],
        fields: [],
        listColumns: [],
        supportsImage: false,
        locked: true
    }
];

export const SECTIONS = DEFAULT_SECTIONS.map((section) => section.section);
export const IMAGE_SECTIONS = DEFAULT_SECTIONS.filter((section) => section.supportsImage).map(
    (section) => section.section
);

const BUILTIN_SECTION_IDS = new Set(SECTIONS);
const FIELD_KINDS = new Set(['text', 'reference', 'date']);

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const isBuiltInSection = (sectionId) => BUILTIN_SECTION_IDS.has(sectionId);

const cloneSection = (section) => ({
    ...section,
    statuses: [...section.statuses],
    fields: section.fields.map((field) => ({ ...field })),
    listColumns: [...section.listColumns]
});

const normalizeStoredCustom = (value) => {
    if (!isPlainObject(value)) {
        return null;
    }

    const section = typeof value.section === 'string' ? value.section.trim() : '';
    if (
        !SECTION_ID_PATTERN.test(section) ||
        RESERVED_SECTION_IDS.has(section) ||
        BUILTIN_SECTION_IDS.has(section)
    ) {
        return null;
    }

    const fields = Array.isArray(value.fields)
        ? value.fields
              .filter((field) => isPlainObject(field))
              .map((field) => ({
                  key: typeof field.key === 'string' ? field.key : '',
                  label: typeof field.label === 'string' ? field.label : '',
                  kind: FIELD_KINDS.has(field.kind) ? field.kind : 'text'
              }))
              .filter((field) => FIELD_KEY_PATTERN.test(field.key) && field.label.trim() !== '')
        : [];

    const fieldKeys = new Set(fields.map((field) => field.key));
    return {
        section,
        label: typeof value.label === 'string' ? value.label.trim() : '',
        icon: typeof value.icon === 'string' ? value.icon.trim() : '',
        statuses: Array.isArray(value.statuses)
            ? value.statuses.filter((status) => typeof status === 'string' && status.trim() !== '')
            : [],
        fields,
        listColumns: Array.isArray(value.listColumns)
            ? value.listColumns.filter((key) => typeof key === 'string' && fieldKeys.has(key))
            : [],
        supportsImage: value.supportsImage === true
    };
};

// Resolves the stored campaign view into a safe config. Bad or stale IDs are dropped rather than
// breaking every read. Missing built-ins and custom sections are appended so a future release can
// add a built-in without rewriting every campaign document.
const resolveStoredConfig = (campaign) => {
    const stored = isPlainObject(campaign?.sectionConfig) ? campaign.sectionConfig : {};

    const custom = [];
    const seenCustom = new Set();
    if (Array.isArray(stored.custom)) {
        for (const value of stored.custom) {
            const normalized = normalizeStoredCustom(value);
            if (normalized !== null && !seenCustom.has(normalized.section)) {
                seenCustom.add(normalized.section);
                custom.push(normalized);
            }
        }
    }

    const allIds = [...SECTIONS, ...custom.map((section) => section.section)];
    const knownIds = new Set(allIds);
    const order = [];
    const seenOrder = new Set();

    const rawOrder = Array.isArray(stored.order) ? stored.order : [];
    for (const id of [...rawOrder, ...allIds]) {
        if (typeof id === 'string' && knownIds.has(id) && !seenOrder.has(id)) {
            seenOrder.add(id);
            order.push(id);
        }
    }

    const hidden = [];
    const seenHidden = new Set();
    const rawHidden = Array.isArray(stored.hidden) ? stored.hidden : [];
    for (const id of rawHidden) {
        if (typeof id === 'string' && knownIds.has(id) && !seenHidden.has(id)) {
            seenHidden.add(id);
            hidden.push(id);
        }
    }

    return {
        order,
        hidden,
        custom,
        updatedAt: typeof stored.updatedAt === 'string' ? stored.updatedAt : null
    };
};

export const getCampaignSections = (campaign) => {
    const config = resolveStoredConfig(campaign);
    const byId = new Map();

    for (const section of DEFAULT_SECTIONS) {
        byId.set(section.section, {
            ...cloneSection(section),
            hidden: config.hidden.includes(section.section),
            custom: false,
            locked: true
        });
    }

    for (const section of config.custom) {
        byId.set(section.section, {
            ...cloneSection(section),
            hidden: config.hidden.includes(section.section),
            custom: true,
            locked: false
        });
    }

    return config.order.map((id) => byId.get(id)).filter((section) => section !== undefined);
};

export const getVisibleSections = (sections, role) =>
    role === 'dm' ? sections : sections.filter((section) => section.hidden !== true);

export const isValidSectionForCampaign = (sections, sectionId) =>
    sections.some((section) => section.section === sectionId);

export const isSectionAccessible = (sections, sectionId, role) => {
    const section = sections.find((candidate) => candidate.section === sectionId);
    if (section === undefined) {
        return false;
    }

    return role === 'dm' || section.hidden !== true;
};

export const supportsSectionImageForCampaign = (sections, sectionId) =>
    sections.find((section) => section.section === sectionId)?.supportsImage === true;

// IDs whose entries a role may read. DMs can read every section; everyone else is limited to the
// sections that are not hidden.
export const getAccessibleSectionIds = (sections, role) =>
    new Set(
        sections
            .filter((section) => isSectionAccessible(sections, section.section, role))
            .map((section) => section.section)
    );

export const getSectionConfigForWrite = (campaign) => resolveStoredConfig(campaign);

export const saveSectionConfig = async (campaigns, campaign, config) => {
    const updatedAt = new Date().toISOString();
    const sectionConfig = {
        order: config.order,
        hidden: config.hidden,
        custom: config.custom,
        updatedAt
    };

    await campaigns.replaceOne(
        { _id: campaign._id },
        { ...campaign, sectionConfig, updatedAt }
    );

    return sectionConfig;
};

const normalizeLabel = (value, fallback) => {
    const label = value === undefined ? fallback : typeof value === 'string' ? value.trim() : '';
    if (label.length < 1 || label.length > MAX_LABEL_LENGTH) {
        throw new HttpError(400, `Section labels must be 1-${MAX_LABEL_LENGTH} characters.`);
    }
    return label;
};

const normalizeIcon = (value, fallback) => {
    const icon = value === undefined ? fallback : typeof value === 'string' ? value.trim() : '';
    if (!ICON_PATTERN.test(icon)) {
        throw new HttpError(400, 'Choose a valid Material icon name.');
    }
    return icon;
};

const normalizeStatuses = (value, fallback) => {
    const raw = value === undefined ? fallback : value;
    if (!Array.isArray(raw)) {
        throw new HttpError(400, 'Statuses must be a list.');
    }
    if (raw.length > MAX_STATUSES) {
        throw new HttpError(400, `A section can have at most ${MAX_STATUSES} statuses.`);
    }

    const statuses = [];
    const seen = new Set();
    for (const item of raw) {
        const status = typeof item === 'string' ? item.trim() : '';
        if (status.length < 1 || status.length > MAX_LABEL_LENGTH) {
            throw new HttpError(400, `Statuses must be 1-${MAX_LABEL_LENGTH} characters.`);
        }
        if (!seen.has(status)) {
            seen.add(status);
            statuses.push(status);
        }
    }

    return statuses;
};

const normalizeFields = (value, fallback) => {
    const raw = value === undefined ? fallback : value;
    if (!Array.isArray(raw)) {
        throw new HttpError(400, 'Fields must be a list.');
    }
    if (raw.length > MAX_FIELDS) {
        throw new HttpError(400, `A section can have at most ${MAX_FIELDS} fields.`);
    }

    const fields = [];
    const seen = new Set();
    for (const item of raw) {
        if (!isPlainObject(item)) {
            throw new HttpError(400, 'Each field must have a key, label and kind.');
        }

        const key = typeof item.key === 'string' ? item.key.trim() : '';
        const label = typeof item.label === 'string' ? item.label.trim() : '';
        const kind = item.kind;
        if (!FIELD_KEY_PATTERN.test(key)) {
            throw new HttpError(400, 'Field keys must start with a letter and contain only letters and numbers.');
        }
        if (label.length < 1 || label.length > MAX_LABEL_LENGTH) {
            throw new HttpError(400, `Field labels must be 1-${MAX_LABEL_LENGTH} characters.`);
        }
        if (!FIELD_KINDS.has(kind)) {
            throw new HttpError(400, 'Field kind must be text, reference or date.');
        }
        if (seen.has(key)) {
            throw new HttpError(400, `Duplicate field key: ${key}.`);
        }

        seen.add(key);
        fields.push({ key, label, kind });
    }

    return fields;
};

const normalizeListColumns = (value, fields, fallback) => {
    const raw = value === undefined ? fallback : value;
    if (!Array.isArray(raw)) {
        throw new HttpError(400, 'List columns must be a list.');
    }
    if (raw.length > MAX_LIST_COLUMNS) {
        throw new HttpError(400, `A section can show at most ${MAX_LIST_COLUMNS} extra list columns.`);
    }

    const keys = new Set(fields.map((field) => field.key));
    const columns = [];
    const seen = new Set();
    for (const item of raw) {
        const key = typeof item === 'string' ? item.trim() : '';
        if (!keys.has(key)) {
            throw new HttpError(400, `Unknown list column: ${key}.`);
        }
        if (!seen.has(key)) {
            seen.add(key);
            columns.push(key);
        }
    }

    return columns;
};

export const normalizeNewCustomSection = (raw, existingIds) => {
    if (!isPlainObject(raw)) {
        throw new HttpError(400, 'A section is required.');
    }

    const label = normalizeLabel(raw.label, '');
    const requestedId = typeof raw.section === 'string' && raw.section.trim() !== '' ? raw.section.trim() : slugify(label);
    if (!SECTION_ID_PATTERN.test(requestedId)) {
        throw new HttpError(400, 'Section IDs must start with a letter and contain only lowercase letters, numbers and dashes.');
    }
    if (RESERVED_SECTION_IDS.has(requestedId) || BUILTIN_SECTION_IDS.has(requestedId)) {
        throw new HttpError(400, 'That section name is reserved.');
    }
    if (existingIds.has(requestedId)) {
        throw new HttpError(409, 'A section with that name already exists.');
    }

    const fields = normalizeFields(raw.fields, []);
    return {
        section: requestedId,
        label,
        icon: normalizeIcon(raw.icon, 'label'),
        statuses: normalizeStatuses(raw.statuses, []),
        fields,
        listColumns: normalizeListColumns(raw.listColumns, fields, []),
        supportsImage: raw.supportsImage === true
    };
};

export const normalizeCustomSectionUpdate = (raw, existing) => {
    if (!isPlainObject(raw)) {
        throw new HttpError(400, 'A section is required.');
    }

    if (raw.section !== undefined && raw.section !== existing.section) {
        throw new HttpError(400, 'Section IDs cannot be changed.');
    }

    const fields = normalizeFields(raw.fields, existing.fields);
    return {
        section: existing.section,
        label: normalizeLabel(raw.label, existing.label),
        icon: normalizeIcon(raw.icon, existing.icon),
        statuses: normalizeStatuses(raw.statuses, existing.statuses),
        fields,
        listColumns:
            raw.listColumns === undefined
                ? existing.listColumns.filter((key) => fields.some((field) => field.key === key))
                : normalizeListColumns(raw.listColumns, fields, existing.listColumns),
        supportsImage:
            raw.supportsImage === undefined ? existing.supportsImage === true : raw.supportsImage === true
    };
};

export const normalizeHiddenValue = (value) => {
    if (typeof value !== 'boolean') {
        throw new HttpError(400, 'The hidden flag must be true or false.');
    }
    return value;
};

export const normalizeOrder = (value, allIds) => {
    if (!Array.isArray(value)) {
        throw new HttpError(400, 'A section order is required.');
    }

    const order = [];
    const seen = new Set();
    for (const item of value) {
        const id = typeof item === 'string' ? item.trim() : '';
        if (!allIds.has(id)) {
            throw new HttpError(400, `Unknown section in order: ${id}.`);
        }
        if (seen.has(id)) {
            throw new HttpError(400, `Duplicate section in order: ${id}.`);
        }
        seen.add(id);
        order.push(id);
    }

    if (order.length !== allIds.size) {
        throw new HttpError(400, 'The section order must include every section.');
    }

    return order;
};

export const assertAtLeastOneVisible = (allIds, hidden) => {
    const hiddenSet = new Set(hidden);
    const visibleCount = [...allIds].filter((id) => !hiddenSet.has(id)).length;
    if (visibleCount < 1) {
        throw new HttpError(400, 'At least one section must stay visible.');
    }
};
