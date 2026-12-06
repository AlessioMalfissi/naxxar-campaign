import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { CookieNoticeComponent } from '@shared/cookie-notice/cookie-notice.component';

@Component({
    selector: 'cdx-root',
    standalone: true,
    imports: [RouterOutlet, CookieNoticeComponent],
    template: '<router-outlet /><cdx-cookie-notice />',
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class AppComponent {}
