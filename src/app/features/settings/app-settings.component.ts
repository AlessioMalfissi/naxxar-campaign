import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Router } from '@angular/router';

import { CampaignContextService } from '@core/services/campaign-context.service';
import { IThemeColorOption, ThemeColorId, ThemeService } from '@core/services/theme.service';

@Component({
    selector: 'cdx-app-settings',
    standalone: true,
    imports: [MatButtonModule, MatIconModule],
    templateUrl: './app-settings.component.html',
    styleUrl: './app-settings.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class AppSettingsComponent {
    private readonly themeService = inject(ThemeService);
    private readonly campaignContext = inject(CampaignContextService);
    private readonly router = inject(Router);

    protected readonly options: readonly IThemeColorOption[] = this.themeService.options;
    protected readonly theme = this.themeService.theme;

    protected selectTheme(id: ThemeColorId): void {
        this.themeService.setTheme(id);
    }

    protected openCampaign(): void {
        const slug = this.campaignContext.slug();
        if (slug !== null) {
            void this.router.navigate(['/campaigns', slug]);
        }
    }
}
