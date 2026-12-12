import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Route } from '@angular/router';

import { AppComponent } from './app.component';
import { APP_CONFIG } from './app.config';
import { APP_ROUTES } from './app.routes';

const findRoute = (routes: Route[], path: string): Route | undefined => routes.find((route) => route.path === path);

describe('AppComponent', () => {
    beforeEach(async () => {
        // Arrange
        await TestBed.configureTestingModule({
            imports: [AppComponent],
            providers: [provideRouter([])]
        }).compileComponents();
    });

    it('should render the routed outlet', () => {
        // Arrange
        const fixture = TestBed.createComponent(AppComponent);

        // Act
        fixture.detectChanges();

        // Assert
        expect(fixture.nativeElement.querySelector('router-outlet') !== null).toBe(true);
    });
});

describe('APP_ROUTES', () => {
    it('should send the bare path to the campaign picker', () => {
        // Arrange
        const root = findRoute(APP_ROUTES, '');

        // Act
        const redirect = root?.redirectTo;

        // Assert
        expect(redirect).toBe('campaigns');
        expect(root?.pathMatch).toBe('full');
    });

    it('should send an unknown path to the campaign picker', () => {
        // Arrange
        const wildcard = findRoute(APP_ROUTES, '**');

        // Act
        const redirect = wildcard?.redirectTo;

        // Assert
        expect(redirect).toBe('campaigns');
    });

    it('should lazily load the public privacy policy without a guard', async () => {
        // Arrange
        const privacy = findRoute(APP_ROUTES, 'privacy');

        // Act
        const component = await privacy?.loadComponent?.();

        // Assert
        expect(component?.name).toBe('PrivacyPolicyComponent');
        expect(privacy?.canActivate).toBeUndefined();
    });

    it('should lazily load the guest demo entry point', async () => {
        // Arrange
        const demo = findRoute(APP_ROUTES, 'demo');

        // Act
        const component = await demo?.loadComponent?.();

        // Assert
        expect(component?.name).toBe('GuestEntryComponent');
    });

    it('should lazily load the campaign shell and its children', async () => {
        // Arrange
        const campaign = findRoute(APP_ROUTES, 'campaigns/:campaignSlug');
        const children = campaign?.children ?? [];

        // Act
        const shell = await campaign?.loadComponent?.();
        const list = await findRoute(children, ':section')?.loadComponent?.();
        const detail = await findRoute(children, ':section/:slug')?.loadComponent?.();
        const inventory = await findRoute(children, 'inventory')?.loadComponent?.();
        const combat = await findRoute(children, 'combat')?.loadComponent?.();
        const members = await findRoute(children, 'members')?.loadComponent?.();
        const maps = await findRoute(children, 'maps')?.loadComponent?.();

        // Assert
        expect(shell?.name).toBe('CampaignShellComponent');
        expect(list?.name).toBe('SectionListComponent');
        expect(detail?.name).toBe('EntryDetailComponent');
        expect(inventory?.name).toBe('InventoryComponent');
        expect(combat?.name).toBe('CombatComponent');
        expect(members?.name).toBe('MembersComponent');
        expect(maps?.name).toBe('MapsComponent');
    });
});

describe('APP_CONFIG', () => {
    it('should bootstrap an application that can route', async () => {
        // Arrange
        TestBed.configureTestingModule({ providers: [...APP_CONFIG.providers] });

        // Act
        const router = TestBed.inject(Router);

        // Assert
        expect(router.config.length).toBe(APP_ROUTES.length);
    });
});
