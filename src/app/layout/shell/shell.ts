import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideChartColumn,
  lucideLayoutDashboard,
  lucideListOrdered,
  lucideMoon,
  lucidePlus,
  lucideSettings,
  lucideSun,
} from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { AuthService } from '../../core/auth/auth.service';
import { WhatsNew } from '../../core/changelog/whats-new.service';
import { PushNotifications } from '../../core/push/push-notifications.service';
import { LedgerStore } from '../../core/state/ledger.store';
import { WhatsNewDialog } from '../../shared/components/whats-new-dialog/whats-new-dialog';
import { ThemeService } from '../../core/theme/theme.service';
import { TransactionFormSheet } from '../../features/transactions/components/transaction-form-sheet/transaction-form-sheet';
import { TransactionEditor } from '../../features/transactions/transaction-editor.service';
import { UnsavedBanner } from './unsaved-banner/unsaved-banner';
import { openAddFormFromLinks } from './quick-add-links';

@Component({
  selector: 'app-shell',
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    NgIcon,
    HlmButtonImports,
    TransactionFormSheet,
    WhatsNewDialog,
    UnsavedBanner,
  ],
  providers: [
    provideIcons({
      lucideLayoutDashboard,
      lucideListOrdered,
      lucideChartColumn,
      lucideSettings,
      lucidePlus,
      lucideMoon,
      lucideSun,
    }),
  ],
  templateUrl: './shell.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Shell {
  protected readonly auth = inject(AuthService);
  protected readonly editor = inject(TransactionEditor);
  protected readonly theme = inject(ThemeService);
  private readonly router = inject(Router);
  private readonly store = inject(LedgerStore);
  protected readonly renewing = signal(false);

  protected readonly nav = [
    { path: '/dashboard', label: 'Преглед', icon: 'lucideLayoutDashboard' },
    { path: '/transactions', label: 'Разходи', icon: 'lucideListOrdered' },
    { path: '/year', label: 'Година', icon: 'lucideChartColumn' },
    { path: '/settings', label: 'Настройки', icon: 'lucideSettings' },
  ];

  constructor() {
    const store = this.store;
    if (store.status() === 'idle') void store.load();
    openAddFormFromLinks();

    // The first load failed because the Google token had run out: load again once renewed.
    effect(() => {
      if (!this.auth.sessionExpired() && store.loadNeedsSession()) void store.load();
    });
    // This account can't open the spreadsheet: ask for its own one.
    effect(() => {
      if (store.noAccess()) void this.router.navigateByUrl('/connect');
    });
    inject(WhatsNew).showIfNew();
    // Re-sends this phone's push address and reminders when they changed.
    inject(PushNotifications);

    // Signed out (here or in another tab): back to the login page.
    effect(() => {
      if (!this.auth.isSignedIn()) void this.router.navigateByUrl('/login');
    });
  }

  /** The "Продължи" button: a tap, so the browser allows Google's popup. */
  protected async renew(): Promise<void> {
    this.renewing.set(true);
    try {
      await this.auth.renew();
    } catch {
      // Popup closed or blocked: the button stays, signing out is in Settings.
    } finally {
      this.renewing.set(false);
    }
  }
}
