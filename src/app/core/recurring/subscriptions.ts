import {
  categoryHistory,
  CategoryHistory,
  matchingExpenses,
  matchNames,
} from '../analytics/category-history';
import { inMonth } from '../analytics/ledger-analytics';
import { Transaction } from '../models/ledger.models';
import { RecurringDue, recurringForMonth, RecurringPayment } from './recurring';

/**
 * Subscriptions need no storage of their own: the amounts are the sheet's `Абонаменти`
 * row, the names are the recurring payments saved in that category.
 */
export interface SubscriptionsOverview extends CategoryHistory {
  /** Subscriptions with a name, by day, with this month's status. */
  named: RecurringDue[];
  /** What the named ones cost per month. */
  namedTotal: number;
  /** This month's entries that match no named subscription, newest first. */
  unnamed: Transaction[];
}

/** A category (or its group) called "Абонаменти", "Абонамент"… */
export const isSubscription = matchNames(/^\s*абонамент/i);

export function subscriptionsOverview(
  transactions: Transaction[],
  recurring: RecurringPayment[],
  month: string,
  today: string,
): SubscriptionsOverview {
  const entries = matchingExpenses(transactions, isSubscription);
  const items = recurring.filter((i) => i.type === 'expense' && isSubscription(i));

  const named = recurringForMonth(items, entries, month, today);
  const paid = new Set(named.map((n) => n.transactionId));

  return {
    ...categoryHistory(entries, month),
    named,
    namedTotal: items.reduce((total, item) => total + item.amount, 0),
    unnamed: inMonth(entries, month).filter((t) => !t.locked && !paid.has(t.id)),
  };
}
