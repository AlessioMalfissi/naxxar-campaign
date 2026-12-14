import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { MockStore, provideMockStore } from '@ngrx/store/testing';

import { CampaignContextService } from '@core/services/campaign-context.service';
import { selectDefaultSection, selectSectionsResolved } from '@store/codex/codex.selectors';
import { CampaignHomeComponent } from './campaign-home.component';

describe('CampaignHomeComponent', () => {
    let fixture: ComponentFixture<CampaignHomeComponent>;
    let store: MockStore;
    let router: { navigate: jest.Mock };
    let campaignContext: CampaignContextService;

    const create = async (resolved = true, section: string | null = 'story', slug: string | null = 'naxxar') => {
        await TestBed.configureTestingModule({
            imports: [CampaignHomeComponent],
            providers: [provideMockStore({ initialState: {} }), { provide: Router, useValue: router }]
        }).compileComponents();

        store = TestBed.inject(MockStore);
        store.overrideSelector(selectSectionsResolved, resolved);
        store.overrideSelector(selectDefaultSection, section);

        campaignContext = TestBed.inject(CampaignContextService);
        campaignContext.slug.set(slug);

        fixture = TestBed.createComponent(CampaignHomeComponent);
        fixture.detectChanges();
    };

    beforeEach(() => {
        router = { navigate: jest.fn().mockResolvedValue(true) };
    });

    it('should open the first visible section once the section list resolves', async () => {
        // Act
        await create();

        // Assert
        expect(router.navigate).toHaveBeenCalledWith(['/campaigns', 'naxxar', 'story'], { replaceUrl: true });
    });

    it('should wait for the section list before deciding the destination', async () => {
        // Act
        await create(false);

        // Assert
        expect(router.navigate).not.toHaveBeenCalled();
    });

    it('should not navigate without an active campaign', async () => {
        // Act
        await create(true, 'story', null);

        // Assert
        expect(router.navigate).not.toHaveBeenCalled();
    });

    it('should not navigate when no section is visible', async () => {
        // Act
        await create(true, null);

        // Assert
        expect(router.navigate).not.toHaveBeenCalled();
    });
});
