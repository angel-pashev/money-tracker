import { inMonth } from '../analytics/ledger-analytics';
import { Category, Transaction } from '../models/ledger.models';
import { lastMonths } from '../../shared/utils/date.utils';
import { RecurringDue, recurringForMonth, RecurringPayment } from './recurring';

/**
 * Subscriptions need no storage of their own: the amounts are the sheet's `Абонаменти`
 * row, the names are the recurring payments saved in that category.
 */
export interface SubscriptionsOverview {
  /** Subscriptions with a name, by day, with this month's status. */
  named: RecurringDue[];
  /** What the named ones cost per month. */
  namedTotal: number;
  /** This month's entries that match no named subscription, newest first. */
  unnamed: Transaction[];
  /** Entered this month. */
  spent: number;
  /** Per month over the earlier months shown, from the first with a subscription; null without any. */
  average: number | null;
  /** The last 12 months, oldest first, ending with this one. */
  months: { month: string; total: number }[];
  yearTotal: number;
}

/** A category (or its group) called "Абонаменти", "Абонамент"… */
export function isSubscription(item: { group: string; category: string }): boolean {
  return [item.group, item.category].some((name) => /^\s*абонамент/i.test(name));
}

/** The category new subscriptions go into, undefined when the sheet has no such row. */
export function subscriptionCategory(categories: Category[]): Category | undefined {
  return categories.find(
    (c) => c.type === 'expense' && isSubscription({ group: c.group, category: c.name }),
  );
}

export function subscriptionsOverview(
  transactions: Transaction[],
  recurring: RecurringPayment[],
  month: string,
  today: string,
): SubscriptionsOverview {
  const entries = transactions.filter((t) => t.type === 'expense' && isSubscription(t));
  const items = recurring.filter((i) => i.type === 'expense' && isSubscription(i));

  const months = lastMonths(month, 12).map((m) => ({
    month: m,
    total: sum(inMonth(entries, m)),
  }));
  const earlier = months.slice(0, -1);
  const first = earlier.findIndex((m) => m.total > 0);
  const history = first === -1 ? [] : earlier.slice(first);

  const named = recurringForMonth(items, entries, month, today);
  const paid = new Set(named.map((n) => n.transactionId));

  return {
    named,
    namedTotal: sum(items),
    unnamed: inMonth(entries, month).filter((t) => !t.locked && !paid.has(t.id)),
    spent: months[months.length - 1].total,
    average: history.length ? history.reduce((s, m) => s + m.total, 0) / history.length : null,
    months,
    yearTotal: months.reduce((s, m) => s + m.total, 0),
  };
}

function sum(items: { amount: number }[]): number {
  return items.reduce((total, item) => total + item.amount, 0);
}
