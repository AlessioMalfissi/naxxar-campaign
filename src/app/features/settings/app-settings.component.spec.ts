import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';

import { CampaignContextService } from '@core/services/campaign-context.service';
import { THEME_STORAGE_KEY } from '@core/services/theme.service';
import { AppSettingsComponent } from './app-settings.component';

describe('AppSettingsComponent', () => {
    let fixture: ComponentFixture<AppSettingsComponent>;
    let component: AppSettingsComponent;
    let router: { navigate: jest.Mock };

    const create = async (): Promise<void> => {
        await TestBed.configureTestingModule({
            imports: [AppSettingsComponent, NoopAnimationsModule],
            providers: [
                provideRouter([]),
                { provide: Router, useValue: router },
                { provide: CampaignContextService, useValue: { slug: () => 'naxxar' } }
            ]
        }).compileComponents();

        fixture = TestBed.createComponent(AppSettingsComponent);
        component = fixture.componentInstance;
        fixture.detectChanges();
    };

    beforeEach(() => {
        localStorage.clear();
        document.documentElement.removeAttribute('data-theme');
        router = { navigate: jest.fn().mockResolvedValue(true) };
    });

    afterEach(() => {
        localStorage.clear();
        document.documentElement.removeAttribute('data-theme');
    });

    it('should render the color options with green selected by default', async () => {
        // Act
        await create();
        const options = fixture.nativeElement.querySelectorAll('.cdx-appearance-option') as NodeListOf<HTMLElement>;
        const checked = fixture.nativeElement.querySelector(
            'input[name="appearance-color"]:checked'
        ) as HTMLInputElement;

        // Assert
        expect(options.length).toBe(5);
        expect(checked.value).toBe('green');
        expect(options[0].textContent).toContain('Green');
    });

    it('should persist and apply the selected color', async () => {
        // Arrange
        await create();
        const blue = fixture.nativeElement.querySelector('input[value="blue"]') as HTMLInputElement;

        // Act
        blue.click();
        fixture.detectChanges();

        // Assert
        expect(component['theme']()).toBe('blue');
        expect(document.documentElement.getAttribute('data-theme')).toBe('blue');
        expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('blue');
        expect(fixture.nativeElement.querySelector('.cdx-appearance-option-active')?.textContent ?? '').toContain(
            'Blue'
        );
    });

    it('should navigate back to the campaign codex', async () => {
        // Arrange
        await create();
        const back = fixture.nativeElement.querySelector('.cdx-settings-back') as HTMLButtonElement;

        // Act
        back.click();

        // Assert
        expect(router.navigate).toHaveBeenCalledWith(['/campaigns', 'naxxar']);
    });
});
