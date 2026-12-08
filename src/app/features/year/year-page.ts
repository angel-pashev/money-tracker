import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronLeft, lucideChevronRight } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { monthlySeries } from '../../core/analytics/ledger-analytics';
import {
  availableYears,
  change,
  cumulativeSavings,
  groupsByMonth,
  yearTotals,
} from '../../core/analytics/year-analytics';
import { APP_CONFIG } from '../../core/config/app-config';
import { LedgerStore } from '../../core/state/ledger.store';
import { LedgerState } from '../../shared/components/ledger-state/ledger-state';
import { StatCard } from '../../shared/components/stat-card/stat-card';
import { createMoneyFormatter, MoneyPipe } from '../../shared/pipes/money.pipe';
import { currentMonthKey, monthLabel } from '../../shared/utils/date.utils';
import { CashflowChart } from '../dashboard/components/cashflow-chart/cashflow-chart';
import { SavingsChart } from './components/savings-chart/savings-chart';

/** A year at a glance, compared with the year before, plus savings over all years. */
@Component({
  selector: 'app-year-page',
  imports: [
    NgIcon,
    MoneyPipe,
    HlmButtonImports,
    HlmCardImports,
    LedgerState,
    StatCard,
    CashflowChart,
    SavingsChart,
  ],
  providers: [provideIcons({ lucideChevronLeft, lucideChevronRight })],
  templateUrl: './year-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class YearPage {
  private readonly store = inject(LedgerStore);
  private readonly config = inject(APP_CONFIG);
  private readonly money = createMoneyFormatter(this.config);
  private readonly transactions = this.store.transactions;
  private readonly today = currentMonthKey();

  protected readonly years = computed(() => availableYears(this.transactions()));
  protected readonly year = linkedSignal(() => this.years()[0] ?? Number(this.today.slice(0, 4)));

  /** Up to which month the selected year counts (the whole year once it's over). */
  private readonly lastMonth = computed(() =>
    this.year() === Number(this.today.slice(0, 4)) ? this.today : `${this.year()}-12`,
  );
  /** Shown when only part of the year is compared with the same months last year. */
  protected readonly periodNote = computed(() =>
    this.lastMonth().endsWith('-12')
      ? null
      : `януари – ${monthLabel(this.lastMonth(), this.config.locale).split(' ')[0].toLowerCase()}`,
  );

  protected readonly monthNames = Array.from({ length: 12 }, (_, i) =>
    monthLabel(`2000-${String(i + 1).padStart(2, '0')}`, this.config.locale, 'short'),
  );

  protected readonly totals = computed(() => yearTotals(this.transactions(), this.year()));
  private readonly previous = computed(() =>
    yearTotals(this.transactions(), this.year() - 1, this.lastMonth()),
  );

  protected readonly stats = computed(() => {
    const now = this.totals();
    const before = this.previous();
    const vs = (current: number, previous: number) => {
      const c = change(current, previous);
      return c === null
        ? undefined
        : `${c >= 0 ? '+' : ''}${Math.round(c * 100)}% спрямо ${this.year() - 1}`;
    };
    return [
      {
        label: 'Приходи',
        value: this.money(now.income),
        tone: 'default' as const,
        hint: vs(now.income, before.income),
      },
      {
        label: 'Разходи',
        value: this.money(now.expenses),
        tone: 'default' as const,
        hint: vs(now.expenses, before.expenses),
      },
      {
        label: 'Спестено',
        value: this.money(now.net),
        tone: now.net >= 0 ? ('positive' as const) : ('negative' as const),
        hint: before.income ? `${this.money(before.net)} за ${this.year() - 1}` : undefined,
      },
      {
        label: 'Дял спестени',
        value: now.rate === null ? '-' : `${Math.round(now.rate * 100)}%`,
        tone: 'default' as const,
        hint:
          before.rate === null
            ? undefined
            : `${Math.round(before.rate * 100)}% за ${this.year() - 1}`,
      },
    ];
  });

  protected readonly months = computed(() =>
    monthlySeries(this.transactions(), this.lastMonth(), Number(this.lastMonth().slice(5))),
  );

  protected readonly groups = computed(() =>
    groupsByMonth(this.transactions(), this.year(), this.lastMonth()).map((row) => ({
      ...row,
      change: change(row.total, row.previousTotal),
    })),
  );
  protected readonly columnTotals = computed(() =>
    Array.from({ length: 12 }, (_, m) => this.groups().reduce((s, r) => s + r.months[m], 0)),
  );

  protected readonly savings = computed(() => cumulativeSavings(this.transactions(), this.today));
  protected readonly perYear = computed(() =>
    availableYears(this.transactions()).map((y) => yearTotals(this.transactions(), y)),
  );

  protected shift(delta: number): void {
    const years = this.years();
    const index = years.indexOf(this.year()) - delta; // newest first
    if (index >= 0 && index < years.length) this.year.set(years[index]);
  }

  protected canShift(delta: number): boolean {
    const index = this.years().indexOf(this.year()) - delta;
    return index >= 0 && index < this.years().length;
  }

  protected rateLabel(rate: number): string {
    return `${Math.round(rate * 100)}%`;
  }

  protected percent(value: number | null): string {
    return value === null ? '' : `${value >= 0 ? '+' : ''}${Math.round(value * 100)}%`;
  }
}
