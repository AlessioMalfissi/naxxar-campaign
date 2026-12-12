import { EntryVisibility, ICombatCondition, SectionFieldKind } from '@core/models';

export interface IConfirmModalData {
    title: string;
    message: string;
    confirmLabel: string;
    cancelLabel: string;
    danger: boolean;
}

export interface IPromptModalData {
    title: string;
    label: string;
    placeholder: string;
    confirmLabel: string;
}

export interface IMapDetailsModalData {
    title: string;
    confirmLabel: string;
    name: string;
    description: string;
}

export interface IMapDetailsResult {
    name: string;
    description: string;
}

export interface ICreateEntryFieldConfig {
    key: string;
    label: string;
    kind: SectionFieldKind;
}

export interface ICreateEntryResult {
    title: string;
    status: string;
    tags: string[];
    visibility: EntryVisibility;
    fields: Record<string, string>;
}

export interface ICreateEntryModalData {
    title: string;
    statuses: string[];
    fields: ICreateEntryFieldConfig[];
    confirmLabel: string;
    values?: ICreateEntryResult;
    // Player+ accounts may only work with entries visible to players, so the DM-only option is hidden.
    canSetDmVisibility?: boolean;
}

export interface IConditionModalData {
    title: string;
    suggestions: readonly string[];
    confirmLabel: string;
    // Pre-fills the form when editing a condition the combatant already has.
    condition?: ICombatCondition;
}
