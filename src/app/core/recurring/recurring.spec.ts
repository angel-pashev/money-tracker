import { describe, expect, it } from 'vitest';
import { Transaction } from '../models/ledger.models';
import {
  dueDate,
  RecurringPayment,
  recurringForMonth,
  recurringToRows,
  rowsToRecurring,
} from './recurring';

const rent: RecurringPayment = {
  id: 'r1',
  name: 'Наем',
  type: 'expense',
  group: 'Сметки',
  category: 'Наем+заем',
  amount: 330,
  day: 7,
};
const netflix: RecurringPayment = {
  ...rent,
  id: 'r2',
  name: 'Netflix',
  group: 'Абонаменти',
  category: 'Абонаменти',
  amount: 17.99,
  day: 31,
};
const leasing: RecurringPayment = {
  ...rent,
  id: 'r3',
  name: 'Лизинг',
  group: 'Кола',
  category: 'Лизинг',
  amount: 233,
  day: 2,
};

function tx(date: string, group: string, category: string, amount: number): Transaction {
  return {
    id: date + category,
    date,
    type: 'expense',
    amount,
    group,
    category,
    person: '',
    note: '',
    createdAt: '',
    createdBy: '',
  };
}

describe('recurring payments', () => {
  it('clamps the day to the month length', () => {
    expect(dueDate(netflix, '2026-02')).toBe('2026-02-28');
  });

  it('marks payments as added, due or upcoming', () => {
    const transactions = [tx('2026-12-07', 'Сметки', 'Наем+заем', 330)];
    const result = recurringForMonth(
      [netflix, rent, leasing],
      transactions,
      '2026-12',
      '2026-12-09',
    );
    expect(result.map((r) => `${r.item.name}:${r.status}`)).toEqual([
      'Лизинг:due',
      'Наем:added',
      'Netflix:upcoming',
    ]);
  });

  it('uses each transaction for one payment only', () => {
    const twice = { ...rent, id: 'r4' };
    const transactions = [tx('2026-12-07', 'Сметки', 'Наем+заем', 330)];
    const result = recurringForMonth([rent, twice], transactions, '2026-12', '2026-12-09');
    expect(result.map((r) => r.status)).toEqual(['added', 'due']);
  });

  it('round-trips through sheet rows', () => {
    expect(rowsToRecurring(recurringToRows([rent, netflix]))).toEqual([rent, netflix]);
  });
});
