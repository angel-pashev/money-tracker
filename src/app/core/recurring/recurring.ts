import { Transaction, TransactionDraft, TransactionType } from '../models/ledger.models';
import { daysInMonth, monthKeyOf } from '../../shared/utils/date.utils';
import { indexHeaders, parseAmount, Row } from '../data/sheets/sheet-mapping';

/** A payment that happens every month on about the same day (rent, leasing, subscriptions). */
export interface RecurringPayment {
  id: string;
  name: string;
  type: TransactionType;
  group: string;
  category: string;
  amount: number;
  /** Day of the month, 1–31 (clamped to the month's length). */
  day: number;
}

export type RecurringStatus = 'added' | 'due' | 'upcoming';

export interface RecurringDue {
  item: RecurringPayment;
  date: string;
  status: RecurringStatus;
  /** The entry that paid it, when added. */
  transactionId?: string;
}

export const RECURRING_SHEET = 'Повтарящи';
export const RECURRING_HEADERS = ['id', 'name', 'type', 'group', 'category', 'amount', 'day'];

export function dueDate(item: RecurringPayment, month: string): string {
  const day = Math.min(Math.max(1, item.day), daysInMonth(month));
  return `${month}-${String(day).padStart(2, '0')}`;
}

/**
 * This month's status of every recurring payment. A payment counts as added when the
 * month has a transaction in the same category with the same amount (each used once).
 */
export function recurringForMonth(
  items: RecurringPayment[],
  transactions: Transaction[],
  month: string,
  today: string,
): RecurringDue[] {
  const unused = transactions.filter((t) => monthKeyOf(t.date) === month && !t.locked);
  return [...items]
    .sort((a, b) => a.day - b.day || a.name.localeCompare(b.name))
    .map((item) => {
      const date = dueDate(item, month);
      const match = unused.findIndex(
        (t) =>
          t.type === item.type &&
          t.group === item.group &&
          t.category === item.category &&
          Math.abs(t.amount - item.amount) < 0.01,
      );
      if (match !== -1) {
        const [{ id }] = unused.splice(match, 1);
        return { item, date, status: 'added' as const, transactionId: id };
      }
      return { item, date, status: date <= today ? ('due' as const) : ('upcoming' as const) };
    });
}

export function toDraft(item: RecurringPayment, date: string): TransactionDraft {
  return {
    date,
    type: item.type,
    amount: item.amount,
    group: item.group,
    category: item.category,
    person: '',
    note: item.name,
  };
}

export function rowsToRecurring(rows: Row[]): RecurringPayment[] {
  const [header = [], ...rest] = rows;
  const h = indexHeaders(header);
  const get = (row: Row, name: string) => row[h.get(name) ?? -1];
  return rest
    .map((row) => ({
      id: String(get(row, 'id') ?? '').trim(),
      name: String(get(row, 'name') ?? '').trim(),
      type: String(get(row, 'type') ?? '').trim() === 'income' ? 'income' : 'expense',
      group: String(get(row, 'group') ?? '').trim(),
      category: String(get(row, 'category') ?? '').trim(),
      amount: parseAmount(get(row, 'amount')),
      day: Math.round(parseAmount(get(row, 'day'))) || 1,
    }))
    .filter((item): item is RecurringPayment => !!item.id && !!item.group && item.amount > 0);
}

export function recurringToRows(items: RecurringPayment[]): Row[] {
  return [
    RECURRING_HEADERS,
    ...items.map((i) => [i.id, i.name, i.type, i.group, i.category, i.amount, i.day]),
  ];
}
