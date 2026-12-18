import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { BreakpointObserver } from '@angular/cdk/layout';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { Store } from '@ngrx/store';
import { filter, map } from 'rxjs';

import { CodexSection, findSectionIn, ICodexEntrySummary, SectionId } from '@core/models';
import { CampaignContextService } from '@core/services/campaign-context.service';
import { TABLET_AND_BELOW_QUERY } from '@core/utils/viewport.util';
import { ICreateEntryResult } from '@shared/modal/i-modal';
import { ModalService } from '@shared/modal/modal.service';
import * as CodexActions from '@store/codex/codex.actions';
import {
    selectActiveSection,
    selectCanEditEntries,
    selectCanManageSections,
    selectPlayerMode,
    selectRecentEntries,
    selectSectionCounts,
    selectSections,
    selectSidebarCollapsed,
    selectVisibleSections
} from '@store/codex/codex.selectors';
import { selectCombatInProgress, selectCombatRound } from '@store/combat/combat.selectors';
import { selectInventoryItemCount } from '@store/inventory/inventory.selectors';

const EMPTY_COUNTS: Record<string, number> = {};

@Component({
    selector: 'cdx-codex-sidebar',
    standalone: true,
    imports: [RouterLink, MatButtonModule, MatIconModule, MatTooltipModule],
    templateUrl: './codex-sidebar.component.html',
    styleUrl: './codex-sidebar.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class CodexSidebarComponent {
    private readonly store = inject(Store);
    private readonly router = inject(Router);
    private readonly campaignContext = inject(CampaignContextService);
    private readonly modalService = inject(ModalService);
    private readonly destroyRef = inject(DestroyRef);
    private readonly breakpointObserver = inject(BreakpointObserver);

    protected readonly sections = toSignal(this.store.select(selectVisibleSections), { initialValue: [] });
    protected readonly allSections = toSignal(this.store.select(selectSections), { initialValue: [] });
    protected readonly slug = this.campaignContext.slug;
    protected readonly counts = toSignal(this.store.select(selectSectionCounts), { initialValue: EMPTY_COUNTS });
    protected readonly activeSection = toSignal(this.store.select(selectActiveSection), {
        initialValue: CodexSection.Npcs
    });
    protected readonly collapsed = toSignal(this.store.select(selectSidebarCollapsed), { initialValue: false });
    protected readonly playerMode = toSignal(this.store.select(selectPlayerMode), { initialValue: false });
    protected readonly canEditEntries = toSignal(this.store.select(selectCanEditEntries), { initialValue: false });
    protected readonly canManageSections = toSignal(this.store.select(selectCanManageSections), {
        initialValue: false
    });
    protected readonly recentEntries = toSignal(this.store.select(selectRecentEntries), { initialValue: [] });
    protected readonly inventoryCount = toSignal(this.store.select(selectInventoryItemCount), { initialValue: 0 });
    protected readonly combatInProgress = toSignal(this.store.select(selectCombatInProgress), { initialValue: false });
    protected readonly combatRound = toSignal(this.store.select(selectCombatRound), { initialValue: 0 });

    /*
     * The router's `url` getter is a plain, non-reactive property - reading it directly in this
     * OnPush component's template can leave stale highlighting after a navigation that doesn't
     * also change a store-driven signal (e.g. clicking into a route, like Inventory, that no
     * codex selector reacts to). Tracking NavigationEnd as a signal keeps the active-route state
     * in Angular's reactivity graph so the sidebar re-renders on every navigation.
     */
    private readonly currentUrl = toSignal(
        this.router.events.pipe(
            filter((event): event is NavigationEnd => event instanceof NavigationEnd),
            map((event) => event.urlAfterRedirects)
        ),
        { initialValue: this.router.url }
    );

    protected readonly activeSectionLabel = computed<string>(
        () => findSectionIn(this.allSections(), this.activeSection())?.label ?? ''
    );

    constructor() {
        // On phones and tablets the expanded sidebar overlays the page, so a navigation from one
        // of its links should put it away again instead of leaving it covering the new route.
        this.router.events
            .pipe(
                filter((event): event is NavigationEnd => event instanceof NavigationEnd),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe(() => {
                if (!this.collapsed() && this.breakpointObserver.isMatched(TABLET_AND_BELOW_QUERY)) {
                    this.store.dispatch(CodexActions.sidebarCollapsedSet({ collapsed: true }));
                }
            });
    }

    protected countFor(section: SectionId): number {
        return this.counts()[section] ?? 0;
    }

    protected isActiveEntry(entry: ICodexEntrySummary): boolean {
        const slug = this.slug();
        return slug !== null && this.currentUrl().endsWith(`/campaigns/${slug}/${entry.section}/${entry.slug}`);
    }

    protected isInventoryActive(): boolean {
        return this.isCampaignPageActive('inventory');
    }

    protected isCombatActive(): boolean {
        return this.isCampaignPageActive('combat');
    }

    protected isMembersActive(): boolean {
        return this.isCampaignPageActive('members');
    }

    protected isMapsActive(): boolean {
        return this.isCampaignPageActive('maps');
    }

    protected isSectionSettingsActive(): boolean {
        return this.isCampaignPageActive('settings/sections');
    }

    protected isAppearanceSettingsActive(): boolean {
        return this.isCampaignPageActive('settings/appearance');
    }

    protected isSectionActive(section: SectionId): boolean {
        return (
            section === this.activeSection() &&
            !this.isInventoryActive() &&
            !this.isCombatActive() &&
            !this.isMembersActive() &&
            !this.isMapsActive() &&
            !this.isSectionSettingsActive() &&
            !this.isAppearanceSettingsActive()
        );
    }

    protected closeSidebar(): void {
        this.store.dispatch(CodexActions.sidebarToggled());
    }

    protected createEntry(): void {
        if (!this.canEditEntries()) {
            return;
        }

        const section = this.activeSection();
        const definition = findSectionIn(this.allSections(), section);
        if (definition === null) {
            return;
        }

        this.modalService
            .createEntry({
                title: `New entry in ${definition.label}`,
                statuses: definition.statuses,
                fields: definition.fields,
                confirmLabel: 'Create entry',
                canSetDmVisibility: !this.playerMode()
            })
            .pipe(
                filter((result): result is ICreateEntryResult => result !== null),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe((result) => {
                this.store.dispatch(
                    CodexActions.createEntry.request({
                        section,
                        title: result.title,
                        status: result.status,
                        tags: result.tags,
                        visibility: result.visibility,
                        fields: result.fields
                    })
                );
            });
    }

    // Reads the slug and page segment from the current URL rather than trusting the shared
    // active-section state, which cannot distinguish section lists from fixed pages.
    private isCampaignPageActive(page: string): boolean {
        const slug = this.slug();
        return slug !== null && this.currentUrl().startsWith(`/campaigns/${slug}/${page}`);
    }
}
