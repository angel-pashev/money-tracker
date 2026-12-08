import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideSearch } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmEmptyImports } from '@spartan-ng/helm/empty';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { TransactionType } from '../../../core/models/ledger.models';
import { LedgerStore } from '../../../core/state/ledger.store';
import { LedgerState } from '../../../shared/components/ledger-state/ledger-state';
import { MonthSwitcher } from '../../../shared/components/month-switcher/month-switcher';
import { TransactionList } from '../../../shared/components/transaction-list/transaction-list';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { currentMonthKey, monthKeyOf } from '../../../shared/utils/date.utils';
import { TransactionEditor } from '../transaction-editor.service';

@Component({
  selector: 'app-transactions-page',
  imports: [
    NgIcon,
    HlmButtonImports,
    HlmInputImports,
    HlmNativeSelectImports,
    HlmEmptyImports,
    LedgerState,
    MonthSwitcher,
    TransactionList,
    MoneyPipe,
  ],
  providers: [provideIcons({ lucideSearch })],
  templateUrl: './transactions-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class TransactionsPage {
  protected readonly store = inject(LedgerStore);
  protected readonly editor = inject(TransactionEditor);

  protected readonly month = signal(currentMonthKey());
  protected readonly type = signal<TransactionType | 'all'>('all');
  protected readonly group = signal('');
  protected readonly search = signal('');

  protected readonly typeOptions = ['all', 'expense', 'income'] as const;
  protected readonly typeLabels = { all: 'Всички', expense: 'Разходи', income: 'Приходи' };

  protected readonly filtered = computed(() => {
    const query = this.search().trim().toLowerCase();
    return this.store
      .transactions()
      .filter(
        (t) =>
          monthKeyOf(t.date) === this.month() &&
          (this.type() === 'all' || t.type === this.type()) &&
          (!this.group() || t.group === this.group()) &&
          (!query ||
            `${t.note} ${t.group} ${t.category} ${t.person}`.toLowerCase().includes(query)),
      );
  });

  protected readonly summary = computed(() => {
    const list = this.filtered();
    const total = (type: TransactionType) =>
      list.filter((t) => t.type === type).reduce((sum, t) => sum + t.amount, 0);
    return { count: list.length, income: total('income'), expenses: total('expense') };
  });

  protected onSearch(event: Event): void {
    this.search.set((event.target as HTMLInputElement).value);
  }
}
