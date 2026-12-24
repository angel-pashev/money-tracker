import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HlmAlertImports } from '@spartan-ng/helm/alert';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import {
  categoryHistory,
  findExpenseCategory,
  isBusiness,
  matchingExpenses,
} from '../../../core/analytics/category-history';
import { buildInsights } from '../../../core/analytics/insights';
import {
  monthlySeries,
  monthTotals,
  savingsRate,
  spendingByGroup,
} from '../../../core/analytics/ledger-analytics';
import { APP_CONFIG } from '../../../core/config/app-config';
import { recurringForMonth, RecurringDue as Due, toDraft } from '../../../core/recurring/recurring';
import { RecurringStore } from '../../../core/recurring/recurring.store';
import { isSubscription } from '../../../core/recurring/subscriptions';
import { LedgerStore } from '../../../core/state/ledger.store';
import { UnsavedEntries } from '../../../core/state/unsaved-entries';
import { LedgerState } from '../../../shared/components/ledger-state/ledger-state';
import { MonthSwitcher } from '../../../shared/components/month-switcher/month-switcher';
import { StatCard } from '../../../shared/components/stat-card/stat-card';
import { TransactionList } from '../../../shared/components/transaction-list/transaction-list';
import { createMoneyFormatter, MoneyPipe } from '../../../shared/pipes/money.pipe';
import {
  currentMonthKey,
  monthKeyOf,
  monthLabel,
  todayIso,
} from '../../../shared/utils/date.utils';
import { TransactionEditor } from '../../transactions/transaction-editor.service';
import { CashflowChart } from '../components/cashflow-chart/cashflow-chart';
import { CategoryBreakdown } from '../components/category-breakdown/category-breakdown';
import { InsightsList } from '../components/insights-list/insights-list';
import { RecurringDue } from '../components/recurring-due/recurring-due';

@Component({
  selector: 'app-dashboard-page',
  imports: [
    RouterLink,
    HlmAlertImports,
    HlmCardImports,
    HlmButtonImports,
    LedgerState,
    MonthSwitcher,
    StatCard,
    TransactionList,
    CashflowChart,
    CategoryBreakdown,
    InsightsList,
    RecurringDue,
    MoneyPipe,
  ],
  templateUrl: './dashboard-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class DashboardPage {
  private readonly store = inject(LedgerStore);
  protected readonly editor = inject(TransactionEditor);
  private readonly config = inject(APP_CONFIG);
  private readonly locale = this.config.locale;
  private readonly money = createMoneyFormatter(this.config);

  protected readonly month = signal(currentMonthKey());
  /** The calendar moved on but `Общи` still holds an earlier month. */
  protected readonly unclosedMonth = computed(() => {
    const month = this.store.writableMonth();
    return month && month < currentMonthKey() ? monthLabel(month, this.locale) : null;
  });

  private readonly transactions = this.store.transactions;
  private readonly recurring = inject(RecurringStore);
  private readonly unsaved = inject(UnsavedEntries);
  protected readonly addingRecurring = signal(false);

  /** Recurring payments, only for the month new entries go into (the sheet's month). */
  protected readonly dues = computed(() => {
    const entryMonth = this.store.writableMonth() ?? currentMonthKey();
    if (this.month() !== entryMonth) return null;
    // Entries waiting to be saved count too, or "Добави" would add the payment twice.
    const entries = [...this.transactions(), ...this.unsaved.entries().map((e) => e.transaction)];
    return recurringForMonth(this.recurring.items(), entries, entryMonth, todayIso());
  });

  /** Shortcuts to the pages for one kind of expense, for the ones the sheet has. */
  protected readonly shortcuts = computed(() =>
    [
      { path: '/subscriptions', label: 'Абонаменти', match: isSubscription },
      { path: '/business', label: 'Бизнес', match: isBusiness },
    ]
      .map(({ path, label, match }) => ({
        path,
        label,
        exists: !!findExpenseCategory(this.store.categories(), match),
        ...categoryHistory(matchingExpenses(this.transactions(), match), this.month()),
      }))
      .filter((s) => s.exists || s.yearTotal > 0),
  );

  constructor() {
    void this.recurring.load();
  }

  protected async addRecurring(entries: Due[]): Promise<void> {
    this.addingRecurring.set(true);
    try {
      for (const entry of entries) await this.store.add(toDraft(entry.item, entry.date));
    } finally {
      this.addingRecurring.set(false);
    }
  }
  protected readonly totals = computed(() => monthTotals(this.transactions(), this.month()));
  protected readonly series = computed(() => monthlySeries(this.transactions(), this.month(), 6));
  protected readonly byGroup = computed(() =>
    spendingByGroup(this.transactions(), this.store.categories(), this.month()),
  );
  protected readonly insights = computed(() =>
    buildInsights(
      this.transactions(),
      this.store.categories(),
      this.month(),
      todayIso(),
      this.money,
    ),
  );
  protected readonly recent = computed(() =>
    this.transactions()
      .filter((t) => monthKeyOf(t.date) === this.month())
      .slice(0, 6),
  );

  protected readonly stats = computed(() => {
    const totals = this.totals();
    const rate = savingsRate(totals);
    const previous = this.series()
      .slice(0, -1)
      .filter((m) => m.expenses > 0);
    const avgExpenses = previous.length
      ? previous.reduce((s, m) => s + m.expenses, 0) / previous.length
      : null;

    return [
      { label: 'Приходи', value: this.money(totals.income), tone: 'default' as const },
      {
        label: 'Разходи',
        value: this.money(totals.expenses),
        tone: 'default' as const,
        hint: avgExpenses ? `Средно ${this.money(avgExpenses)}/месец` : undefined,
      },
      {
        label: 'Остават',
        value: this.money(totals.net),
        tone: totals.net >= 0 ? ('positive' as const) : ('negative' as const),
      },
      {
        label: 'Спестено',
        value: rate === null ? '-' : `${Math.round(rate * 100)}%`,
        tone: 'default' as const,
        hint: 'от приходите',
      },
    ];
  });
}
