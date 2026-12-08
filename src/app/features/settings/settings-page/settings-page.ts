import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { toast } from '@spartan-ng/brain/sonner';
import { AuthService } from '../../../core/auth/auth.service';
import { APP_CONFIG } from '../../../core/config/app-config';
import { resetDemoData } from '../../../core/data/demo/demo-ledger.repository';
import { TRANSACTION_HEADERS } from '../../../core/data/sheets/sheet-mapping';
import { LedgerStore } from '../../../core/state/ledger.store';
import { downloadFile, toCsv } from '../../../shared/utils/csv';
import { todayIso } from '../../../shared/utils/date.utils';

@Component({
  selector: 'app-settings-page',
  imports: [HlmCardImports, HlmButtonImports],
  templateUrl: './settings-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class SettingsPage {
  protected readonly auth = inject(AuthService);
  protected readonly store = inject(LedgerStore);
  private readonly router = inject(Router);
  private readonly config = inject(APP_CONFIG);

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
    if (this.store.status() === 'ready') toast.success('Data reloaded from the spreadsheet');
  }

  protected async resetDemo(): Promise<void> {
    resetDemoData();
    await this.store.load();
    toast.success('Demo data reset');
  }

  protected signOut(): void {
    this.auth.signOut();
    void this.router.navigateByUrl('/login');
  }
}
