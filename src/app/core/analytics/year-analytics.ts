import { Transaction } from '../models/ledger.models';
import { addMonths, monthKeyOf } from '../../shared/utils/date.utils';

/** Year-level views: a year's totals, its groups by month, and savings over all years. */

export interface YearTotals {
  year: number;
  income: number;
  expenses: number;
  net: number;
  /** Share of income kept, null without income. */
  rate: number | null;
}

export interface GroupYearRow {
  group: string;
  /** January–December. */
  months: number[];
  total: number;
  /** Same months of the previous year, for the change column. */
  previousTotal: number;
}

export interface SavingsPoint {
  month: string;
  net: number;
  /** Running total since the first month with data. */
  cumulative: number;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Years that have any data, newest first. */
export function availableYears(transactions: Transaction[]): number[] {
  return [...new Set(transactions.map((t) => Number(t.date.slice(0, 4))))].sort((a, b) => b - a);
}

/**
 * Totals for `year`, counting only months up to `lastMonth` (YYYY-MM) when given, so a
 * year in progress can be compared fairly with the same months of another year.
 */
export function yearTotals(
  transactions: Transaction[],
  year: number,
  lastMonth?: string,
): YearTotals {
  let income = 0;
  let expenses = 0;
  for (const t of transactions) {
    if (Number(t.date.slice(0, 4)) !== year) continue;
    if (lastMonth && monthKeyOf(t.date).slice(5) > lastMonth.slice(5)) continue;
    if (t.type === 'income') income += t.amount;
    else expenses += t.amount;
  }
  return {
    year,
    income: round2(income),
    expenses: round2(expenses),
    net: round2(income - expenses),
    rate: income > 0 ? (income - expenses) / income : null,
  };
}

/** Expense groups × months for a year, biggest first, with last year's same-period total. */
export function groupsByMonth(
  transactions: Transaction[],
  year: number,
  lastMonth?: string,
): GroupYearRow[] {
  const rows = new Map<string, GroupYearRow>();
  const row = (group: string) => {
    let r = rows.get(group);
    if (!r) rows.set(group, (r = { group, months: Array(12).fill(0), total: 0, previousTotal: 0 }));
    return r;
  };
  for (const t of transactions) {
    if (t.type !== 'expense') continue;
    const y = Number(t.date.slice(0, 4));
    const m = Number(t.date.slice(5, 7));
    if (lastMonth && m > Number(lastMonth.slice(5))) {
      if (y === year) row(t.group).months[m - 1] += t.amount; // shown, but not in the comparison
      continue;
    }
    if (y === year) {
      const r = row(t.group);
      r.months[m - 1] += t.amount;
      r.total += t.amount;
    } else if (y === year - 1) {
      row(t.group).previousTotal += t.amount;
    }
  }
  return [...rows.values()]
    .filter((r) => r.months.some((v) => v > 0))
    .map((r) => ({
      ...r,
      months: r.months.map(round2),
      total: round2(r.total),
      previousTotal: round2(r.previousTotal),
    }))
    .sort((a, b) => b.total - a.total);
}

/** Change against last year as a fraction, null when there's nothing to compare with. */
export function change(current: number, previous: number): number | null {
  return previous > 0 ? (current - previous) / previous : null;
}

/** Every month from the first with data to `lastMonth`, with a running total of savings. */
export function cumulativeSavings(transactions: Transaction[], lastMonth: string): SavingsPoint[] {
  const byMonth = new Map<string, number>();
  let first = lastMonth;
  for (const t of transactions) {
    const month = monthKeyOf(t.date);
    if (month > lastMonth) continue;
    if (month < first) first = month;
    byMonth.set(month, (byMonth.get(month) ?? 0) + (t.type === 'income' ? t.amount : -t.amount));
  }
  const points: SavingsPoint[] = [];
  let cumulative = 0;
  for (let month = first; month <= lastMonth; month = addMonths(month, 1)) {
    const net = byMonth.get(month) ?? 0;
    cumulative += net;
    points.push({ month, net: round2(net), cumulative: round2(cumulative) });
  }
  return points;
}
