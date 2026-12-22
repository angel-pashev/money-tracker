import { Category, Transaction } from '../models/ledger.models';
import { lastMonths, monthKeyOf } from '../../shared/utils/date.utils';

/** Pure functions over plain data: easy to test, and easy to move server-side later. */

export interface MonthTotals {
  month: string;
  income: number;
  expenses: number;
  net: number;
}

/** Spend for one top-level category group in a month. */
export interface GroupSpend {
  group: string;
  spent: number;
  /** Sum of the monthly budgets of the group's categories; null when none are set. */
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

/** Monthly budget per expense group: the sum of its categories' budgets. */
export function budgetByGroup(categories: Category[]): Map<string, number> {
  const budgets = new Map<string, number>();
  for (const c of categories) {
    if (c.type === 'expense' && c.monthlyBudget) {
      budgets.set(c.group, (budgets.get(c.group) ?? 0) + c.monthlyBudget);
    }
  }
  return budgets;
}

/** Average spend per expense group over the months before `month` that have data. */
export function averageByGroup(
  transactions: Transaction[],
  month: string,
  historyMonths = 3,
): Map<string, number> {
  const months = lastMonths(month, historyMonths + 1)
    .slice(0, -1)
    .map((m) => inMonth(transactions, m))
    .filter((list) => list.length > 0);
  const averages = new Map<string, number>();
  for (const t of months.flat()) {
    if (t.type !== 'expense') continue;
    averages.set(t.group, (averages.get(t.group) ?? 0) + t.amount / months.length);
  }
  return averages;
}

/** Expense groups for a month, biggest first, with budget and N-month average. */
export function spendingByGroup(
  transactions: Transaction[],
  categories: Category[],
  month: string,
  historyMonths = 3,
): GroupSpend[] {
  const expenses = inMonth(transactions, month).filter((t) => t.type === 'expense');
  const budgets = budgetByGroup(categories);
  const averages = averageByGroup(transactions, month, historyMonths);
  const groups = new Set([...expenses.map((t) => t.group), ...budgets.keys()]);

  return [...groups]
    .map((group) => ({
      group,
      spent: sum(expenses.filter((t) => t.group === group)),
      budget: budgets.get(group) ?? null,
      average: averages.get(group) ?? 0,
    }))
    .sort((a, b) => b.spent - a.spent);
}

export function savingsRate(totals: MonthTotals): number | null {
  return totals.income > 0 ? totals.net / totals.income : null;
}
