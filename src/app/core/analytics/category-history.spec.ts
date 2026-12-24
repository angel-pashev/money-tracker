import { describe, expect, it } from 'vitest';
import { Category, Transaction } from '../models/ledger.models';
import {
  categoryHistory,
  findExpenseCategory,
  isBusiness,
  matchingExpenses,
} from './category-history';

function tx(date: string, amount: number, group: string, category = group): Transaction {
  return {
    id: `${date}-${group}`,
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

describe('category history', () => {
  it('recognises the business row under its old and new name', () => {
    for (const name of ['Big biznis', 'Бизнес', 'бизнес разходи']) {
      expect(isBusiness({ group: name, category: name })).toBe(true);
    }
    expect(isBusiness({ group: 'Кола', category: 'Бензин' })).toBe(false);
  });

  it('finds the expense category, not income with the same name', () => {
    const income: Category = {
      group: 'Приходи',
      name: 'Бизнес',
      type: 'income',
      monthlyBudget: null,
    };
    const expense: Category = {
      group: 'Big biznis',
      name: 'Big biznis',
      type: 'expense',
      monthlyBudget: null,
    };
    expect(findExpenseCategory([income, expense], isBusiness)).toBe(expense);
    expect(findExpenseCategory([income], isBusiness)).toBeUndefined();
  });

  it('counts only matching expenses, and empty months in the average', () => {
    const entries = matchingExpenses(
      [
        tx('2026-09-01', 30, 'Big biznis'),
        tx('2026-11-01', 60, 'Big biznis'),
        tx('2026-12-02', 12, 'Big biznis'),
        tx('2026-12-02', 500, 'Кола', 'Бензин'),
        { ...tx('2026-12-03', 900, 'Приходи', 'Бизнес'), type: 'income' },
      ],
      isBusiness,
    );
    const history = categoryHistory(entries, '2026-12');
    expect(history.spent).toBe(12);
    expect(history.average).toBe(30); // 30, 0, 60
    expect(history.yearTotal).toBe(102);
  });
});
