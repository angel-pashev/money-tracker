import { Category, Transaction, TransactionType } from '../../models/ledger.models';
import { parseLooseDate, sheetsSerialToIso } from '../../../shared/utils/date.utils';
import { Cell, Row } from './sheets-api';

/**
 * Pure mapping between sheet rows and models. Columns are found by header name
 * (case-insensitive), so reordering or adding columns in the sheet doesn't break the app.
 */

export type { Cell, Row } from './sheets-api';

export const TRANSACTIONS_SHEET = 'Транзакции';
export const CATEGORIES_SHEET = 'Категории';

export const TRANSACTION_HEADERS = [
  'id',
  'date',
  'type',
  'amount',
  'group',
  'category',
  'person',
  'note',
  'created_at',
  'created_by',
] as const;

export type HeaderIndex = Map<string, number>;

export function indexHeaders(headerRow: Row = []): HeaderIndex {
  return new Map(
    headerRow.map((h, i) => [
      String(h ?? '')
        .trim()
        .toLowerCase(),
      i,
    ]),
  );
}

function cell(row: Row, headers: HeaderIndex, name: string): Cell {
  const i = headers.get(name);
  return i === undefined ? undefined : row[i];
}

function text(value: Cell): string {
  return value === null || value === undefined ? '' : String(value).trim();
}

export function parseAmount(value: Cell): number {
  if (typeof value === 'number') return value;
  // Tolerates "1.234,56", "1,234.56", "€ 12" by keeping the last separator as decimal point.
  const cleaned = text(value).replace(/[^\d.,-]/g, '');
  const lastSep = Math.max(cleaned.lastIndexOf(','), cleaned.lastIndexOf('.'));
  const normalized =
    lastSep === -1
      ? cleaned
      : cleaned.slice(0, lastSep).replace(/[.,]/g, '') + '.' + cleaned.slice(lastSep + 1);
  return Number(normalized) || 0;
}

function date(value: Cell): string | null {
  if (typeof value === 'number') return sheetsSerialToIso(value);
  return parseLooseDate(text(value));
}

function type(value: Cell): TransactionType {
  return text(value).toLowerCase() === 'income' ? 'income' : 'expense';
}

/** A missing group or category falls back to the other, so single-level rows still work. */
function groupAndCategory(group: string, category: string): { group: string; category: string } {
  const fallback = 'Некатегоризирани';
  return { group: group || category || fallback, category: category || group || fallback };
}

/** Rows without an id or a valid date are skipped (e.g. notes or totals typed into the sheet). */
export function rowToTransaction(row: Row, headers: HeaderIndex): Transaction | null {
  const id = text(cell(row, headers, 'id'));
  const isoDate = date(cell(row, headers, 'date'));
  if (!id || !isoDate) return null;

  return {
    id,
    date: isoDate,
    type: type(cell(row, headers, 'type')),
    amount: Math.abs(parseAmount(cell(row, headers, 'amount'))),
    ...groupAndCategory(text(cell(row, headers, 'group')), text(cell(row, headers, 'category'))),
    person: text(cell(row, headers, 'person')),
    note: text(cell(row, headers, 'note')),
    createdAt: text(cell(row, headers, 'created_at')),
    createdBy: text(cell(row, headers, 'created_by')),
  };
}

/** Builds a row in the sheet's own column order; unknown columns are left empty. */
export function transactionToRow(tx: Transaction, headers: HeaderIndex): Row {
  const values: Record<(typeof TRANSACTION_HEADERS)[number], Cell> = {
    id: tx.id,
    date: tx.date,
    type: tx.type,
    amount: tx.amount,
    group: tx.group,
    category: tx.category,
    person: tx.person,
    note: tx.note,
    created_at: tx.createdAt,
    created_by: tx.createdBy,
  };
  const width = Math.max(...headers.values()) + 1;
  const row: Row = Array.from({ length: width }, () => '');
  for (const [name, value] of Object.entries(values)) {
    const i = headers.get(name);
    if (i !== undefined) row[i] = value;
  }
  return row;
}

export function rowToCategory(row: Row, headers: HeaderIndex): Category | null {
  const group = text(cell(row, headers, 'group'));
  const name = text(cell(row, headers, 'name')) || group;
  if (!name) return null;
  const budget = cell(row, headers, 'monthly_budget');
  return {
    group: group || name,
    name,
    type: type(cell(row, headers, 'type')),
    monthlyBudget: text(budget) === '' ? null : parseAmount(budget),
  };
}
