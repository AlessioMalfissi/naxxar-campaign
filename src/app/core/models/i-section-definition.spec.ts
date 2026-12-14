import { CodexSection } from './codex-section.enum';
import { DEFAULT_SECTION_DEFINITIONS, findSectionIn } from './i-section-definition';

const definitionOf = (section: CodexSection) => {
    const definition = findSectionIn(DEFAULT_SECTION_DEFINITIONS, section);
    if (definition === null) {
        throw new Error(`Missing built-in section: ${section}`);
    }
    return definition;
};

describe('sectionDefinitions', () => {
    it('should give player entries a free-text gender field after race', () => {
        // Arrange
        const definition = definitionOf(CodexSection.Players);

        // Act
        const keys = definition.fields.map((field) => field.key);
        const gender = definition.fields.find((field) => field.key === 'gender');

        // Assert
        expect(gender).toEqual({ key: 'gender', label: 'Gender', kind: 'text' });
        expect(keys.indexOf('gender') === keys.indexOf('race') + 1).toBe(true);
    });

    it('should not add a gender field to other sections', () => {
        // Arrange
        const others = Object.values(CodexSection).filter((section) => section !== CodexSection.Players);

        // Act
        const withGender = others.filter((section) =>
            definitionOf(section).fields.some((field) => field.key === 'gender')
        );

        // Assert
        expect(withGender.length).toBe(0);
    });

    it('should define house rules with no extra fields', () => {
        // Arrange
        const definition = definitionOf(CodexSection.HouseRules);

        // Act
        const { label, icon, fields, listColumns } = definition;

        // Assert
        expect(label).toBe('House rules');
        expect(icon).toBe('gavel');
        expect(fields).toEqual([]);
        expect(listColumns).toEqual([]);
    });

    it('should return null for an unknown section', () => {
        // Act
        const definition = findSectionIn(DEFAULT_SECTION_DEFINITIONS, 'unknown');

        // Assert
        expect(definition).toBeNull();
    });
});
