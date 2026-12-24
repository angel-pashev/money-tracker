import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import {
  categoryHistory,
  findExpenseCategory,
  isBusiness,
  matchingExpenses,
} from '../../core/analytics/category-history';
import { inMonth } from '../../core/analytics/ledger-analytics';
import { LedgerStore } from '../../core/state/ledger.store';
import { LedgerState } from '../../shared/components/ledger-state/ledger-state';
import { MonthBars } from '../../shared/components/month-bars/month-bars';
import { SpendingStats } from '../../shared/components/spending-stats/spending-stats';
import { TransactionList } from '../../shared/components/transaction-list/transaction-list';
import { currentMonthKey } from '../../shared/utils/date.utils';
import { TransactionEditor } from '../transactions/transaction-editor.service';

/** Business expenses at a glance: this month's entries and what they cost over time. */
@Component({
  selector: 'app-business-page',
  imports: [
    HlmButtonImports,
    HlmCardImports,
    LedgerState,
    MonthBars,
    SpendingStats,
    TransactionList,
  ],
  templateUrl: './business-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class BusinessPage {
  private readonly ledger = inject(LedgerStore);
  protected readonly editor = inject(TransactionEditor);

  private readonly month = computed(() => this.ledger.writableMonth() ?? currentMonthKey());
  private readonly entries = computed(() =>
    matchingExpenses(this.ledger.transactions(), isBusiness),
  );
  /** The sheet's business row, where new expenses go. */
  protected readonly category = computed(() =>
    findExpenseCategory(this.ledger.categories(), isBusiness),
  );
  protected readonly history = computed(() => categoryHistory(this.entries(), this.month()));
  protected readonly thisMonth = computed(() => inMonth(this.entries(), this.month()));

  protected add(): void {
    const category = this.category();
    if (category) {
      this.editor.create('expense', { group: category.group, category: category.name });
    }
  }
}
