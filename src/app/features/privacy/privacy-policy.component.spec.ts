import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MockStore, provideMockStore } from '@ngrx/store/testing';

import { selectConfig } from '@store/auth/auth.selectors';
import { PrivacyPolicyComponent } from './privacy-policy.component';

describe('PrivacyPolicyComponent', () => {
    let fixture: ComponentFixture<PrivacyPolicyComponent>;
    let store: MockStore;

    const create = async (config = {}): Promise<void> => {
        await TestBed.configureTestingModule({
            imports: [PrivacyPolicyComponent],
            providers: [provideMockStore({ initialState: {} }), provideRouter([])]
        }).compileComponents();

        store = TestBed.inject(MockStore);
        store.overrideSelector(selectConfig, {
            googleClientId: null,
            privacyContactEmail: 'privacy@example.com',
            privacyControllerName: 'Example Operator',
            privacyPolicyVersion: '2026-12-04',
            privacyPolicyEffectiveDate: '4 December 2026',
            ...config
        });
        fixture = TestBed.createComponent(PrivacyPolicyComponent);
        fixture.detectChanges();
    };

    it('should render the controller and privacy contact', async () => {
        await create();

        expect(fixture.nativeElement.textContent).toContain('Example Operator');
        expect(fixture.nativeElement.textContent).toContain('privacy@example.com');
    });

    it('should explain the essential session cookie and data rights', async () => {
        await create();

        expect(fixture.nativeElement.textContent).toContain('naxxar_session');
        expect(fixture.nativeElement.textContent).toContain('download a copy of your account data');
        expect(fixture.nativeElement.textContent).toContain('Account settings');
    });
});
