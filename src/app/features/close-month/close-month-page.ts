import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmAlertImports } from '@spartan-ng/helm/alert';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmSkeletonImports } from '@spartan-ng/helm/skeleton';
import { HlmSpinnerImports } from '@spartan-ng/helm/spinner';
import { APP_CONFIG, isDemoMode } from '../../core/config/app-config';
import { MonthCloser } from '../../core/data/grid/month-closer.service';
import { ClosingPlan } from '../../core/data/grid/month-closing';
import { UnsavedEntries } from '../../core/state/unsaved-entries';
import { LedgerStore } from '../../core/state/ledger.store';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { monthLabel } from '../../shared/utils/date.utils';

/** Preview of "close the month", then one confirmed write. */
@Component({
  selector: 'app-close-month-page',
  imports: [
    RouterLink,
    MoneyPipe,
    HlmAlertImports,
    HlmButtonImports,
    HlmCardImports,
    HlmSkeletonImports,
    HlmSpinnerImports,
  ],
  templateUrl: './close-month-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class CloseMonthPage {
  private readonly closer = inject(MonthCloser);
  private readonly store = inject(LedgerStore);
  private readonly router = inject(Router);
  private readonly config = inject(APP_CONFIG);
  private readonly locale = this.config.locale;

  /** Only the `Общи` grid layout has months to close. */
  protected readonly supported = !isDemoMode(this.config) && this.config.sheetLayout === 'grid';
  /** Entries still only on this device: once the month is closed they couldn't go into it. */
  protected readonly unsaved = inject(UnsavedEntries).entries;
  protected readonly plan = signal<ClosingPlan | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly confirming = signal(false);

  protected readonly monthName = computed(() => {
    const plan = this.plan();
    return plan ? monthLabel(plan.month, this.locale) : '';
  });
  protected readonly isDecember = computed(() => this.plan()?.month.endsWith('-12') ?? false);
  protected readonly nextYear = computed(() => Number(this.plan()?.month.slice(0, 4)) + 1);
  protected readonly spent = computed(() => this.plan()?.lines.filter((l) => l.amount > 0) ?? []);
  protected readonly emptyNames = computed(() =>
    (this.plan()?.lines ?? [])
      .filter((l) => !l.amount)
      .map((l) => l.name)
      .join(', '),
  );

  constructor() {
    if (this.supported) void this.loadPreview();
  }

  protected async loadPreview(): Promise<void> {
    this.error.set(null);
    this.confirming.set(false);
    try {
      this.plan.set(await this.closer.preview());
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Прегледът не се зареди');
    }
  }

  protected async close(): Promise<void> {
    const plan = this.plan();
    if (!plan || this.busy() || this.unsaved().length) return;
    if (!this.confirming()) {
      this.confirming.set(true);
      return;
    }
    this.busy.set(true);
    try {
      const newTab = await this.closer.close(plan);
      toast.success(
        newTab
          ? `${this.monthName()} е приключен. Създаден е раздел „${newTab}“.`
          : `${this.monthName()} е приключен.`,
      );
      await this.store.load();
      await this.router.navigateByUrl('/dashboard');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Неуспешно приключване');
      await this.loadPreview();
    } finally {
      this.busy.set(false);
    }
  }
}
