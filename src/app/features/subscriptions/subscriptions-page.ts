import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { findExpenseCategory } from '../../core/analytics/category-history';
import { Transaction } from '../../core/models/ledger.models';
import { RecurringStore } from '../../core/recurring/recurring.store';
import { isSubscription, subscriptionsOverview } from '../../core/recurring/subscriptions';
import { LedgerStore } from '../../core/state/ledger.store';
import { LedgerState } from '../../shared/components/ledger-state/ledger-state';
import { MonthBars } from '../../shared/components/month-bars/month-bars';
import { SpendingStats } from '../../shared/components/spending-stats/spending-stats';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { categoryKey } from '../../shared/utils/category-options';
import { currentMonthKey, todayIso } from '../../shared/utils/date.utils';
import { RecurringPrefill } from '../recurring/recurring-page';

/** All subscriptions at a glance: names, this month's status and what they cost over time. */
@Component({
  selector: 'app-subscriptions-page',
  imports: [
    RouterLink,
    HlmButtonImports,
    HlmCardImports,
    LedgerState,
    MonthBars,
    SpendingStats,
    MoneyPipe,
  ],
  templateUrl: './subscriptions-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class SubscriptionsPage {
  private readonly ledger = inject(LedgerStore);
  protected readonly recurring = inject(RecurringStore);

  protected readonly statusLabel = { added: 'платено', due: 'дължимо', upcoming: 'предстои' };
  private readonly month = computed(() => this.ledger.writableMonth() ?? currentMonthKey());
  private readonly category = computed(() =>
    findExpenseCategory(this.ledger.categories(), isSubscription),
  );

  protected readonly overview = computed(() =>
    subscriptionsOverview(
      this.ledger.transactions(),
      this.recurring.items(),
      this.month(),
      todayIso(),
    ),
  );
  /** Nothing to show and no row in the sheet to add to. */
  protected readonly missing = computed(
    () => !this.category() && !this.overview().named.length && !this.overview().yearTotal,
  );

  constructor() {
    void this.recurring.load();
  }

  /** Opens the recurring payments form with the category filled in, and the entry if given. */
  protected prefill(entry?: Transaction): { prefill: RecurringPrefill } {
    const category = this.category();
    const target = entry ?? (category && { group: category.group, category: category.name });
    return {
      prefill: {
        categoryKey: target ? categoryKey(target) : '',
        ...(entry && { amount: entry.amount, day: this.day(entry.date) }),
      },
    };
  }

  protected day(date: string): number {
    return Number(date.slice(8, 10));
  }
}
