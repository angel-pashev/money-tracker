import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { toast } from '@spartan-ng/brain/sonner';
import { AuthService } from '../../../core/auth/auth.service';
import { APP_CONFIG, isDemoMode } from '../../../core/config/app-config';
import { resetDemoData } from '../../../core/data/demo/demo-ledger.repository';
import { TRANSACTION_HEADERS } from '../../../core/data/sheets/sheet-mapping';
import { APP_VERSION } from '../../../core/changelog/changelog';
import { WhatsNew } from '../../../core/changelog/whats-new.service';
import { LedgerStore } from '../../../core/state/ledger.store';
import { ThemePreference, ThemeService } from '../../../core/theme/theme.service';
import { PushSettings } from '../components/push-settings/push-settings';
import { downloadFile, toCsv } from '../../../shared/utils/csv';
import { monthLabel, todayIso } from '../../../shared/utils/date.utils';

@Component({
  selector: 'app-settings-page',
  imports: [RouterLink, HlmCardImports, HlmButtonImports, PushSettings],
  templateUrl: './settings-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class SettingsPage {
  protected readonly auth = inject(AuthService);
  protected readonly store = inject(LedgerStore);
  private readonly router = inject(Router);
  private readonly config = inject(APP_CONFIG);
  protected readonly theme = inject(ThemeService);
  protected readonly whatsNew = inject(WhatsNew);
  protected readonly version = APP_VERSION;
  protected readonly canCloseMonth = !isDemoMode(this.config) && this.config.sheetLayout === 'grid';
  protected readonly sheetMonth = computed(() => {
    const month = this.store.writableMonth();
    return month ? monthLabel(month, this.config.locale) : null;
  });
  protected readonly themeOptions: { value: ThemePreference; label: string }[] = [
    { value: 'light', label: 'Светла' },
    { value: 'dark', label: 'Тъмна' },
    { value: 'system', label: 'Като устройството' },
  ];

  protected readonly spreadsheetUrl = this.config.spreadsheetId
    ? `https://docs.google.com/spreadsheets/d/${this.config.spreadsheetId}/edit`
    : null;

  protected exportCsv(): void {
    const rows = [...this.store.transactions()]
      .reverse()
      .map((t) => [
        t.id,
        t.date,
        t.type,
        t.amount,
        t.group,
        t.category,
        t.person,
        t.note,
        t.createdAt,
        t.createdBy,
      ]);
    downloadFile(`money-tracker-${todayIso()}.csv`, toCsv([...TRANSACTION_HEADERS], rows));
  }

  protected async reload(): Promise<void> {
    await this.store.load();
    if (this.store.status() === 'ready') toast.success('Данните са презаредени от таблицата');
  }

  protected async resetDemo(): Promise<void> {
    resetDemoData();
    await this.store.load();
    toast.success('Демо данните са нулирани');
  }

  protected signOut(): void {
    this.auth.signOut();
    void this.router.navigateByUrl('/login');
  }
}
