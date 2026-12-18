import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { HlmAlertImports } from '@spartan-ng/helm/alert';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmSpinnerImports } from '@spartan-ng/helm/spinner';
import { AuthService } from '../../core/auth/auth.service';
import { APP_CONFIG } from '../../core/config/app-config';
import { blankWorkbook } from '../../core/data/grid/blank-workbook';
import { categoryRows } from '../../core/data/grid/grid-layout';
import { GridLedgerRepository } from '../../core/data/grid/grid-ledger.repository';
import { layoutProblems } from '../../core/data/grid/layout-check';
import { parseSheetId, SheetConnection } from '../../core/data/sheets/sheet-connection';
import { SheetsApi } from '../../core/data/sheets/sheets-api';
import { LedgerStore } from '../../core/state/ledger.store';
import { currentMonthKey, monthLabel } from '../../shared/utils/date.utils';

interface CheckedSheet {
  id: string;
  title: string;
  month: string;
  categories: number;
}

/**
 * Picks the spreadsheet for this device: paste a link (checked first, read only) or
 * create an empty one. Opens by itself when the account can't open the current sheet.
 */
@Component({
  selector: 'app-connect-page',
  imports: [
    RouterLink,
    HlmCardImports,
    HlmButtonImports,
    HlmAlertImports,
    HlmInputImports,
    HlmLabelImports,
    HlmSpinnerImports,
  ],
  templateUrl: './connect-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class ConnectPage {
  protected readonly auth = inject(AuthService);
  protected readonly store = inject(LedgerStore);
  private readonly router = inject(Router);
  private readonly api = inject(SheetsApi);
  private readonly repository = inject(GridLedgerRepository);
  private readonly connection = inject(SheetConnection);
  private readonly window = inject(DOCUMENT).defaultView!;
  private readonly locale = inject(APP_CONFIG).locale;

  protected readonly busy = signal<'check' | 'create' | null>(null);
  protected readonly problems = signal<string[]>([]);
  protected readonly checked = signal<CheckedSheet | null>(null);

  protected async check(link: string): Promise<void> {
    const id = parseSheetId(link);
    if (!id) {
      this.checked.set(null);
      this.problems.set(['Това не прилича на линк към Google таблица.']);
      return;
    }
    await this.run('check', async () => {
      const { title, month, grid, tabs } = await this.repository.readWorkbook(id);
      const problems = layoutProblems(grid, tabs, month);
      if (problems.length || !month) {
        this.problems.set(problems);
        return;
      }
      this.checked.set({
        id,
        title,
        month: monthLabel(month, this.locale),
        categories: categoryRows(grid.formulas).length,
      });
    });
  }

  protected async create(): Promise<void> {
    await this.run('create', async () => {
      this.connect(await this.api.create(blankWorkbook('Money Tracker', currentMonthKey())));
    });
  }

  /** A full page load, so no data of the previous spreadsheet stays in memory. */
  protected connect(id: string): void {
    this.connection.save(id);
    this.window.location.assign('/dashboard');
  }

  protected signOut(): void {
    this.auth.signOut();
    void this.router.navigateByUrl('/login');
  }

  private async run(action: 'check' | 'create', work: () => Promise<void>): Promise<void> {
    this.busy.set(action);
    this.problems.set([]);
    this.checked.set(null);
    try {
      await work();
    } catch (error) {
      this.problems.set([error instanceof Error ? error.message : 'Нещо се обърка']);
    } finally {
      this.busy.set(null);
    }
  }
}
