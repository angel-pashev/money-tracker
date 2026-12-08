import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { APP_CONFIG } from '../../../core/config/app-config';
import { categoryLabel, Transaction } from '../../../core/models/ledger.models';
import { MoneyPipe } from '../../pipes/money.pipe';

interface DayGroup {
  date: string;
  label: string;
  transactions: Transaction[];
}

/** Transactions grouped by day. Works on phones and desktop alike, so no separate table. */
@Component({
  selector: 'app-transaction-list',
  imports: [MoneyPipe],
  templateUrl: './transaction-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransactionList {
  private readonly dayFormat = new Intl.DateTimeFormat(inject(APP_CONFIG).locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });

  /** Expected newest first. */
  readonly transactions = input.required<Transaction[]>();
  readonly selected = output<Transaction>();

  protected readonly label = categoryLabel;

  protected readonly groups = computed<DayGroup[]>(() => {
    const groups: DayGroup[] = [];
    for (const tx of this.transactions()) {
      const last = groups.at(-1);
      if (last?.date === tx.date) {
        last.transactions.push(tx);
      } else {
        groups.push({
          date: tx.date,
          label: this.dayFormat.format(new Date(`${tx.date}T00:00:00`)),
          transactions: [tx],
        });
      }
    }
    return groups;
  });
}
