export const SECTIONS = ['npcs', 'players', 'places', 'organizations', 'story', 'rules'];

// Sections whose entries can carry a portrait/cover image.
export const IMAGE_SECTIONS = ['npcs', 'players', 'places', 'organizations'];

export const isValidSection = (section) => SECTIONS.includes(section);

export const supportsSectionImage = (section) => IMAGE_SECTIONS.includes(section);
