import { Category, Transaction, TransactionType } from '../../models/ledger.models';
import { addMonths, daysInMonth, sheetsSerialToIso } from '../../../shared/utils/date.utils';
import { parseAmount } from '../sheets/sheet-mapping';
import { Cell, Row } from '../sheets/sheets-api';

/**
 * Pure functions for the original spreadsheet layout:
 *
 * - `Общи`: categories down (group in A, carried down; sub-category in B), days 1–31 across
 *   (D..AH, day numbers in row 1). A cell holds an amount or a sum like `=4.15+3.3`.
 *   Below the block, after the `Общо разходи от…` row, one row per month since Dec 2021:
 *   D = expenses, E = salaries, F = bonuses (BGN before 2026).
 * - Year tabs (`2026`, `2025`, …): the same categories down, January–December across
 *   (C..N), filled in by hand when a month is closed. A `Заплати` row below holds salaries.
 *
 * The month shown in `Общи` is the one after the last month filled in a year tab.
 */

export const GRID_SHEET = 'Общи';
export const CATEGORIES_SHEET = 'Категории';
export const INCOME_GROUP = 'Приходи';
export const SALARY = 'Заплати';
export const BONUSES = 'Бонуси';
export const UNASSIGNED = { group: 'Други', category: 'Неразпределени' };
export const HISTORY_AUTHOR = 'history';

/** `Общи` row under the block (A = label, B = YYYY-MM) for a sheet with no closed month yet. */
export const START_MONTH_LABEL = 'Първи месец';

const BGN_PER_EUR = 1.95583;
const EUR_SINCE = '2026-01';
const TOTAL_ROW = 'Общо';
const HISTORY_HEADER = 'Общо разходи от';
/** Month of the first row under the history header in `Общи`. */
const HISTORY_START = '2021-12';

/** Old names in year tabs → the names used in `Общи` today. */
const GROUP_RENAMES: Record<string, string> = {
  'Техника/образование': 'Техника/Образование',
  Бизнес: 'Big biznis',
};
const CATEGORY_RENAMES: Record<string, string> = {
  'Медицински|Прегледи': 'Прегледи, изследвания',
  'Медицински|Лекарства': 'Лекарства, добавки',
  'Сметки|Наем': 'Наем+заем',
  'Кола|Необходими разходи(масло,филтри, винетки...)': 'Необходими разходи(масло,винетки.)',
  'Кола|Неочаквани разходи': 'Неочаквани поправки',
};

function monthsFrom(start: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => addMonths(start, i));
}

/** Year tabs whose columns aren't simply January–December (headers there have typos). */
const SPECIAL_YEAR_TABS: Record<string, string[]> = {
  // December 2021, then 2022–2023 without October 2022.
  '2022+2023': ['2021-12', ...monthsFrom('2022-01', 9), ...monthsFrom('2022-11', 14)],
};

/** Months in columns C, D, … of a year tab, or null when the tab isn't a year tab. */
export function yearTabMonths(title: string): string[] | null {
  if (SPECIAL_YEAR_TABS[title]) return SPECIAL_YEAR_TABS[title];
  return /^\d{4}$/.test(title) ? monthsFrom(`${title}-01`, 12) : null;
}

function text(value: Cell): string {
  return value === null || value === undefined ? '' : String(value).trim();
}

function num(value: Cell): number {
  return typeof value === 'number' ? value : parseAmount(value);
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function toEur(amount: number, month: string): number {
  return round2(month < EUR_SINCE ? amount / BGN_PER_EUR : amount);
}

export function normalizeCategory(group: string, name: string): { group: string; name: string } {
  const g = GROUP_RENAMES[group.trim()] ?? group.trim();
  const n = name.trim() || g;
  return { group: g, name: CATEGORY_RENAMES[`${g}|${n}`] ?? n };
}

export interface CategoryRow {
  /** 0-based row index in the tab. */
  row: number;
  group: string;
  name: string;
}

/** The category block at the top of `Общи` or a year tab, up to the `Общо` row. */
export function categoryRows(rows: Row[]): CategoryRow[] {
  const result: CategoryRow[] = [];
  let group = '';
  for (let r = 1; r < rows.length; r++) {
    const a = text(rows[r]?.[0]);
    const b = text(rows[r]?.[1]);
    if (a.startsWith(TOTAL_ROW)) break;
    if (a) group = a;
    if (group && (a || b)) result.push({ row: r, ...normalizeCategory(group, b) });
  }
  return result;
}

/** `Общи` columns that hold a day of `month` (0-based column → day of month). */
export function dayColumns(header: Row = [], month: string): Map<number, number> {
  const days = new Map<number, number>();
  const last = daysInMonth(month);
  header.forEach((value, col) => {
    if (col >= 3 && typeof value === 'number' && Number.isInteger(value) && value >= 1) {
      if (value <= last) days.set(col, value);
    }
  });
  return days;
}

// ---------------------------------------------------------------------------
// Cells
// ---------------------------------------------------------------------------

/**
 * - `sum`: empty, a number, numeric text, or `=a+b+…` of plain numbers. Each term is
 *   one transaction and can be edited on its own.
 * - `formula`: anything else that evaluates to a number (`=10-2`, `=SUM(…)`): one transaction.
 * - `text`: words; the app shows nothing and won't write there.
 */
export type ParsedCell =
  | { kind: 'sum'; amounts: number[] }
  | { kind: 'formula'; amounts: [number]; formula: string }
  | { kind: 'text'; amounts: [] };

const NUMBER = String.raw`\d+(?:[.,]\d+)?`;
const SIMPLE_SUM = new RegExp(String.raw`^=\s*${NUMBER}(?:\s*\+\s*${NUMBER})*\s*$`);

/** `formula` is the FORMULA render of the cell, `value` its computed value. */
export function parseCell(formula: Cell, value?: Cell): ParsedCell {
  if (formula === null || formula === undefined || formula === '') {
    return { kind: 'sum', amounts: [] };
  }
  if (typeof formula === 'number') return { kind: 'sum', amounts: [formula] };
  const raw = String(formula).trim();
  if (raw.startsWith('=')) {
    if (SIMPLE_SUM.test(raw)) {
      return {
        kind: 'sum',
        amounts: raw
          .slice(1)
          .split('+')
          .map((part) => Number(part.trim().replace(',', '.'))),
      };
    }
    return { kind: 'formula', amounts: [num(value)], formula: raw };
  }
  // Numbers typed as text, like "47.85" (Sheets' own SUM ignores these).
  if (/^\d+(?:[.,]\d+)?$/.test(raw)) return { kind: 'sum', amounts: [parseAmount(raw)] };
  return raw ? { kind: 'text', amounts: [] } : { kind: 'sum', amounts: [] };
}

function formatAmount(amount: number, decimalComma: boolean): string {
  const text = String(round2(amount));
  return decimalComma ? text.replace('.', ',') : text;
}

/** Back to what we write into the cell: empty, a plain number, or `=a+b+…`. */
function serializeSum(amounts: number[], decimalComma: boolean): Cell {
  if (amounts.length === 0) return '';
  if (amounts.length === 1) return round2(amounts[0]);
  return '=' + amounts.map((a) => formatAmount(a, decimalComma)).join('+');
}

export function appendAmount(cell: ParsedCell, amount: number, decimalComma: boolean): Cell {
  switch (cell.kind) {
    case 'sum':
      return serializeSum([...cell.amounts, amount], decimalComma);
    case 'formula':
      return `${cell.formula}+${formatAmount(amount, decimalComma)}`;
    case 'text':
      throw new Error('Клетката съдържа текст, приложението няма да пише в нея.');
  }
}

/**
 * Whether `written` (what `appendAmount` returned) is in the cell, possibly with more added
 * after it. Tells a write that arrived without an answer from one that got lost.
 */
export function holdsWrite(cell: ParsedCell, written: Cell): boolean {
  const expected = parseCell(written);
  if (expected.kind === 'sum' && cell.kind === 'sum') {
    return (
      expected.amounts.length > 0 &&
      expected.amounts.every((a, i) => Math.abs(a - (cell.amounts[i] ?? NaN)) < 0.005)
    );
  }
  const plain = (formula: string) => formula.replace(/\s/g, '').replace(/,/g, '.');
  return (
    expected.kind === 'formula' &&
    cell.kind === 'formula' &&
    `${plain(cell.formula)}+`.startsWith(`${plain(expected.formula)}+`)
  );
}

/** Replaces the amount at `index`, or removes it when `amount` is null. */
export function replaceAmount(
  cell: ParsedCell,
  index: number,
  amount: number | null,
  decimalComma: boolean,
): Cell {
  switch (cell.kind) {
    case 'sum': {
      const amounts = [...cell.amounts];
      if (amount === null) amounts.splice(index, 1);
      else amounts[index] = amount;
      return serializeSum(amounts, decimalComma);
    }
    case 'formula':
      return amount === null ? '' : round2(amount);
    case 'text':
      throw new Error('Клетката съдържа текст, приложението няма да пише в нея.');
  }
}

// ---------------------------------------------------------------------------
// Ids: transactions are positions in the sheet
// ---------------------------------------------------------------------------

export interface CellRef {
  sheet: string;
  /** 0-based */
  row: number;
  /** 0-based */
  col: number;
}

export function cellId(ref: CellRef, index: number): string {
  return ['cell', ref.sheet, ref.row, ref.col, index].join('|');
}

export function parseCellId(id: string): { ref: CellRef; index: number } | null {
  const parts = id.split('|');
  if (parts.length !== 5 || parts[0] !== 'cell') return null;
  const [, sheet, row, col, index] = parts;
  return { ref: { sheet, row: Number(row), col: Number(col) }, index: Number(index) };
}

export function sameCell(a: CellRef, b: CellRef): boolean {
  return a.sheet === b.sheet && a.row === b.row && a.col === b.col;
}

// ---------------------------------------------------------------------------
// Reading the whole ledger
// ---------------------------------------------------------------------------

export interface YearTab {
  title: string;
  months: string[];
  /** UNFORMATTED_VALUE render. */
  values: Row[];
  /** FORMULA render. */
  formulas: Row[];
}

function transaction(
  id: string,
  date: string,
  type: TransactionType,
  amount: number,
  group: string,
  category: string,
  order: number,
  locked: boolean,
): Transaction {
  return {
    id,
    date,
    type,
    amount: round2(amount),
    group,
    category,
    person: '',
    note: '',
    // Only used to keep a stable order within a day.
    createdAt: `${date}T12:00:00.${String(order % 1000).padStart(3, '0')}Z`,
    createdBy: locked ? HISTORY_AUTHOR : '',
    locked,
  };
}

/** The month after the last one filled in any year tab; `fallback` when there's none. */
export function findGridMonth<T extends string | null>(tabs: YearTab[], fallback: T): string | T {
  let last = '';
  for (const tab of tabs) {
    const rows = categoryRows(tab.values);
    tab.months.forEach((month, i) => {
      if (month > last && rows.some((r) => num(tab.values[r.row]?.[2 + i]) > 0)) last = month;
    });
  }
  return last ? addMonths(last, 1) : fallback;
}

/** The `Първи месец` in `Общи`, if the sheet has one. Sheets may have turned it into a date. */
export function startMonth(rows: Row[]): string | null {
  const value = rows.find((r) => text(r?.[0]) === START_MONTH_LABEL)?.[1];
  if (typeof value === 'number') return sheetsSerialToIso(value).slice(0, 7);
  return /^\d{4}-(0[1-9]|1[0-2])/.exec(text(value))?.[0] ?? null;
}

/** The `Заплати` cell of a year tab for `month`, if the tab has that row and month. */
export function salaryCell(tab: YearTab, month: string): CellRef | null {
  const row = tab.formulas.findIndex((r) => text(r?.[0]) === SALARY);
  const index = tab.months.indexOf(month);
  return row === -1 || index === -1 ? null : { sheet: tab.title, row, col: 2 + index };
}

/** Closed months, read-only: one transaction per category per month, dated the 1st. */
export function historyTransactions(
  tabs: YearTab[],
  grid: Row[],
  gridMonth: string,
): Transaction[] {
  const result: Transaction[] = [];
  const covered = new Set<string>();
  const salaries = new Map<string, number>();
  const bonuses = new Map<string, number>();
  const unassigned = new Map<string, number>();

  for (const tab of tabs) {
    for (const { row, group, name } of categoryRows(tab.values)) {
      tab.months.forEach((month, i) => {
        const amount = num(tab.values[row]?.[2 + i]);
        if (month >= gridMonth || !(amount > 0)) return;
        covered.add(month);
        result.push(
          transaction(
            `history|${tab.title}|${row}|${i}`,
            `${month}-01`,
            'expense',
            toEur(amount, month),
            group,
            name,
            row,
            true,
          ),
        );
      });
    }
  }

  // Monthly history at the bottom of `Общи`: salaries, bonuses, and totals for months
  // that no year tab has categories for (October 2022).
  const header = grid.findIndex((r) => text(r?.[0]).startsWith(HISTORY_HEADER));
  if (header !== -1) {
    for (let r = header + 1, month = HISTORY_START; r < grid.length; r++) {
      if (month >= gridMonth) break;
      const [expenses, salary, bonus] = [3, 4, 5].map((c) => num(grid[r]?.[c]));
      if (expenses > 0) unassigned.set(month, expenses);
      if (salary > 0) salaries.set(month, salary);
      if (bonus > 0) bonuses.set(month, bonus);
      month = addMonths(month, 1);
    }
  }

  // Year tabs' `Заплати` rows win over the `Общи` history.
  for (const tab of tabs) {
    const row = tab.values.findIndex((r) => text(r?.[0]) === SALARY);
    if (row === -1) continue;
    tab.months.forEach((month, i) => {
      const amount = num(tab.values[row]?.[2 + i]);
      if (month < gridMonth && amount > 0) salaries.set(month, amount);
    });
  }

  const income = (source: Map<string, number>, category: string) =>
    source.forEach((amount, month) =>
      result.push(
        transaction(
          `history|${category}|${month}`,
          `${month}-01`,
          'income',
          toEur(amount, month),
          INCOME_GROUP,
          category,
          0,
          true,
        ),
      ),
    );
  income(salaries, SALARY);
  income(bonuses, BONUSES);

  unassigned.forEach((amount, month) => {
    if (covered.has(month)) return;
    result.push(
      transaction(
        `history|${UNASSIGNED.category}|${month}`,
        `${month}-01`,
        'expense',
        toEur(amount, month),
        UNASSIGNED.group,
        UNASSIGNED.category,
        0,
        true,
      ),
    );
  });

  return result;
}

/** The current month: every amount in the `Общи` grid, plus the month's salary cell. */
export function currentTransactions(
  formulas: Row[],
  values: Row[],
  gridMonth: string,
  salary: { ref: CellRef; formula: Cell; value: Cell } | null,
): Transaction[] {
  const result: Transaction[] = [];
  const days = dayColumns(formulas[0], gridMonth);

  for (const { row, group, name } of categoryRows(formulas)) {
    days.forEach((day, col) => {
      const ref = { sheet: GRID_SHEET, row, col };
      const date = `${gridMonth}-${String(day).padStart(2, '0')}`;
      parseCell(formulas[row]?.[col], values[row]?.[col]).amounts.forEach((amount, i) => {
        if (amount > 0) {
          result.push(
            transaction(cellId(ref, i), date, 'expense', amount, group, name, row * 10 + i, false),
          );
        }
      });
    });
  }

  if (salary) {
    parseCell(salary.formula, salary.value).amounts.forEach((amount, i) => {
      if (amount > 0) {
        result.push(
          transaction(
            cellId(salary.ref, i),
            `${gridMonth}-01`,
            'income',
            amount,
            INCOME_GROUP,
            SALARY,
            i,
            false,
          ),
        );
      }
    });
  }
  return result;
}

/** What the add form offers: the `Общи` rows, plus salaries when there's a cell for them. */
export function gridCategories(
  formulas: Row[],
  withSalary: boolean,
  budgets: Category[],
): Category[] {
  const budgetOf = (group: string, name: string) =>
    budgets.find((b) => b.type === 'expense' && b.group === group && b.name === name)
      ?.monthlyBudget ?? null;
  const rows = categoryRows(formulas);
  const categories: Category[] = rows.map(({ group, name }) => ({
    group,
    name,
    type: 'expense',
    monthlyBudget: budgetOf(group, name),
  }));
  // A limit for a whole group has no category of its own. Limits are summed per group, so
  // it goes on the group's first category.
  for (const group of new Set(rows.map((r) => r.group))) {
    const limit = budgetOf(group, group);
    const first = categories.find((c) => c.group === group)!;
    if (limit && !rows.some((r) => r.group === group && r.name === group)) {
      first.monthlyBudget = (first.monthlyBudget ?? 0) + limit;
    }
  }
  if (withSalary) {
    categories.push({ group: INCOME_GROUP, name: SALARY, type: 'income', monthlyBudget: null });
  }
  return categories;
}
