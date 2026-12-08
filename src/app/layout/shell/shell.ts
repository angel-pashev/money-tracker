import { ChangeDetectionStrategy, Component, effect, inject } from '@angular/core';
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

  protected readonly nav = [
    { path: '/dashboard', label: 'Преглед', icon: 'lucideLayoutDashboard' },
    { path: '/transactions', label: 'Разходи', icon: 'lucideListOrdered' },
    { path: '/year', label: 'Година', icon: 'lucideChartColumn' },
    { path: '/settings', label: 'Настройки', icon: 'lucideSettings' },
  ];

  constructor() {
    const store = inject(LedgerStore);
    if (store.status() === 'idle') void store.load();
    inject(WhatsNew).showIfNew();
    // Re-sends this phone's push address and reminders when they changed.
    inject(PushNotifications);

    // Session expired or signed out somewhere: back to the login page.
    effect(() => {
      if (!this.auth.isSignedIn()) void this.router.navigateByUrl('/login');
    });
  }
}
