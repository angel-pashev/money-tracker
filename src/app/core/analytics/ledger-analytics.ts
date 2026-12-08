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

/** Expense groups for a month, biggest first, with budget and N-month average. */
export function spendingByGroup(
  transactions: Transaction[],
  categories: Category[],
  month: string,
  historyMonths = 3,
): GroupSpend[] {
  const history = lastMonths(month, historyMonths + 1).slice(0, -1);
  const expenses = transactions.filter((t) => t.type === 'expense');

  const budgets = new Map<string, number>();
  for (const c of categories) {
    if (c.type === 'expense' && c.monthlyBudget) {
      budgets.set(c.group, (budgets.get(c.group) ?? 0) + c.monthlyBudget);
    }
  }

  const groups = new Set([...inMonth(expenses, month).map((t) => t.group), ...budgets.keys()]);
  const monthsWithData = history.filter((m) => inMonth(transactions, m).length > 0).length;

  return [...groups]
    .map((group) => {
      const ofGroup = expenses.filter((t) => t.group === group);
      const historical = sum(ofGroup.filter((t) => history.includes(monthKeyOf(t.date))));
      return {
        group,
        spent: sum(inMonth(ofGroup, month)),
        budget: budgets.get(group) ?? null,
        average: monthsWithData ? historical / monthsWithData : 0,
      };
    })
    .sort((a, b) => b.spent - a.spent);
}

export function savingsRate(totals: MonthTotals): number | null {
  return totals.income > 0 ? totals.net / totals.income : null;
}
