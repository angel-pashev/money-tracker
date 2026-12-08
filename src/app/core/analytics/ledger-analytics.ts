import { Category, Transaction } from '../models/ledger.models';
import { lastMonths, monthKeyOf } from '../../shared/utils/date.utils';

/** Pure functions over plain data: easy to test, and easy to move server-side later. */

export interface MonthTotals {
  month: string;
  income: number;
  expenses: number;
  net: number;
}

export interface CategorySpend {
  category: string;
  spent: number;
  budget: number | null;
  /** Average monthly spend over the previous months (0 when no history). */
  average: number;
}

export function inMonth(transactions: Transaction[], month: string): Transaction[] {
  return transactions.filter((t) => monthKeyOf(t.date) === month);
}

function sum(transactions: Transaction[]): number {
  return transactions.reduce((total, t) => total + t.amount, 0);
}

export function monthTotals(transactions: Transaction[], month: string): MonthTotals {
  const list = inMonth(transactions, month);
  const income = sum(list.filter((t) => t.type === 'income'));
  const expenses = sum(list.filter((t) => t.type === 'expense'));
  return { month, income, expenses, net: income - expenses };
}

/** Totals for the `count` months ending with `month`, oldest first. */
export function monthlySeries(
  transactions: Transaction[],
  month: string,
  count: number,
): MonthTotals[] {
  return lastMonths(month, count).map((m) => monthTotals(transactions, m));
}

/** Expense categories for a month, biggest first, with budget and N-month average. */
export function spendingByCategory(
  transactions: Transaction[],
  categories: Category[],
  month: string,
  historyMonths = 3,
): CategorySpend[] {
  const history = lastMonths(month, historyMonths + 1).slice(0, -1);
  const expenses = transactions.filter((t) => t.type === 'expense');
  const budgets = new Map(categories.map((c) => [c.name, c.monthlyBudget]));

  const names = new Set([
    ...inMonth(expenses, month).map((t) => t.category),
    ...categories.filter((c) => c.type === 'expense' && c.monthlyBudget).map((c) => c.name),
  ]);

  const monthsWithData = history.filter((m) => inMonth(transactions, m).length > 0).length;

  return [...names]
    .map((category) => {
      const ofCategory = expenses.filter((t) => t.category === category);
      const historical = sum(ofCategory.filter((t) => history.includes(monthKeyOf(t.date))));
      return {
        category,
        spent: sum(inMonth(ofCategory, month)),
        budget: budgets.get(category) ?? null,
        average: monthsWithData ? historical / monthsWithData : 0,
      };
    })
    .sort((a, b) => b.spent - a.spent);
}

export function savingsRate(totals: MonthTotals): number | null {
  return totals.income > 0 ? totals.net / totals.income : null;
}
