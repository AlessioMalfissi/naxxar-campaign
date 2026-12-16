import { EntryVisibility } from './entry-visibility.enum';
import { SectionId } from './i-section-definition';

export interface ICodexEntrySummary {
    id: string;
    section: SectionId;
    slug: string;
    path: string;
    title: string;
    status: string;
    tags: string[];
    favourite: boolean;
    visibility: EntryVisibility;
    author: string;
    updatedAt: string;
    fields: Record<string, string>;
    excerpt: string;
    imageUpdatedAt: string | null;
}

export interface ICodexEntry extends ICodexEntrySummary {
    body: string;
}

export interface ICodexReference {
    section: SectionId;
    slug: string;
    id: string;
}

export interface ICodexEntryFilter {
    section?: SectionId;
    status?: string;
    tags?: string[];
    query?: string;
    visibility?: EntryVisibility;
}
