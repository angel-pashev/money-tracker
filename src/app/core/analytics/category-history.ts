import { Category, Transaction } from '../models/ledger.models';
import { lastMonths } from '../../shared/utils/date.utils';
import { inMonth } from './ledger-analytics';

/** What one kind of expense (subscriptions, business) cost over the last 12 months. */
export interface CategoryHistory {
  /** Entered this month. */
  spent: number;
  /** Per month over the earlier months shown, from the first with an expense; null without any. */
  average: number | null;
  /** The last 12 months, oldest first, ending with this one. */
  months: { month: string; total: number }[];
  yearTotal: number;
}

/** Tells whether a category belongs to the kind of expense, by its names. */
export type CategoryMatch = (item: { group: string; category: string }) => boolean;

/** Matches a category when its group or its own name matches the pattern. */
export function matchNames(pattern: RegExp): CategoryMatch {
  return (item) => pattern.test(item.group) || pattern.test(item.category);
}

/** The sheet's row called "Big biznis", "Бизнес"… */
export const isBusiness = matchNames(/biznis|business|бизнес/i);

export function matchingExpenses(transactions: Transaction[], match: CategoryMatch): Transaction[] {
  return transactions.filter((t) => t.type === 'expense' && match(t));
}

/** The first expense category that matches, undefined when the sheet has no such row. */
export function findExpenseCategory(
  categories: Category[],
  match: CategoryMatch,
): Category | undefined {
  return categories.find(
    (c) => c.type === 'expense' && match({ group: c.group, category: c.name }),
  );
}

/** `entries`: only the expenses to count, see `matchingExpenses`. */
export function categoryHistory(entries: Transaction[], month: string): CategoryHistory {
  const months = lastMonths(month, 12).map((m) => ({
    month: m,
    total: inMonth(entries, m).reduce((sum, t) => sum + t.amount, 0),
  }));
  const earlier = months.slice(0, -1);
  const first = earlier.findIndex((m) => m.total > 0);
  const history = first === -1 ? [] : earlier.slice(first);
  const total = (list: { total: number }[]) => list.reduce((sum, m) => sum + m.total, 0);

  return {
    spent: months[months.length - 1].total,
    average: history.length ? total(history) / history.length : null,
    months,
    yearTotal: total(months),
  };
}
