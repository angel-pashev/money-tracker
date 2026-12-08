import { describe, expect, it } from 'vitest';
import { Transaction } from '../models/ledger.models';
import {
  availableYears,
  change,
  cumulativeSavings,
  groupsByMonth,
  yearTotals,
} from './year-analytics';

function tx(date: string, type: Transaction['type'], amount: number, group = 'Храна'): Transaction {
  return {
    id: date + amount,
    date,
    type,
    amount,
    group,
    category: group,
    person: '',
    note: '',
    createdAt: '',
    createdBy: '',
  };
}

const data = [
  tx('2025-01-01', 'income', 3000),
  tx('2025-01-10', 'expense', 1000),
  tx('2025-06-10', 'expense', 500, 'Кола'),
  tx('2026-01-01', 'income', 3500),
  tx('2026-01-12', 'expense', 1200),
  tx('2026-02-03', 'expense', 300, 'Кола'),
];

describe('year analytics', () => {
  it('lists years newest first', () => {
    expect(availableYears(data)).toEqual([2026, 2025]);
  });

  it('compares a year in progress with the same months of last year', () => {
    expect(yearTotals(data, 2026)).toMatchObject({ income: 3500, expenses: 1500, net: 2000 });
    expect(yearTotals(data, 2025, '2026-02')).toMatchObject({ income: 3000, expenses: 1000 });
  });

  it('builds a group × month table with last year for comparison', () => {
    const rows = groupsByMonth(data, 2026, '2026-02');
    expect(rows.map((r) => [r.group, r.total, r.previousTotal])).toEqual([
      ['Храна', 1200, 1000],
      ['Кола', 300, 0],
    ]);
    expect(rows[1].months[1]).toBe(300);
    expect(change(1200, 1000)).toBeCloseTo(0.2);
    expect(change(300, 0)).toBeNull();
  });

  it('keeps a running total of savings, including empty months', () => {
    const points = cumulativeSavings(data, '2026-02');
    expect(points).toHaveLength(14);
    expect(points[0]).toEqual({ month: '2025-01', net: 2000, cumulative: 2000 });
    expect(points.at(-1)).toEqual({ month: '2026-02', net: -300, cumulative: 3500 });
  });
});
