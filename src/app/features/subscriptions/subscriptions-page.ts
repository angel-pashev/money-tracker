import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { APP_CONFIG } from '../../core/config/app-config';
import { Transaction } from '../../core/models/ledger.models';
import { RecurringStore } from '../../core/recurring/recurring.store';
import { subscriptionCategory, subscriptionsOverview } from '../../core/recurring/subscriptions';
import { LedgerStore } from '../../core/state/ledger.store';
import { LedgerState } from '../../shared/components/ledger-state/ledger-state';
import { StatCard } from '../../shared/components/stat-card/stat-card';
import { createMoneyFormatter, MoneyPipe } from '../../shared/pipes/money.pipe';
import { categoryKey } from '../../shared/utils/category-options';
import { currentMonthKey, monthLabel, todayIso } from '../../shared/utils/date.utils';
import { RecurringPrefill } from '../recurring/recurring-page';

/** All subscriptions at a glance: names, this month's status and what they cost over time. */
@Component({
  selector: 'app-subscriptions-page',
  imports: [RouterLink, HlmButtonImports, HlmCardImports, LedgerState, StatCard, MoneyPipe],
  templateUrl: './subscriptions-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class SubscriptionsPage {
  private readonly ledger = inject(LedgerStore);
  protected readonly recurring = inject(RecurringStore);
  private readonly config = inject(APP_CONFIG);
  private readonly money = createMoneyFormatter(this.config);

  protected readonly statusLabel = { added: 'платено', due: 'дължимо', upcoming: 'предстои' };
  private readonly month = computed(() => this.ledger.writableMonth() ?? currentMonthKey());
  private readonly category = computed(() => subscriptionCategory(this.ledger.categories()));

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

  protected readonly stats = computed(() => {
    const { spent, average, yearTotal } = this.overview();
    return [
      { label: 'Този месец', value: this.money(spent), hint: this.label(this.month()) },
      { label: 'Средно на месец', value: average === null ? '-' : this.money(average) },
      { label: 'За 12 месеца', value: this.money(yearTotal) },
    ];
  });

  /** Newest first, with the bar width against the most expensive month. */
  protected readonly history = computed(() => {
    const { months } = this.overview();
    const top = Math.max(...months.map((m) => m.total));
    return months
      .map(({ month, total }) => ({
        month,
        total,
        label: this.label(month),
        width: top ? (total / top) * 100 : 0,
      }))
      .reverse();
  });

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

  private label(month: string): string {
    return monthLabel(month, this.config.locale);
  }
}
