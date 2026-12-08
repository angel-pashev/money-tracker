import { describe, expect, it } from 'vitest';
import { Transaction } from '../../models/ledger.models';
import { indexHeaders, rowToCategory, rowToTransaction, transactionToRow } from './sheet-mapping';

describe('sheet mapping', () => {
  // Deliberately shuffled and with an extra column: mapping is by header name.
  const headers = indexHeaders([
    'Date',
    'Amount',
    'ID',
    'Group',
    'Category',
    'Type',
    'Extra',
    'Note',
  ]);

  it('reads rows by header name, with serial dates and messy amounts', () => {
    const tx = rowToTransaction(
      [46095, '1.234,50 €', 'abc', 'Сметки', 'Наем', 'Expense', 'x', 'March'],
      headers,
    );
    expect(tx).toMatchObject({
      id: 'abc',
      date: '2026-03-14',
      amount: 1234.5,
      group: 'Сметки',
      category: 'Наем',
      type: 'expense',
      note: 'March',
      person: '',
    });
  });

  it('accepts day-first text dates and skips rows without id or date', () => {
    expect(rowToTransaction(['14/03/2026', 5, 'id1', '', 'X', 'income'], headers)?.date).toBe(
      '2026-03-14',
    );
    expect(rowToTransaction(['14/03/2026', 5, 'id1', '', 'X'], headers)).toMatchObject({
      group: 'X',
      category: 'X',
    });
    expect(rowToTransaction(['14/03/2026', 5, '', 'X'], headers)).toBeNull();
    expect(rowToTransaction(['TOTAL', 500, 'id2'], headers)).toBeNull();
  });

  it('writes rows in the sheet column order', () => {
    const tx: Transaction = {
      id: 'abc',
      date: '2026-03-14',
      type: 'income',
      amount: 10,
      group: 'Приходи',
      category: 'Salary',
      person: 'Shared',
      note: 'n',
      createdAt: '',
      createdBy: '',
    };
    expect(transactionToRow(tx, headers)).toEqual([
      '2026-03-14',
      10,
      'abc',
      'Приходи',
      'Salary',
      'income',
      '',
      'n',
    ]);
  });

  it('reads categories with optional budgets', () => {
    const catHeaders = indexHeaders(['group', 'name', 'type', 'monthly_budget']);
    expect(rowToCategory(['Необходими разходи', 'Groceries', 'expense', 450], catHeaders)).toEqual({
      group: 'Необходими разходи',
      name: 'Groceries',
      type: 'expense',
      monthlyBudget: 450,
    });
    expect(rowToCategory(['Почивки', '', 'expense', ''], catHeaders)).toEqual({
      group: 'Почивки',
      name: 'Почивки',
      type: 'expense',
      monthlyBudget: null,
    });
  });
});
