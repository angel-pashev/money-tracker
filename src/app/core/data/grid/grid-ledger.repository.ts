import { inject, Injectable } from '@angular/core';
import { Category, LedgerData, Transaction } from '../../models/ledger.models';
import { currentMonthKey, monthKeyOf, monthLabel } from '../../../shared/utils/date.utils';
import { APP_CONFIG } from '../../config/app-config';
import { LedgerRepository, SaveAttempt } from '../ledger.repository';
import { indexHeaders, rowToCategory } from '../sheets/sheet-mapping';
import { a1, Cell, columnLetter, Row, SheetsApi } from '../sheets/sheets-api';
import {
  appendAmount,
  CATEGORIES_SHEET,
  categoryRows,
  CellRef,
  currentTransactions,
  dayColumns,
  findGridMonth,
  GRID_SHEET,
  gridCategories,
  historyTransactions,
  holdsWrite,
  normalizeCategory,
  parseCell,
  parseCellId,
  replaceAmount,
  salaryCell,
  SALARY,
  sameCell,
  startMonth,
  YearTab,
  yearTabMonths,
} from './grid-layout';

const GRID_RANGE = 'A1:AH300';
const YEAR_TAB_RANGE = 'A1:AA80';

export interface Workbook {
  title: string;
  locale: string;
  /** The month in `Общи`; null when none is closed and the sheet doesn't say where it starts. */
  month: string | null;
  sheets: { sheetId: number; title: string; index: number }[];
  grid: { formulas: Row[]; values: Row[] };
  tabs: YearTab[];
  /** The `Категории` tab, when there is one. */
  categoryRows: Row[] | null;
}

interface LoadedState {
  gridMonth: string;
  decimalComma: boolean;
  salary: CellRef | null;
  /** Amount of every editable transaction at load time, to detect changes made meanwhile. */
  amounts: Map<string, number>;
}

/**
 * The original layout: typing into the `Общи` grid, closing months into year tabs.
 * The app writes exactly what a person would type: adding 12.50 on the 3rd turns
 * `=4.15+3.3` into `=4.15+3.3+12.5`. Closed months are read-only monthly totals.
 */
@Injectable({ providedIn: 'root' })
export class GridLedgerRepository extends LedgerRepository {
  override readonly storesDetails = false;
  override readonly reloadsAfterWrite = true;

  private readonly api = inject(SheetsApi);
  private readonly locale = inject(APP_CONFIG).locale;
  private state: LoadedState | null = null;

  async load(): Promise<LedgerData> {
    const workbook = await this.readWorkbook();
    const { locale, grid, tabs, categoryRows: categorySheet } = workbook;
    const gridMonth = workbook.month ?? currentMonthKey();

    const salaryTab = tabs.find((t) => salaryCell(t, gridMonth));
    const salaryRef = salaryTab ? salaryCell(salaryTab, gridMonth) : null;
    const salary =
      salaryTab && salaryRef
        ? {
            ref: salaryRef,
            formula: salaryTab.formulas[salaryRef.row]?.[salaryRef.col],
            value: salaryTab.values[salaryRef.row]?.[salaryRef.col],
          }
        : null;

    const current = currentTransactions(grid.formulas, grid.values, gridMonth, salary);
    this.state = {
      gridMonth,
      decimalComma: usesDecimalComma(locale),
      salary: salaryRef,
      amounts: new Map(current.map((t) => [t.id, t.amount])),
    };

    return {
      transactions: [...historyTransactions(tabs, grid.values, gridMonth), ...current],
      categories: gridCategories(
        grid.formulas,
        !!salaryRef,
        categorySheet ? budgets(categorySheet) : [],
      ),
      writableMonth: gridMonth,
    };
  }

  /**
   * Fresh read of `Общи`, every year tab and the optional `Категории` tab.
   * `sheetId`: another spreadsheet than the connected one, to check it before connecting.
   */
  async readWorkbook(sheetId?: string): Promise<Workbook> {
    const { title, locale, sheets } = await this.api.metadata(sheetId);
    const titles = sheets.map((s) => s.title);
    if (!titles.includes(GRID_SHEET)) throw new Error(`Няма раздел „${GRID_SHEET}“ в таблицата.`);

    const yearTitles = titles.filter((t) => yearTabMonths(t));
    const hasCategories = titles.includes(CATEGORIES_SHEET);
    const ranges = [
      a1(GRID_SHEET, GRID_RANGE),
      ...yearTitles.map((t) => a1(t, YEAR_TAB_RANGE)),
      ...(hasCategories ? [a1(CATEGORIES_SHEET, 'A:Z')] : []),
    ];
    const [formulas, values] = await Promise.all([
      this.api.batchGet(ranges, 'FORMULA', sheetId),
      this.api.batchGet(ranges, 'UNFORMATTED_VALUE', sheetId),
    ]);
    const tabs = yearTitles.map((title, i) => ({
      title,
      months: yearTabMonths(title)!,
      formulas: formulas[i + 1] ?? [],
      values: values[i + 1] ?? [],
    }));

    return {
      title,
      locale,
      month: findGridMonth(tabs, startMonth(values[0] ?? [])),
      sheets,
      grid: { formulas: formulas[0] ?? [], values: values[0] ?? [] },
      tabs,
      categoryRows: hasCategories ? (values.at(-1) ?? []) : null,
    };
  }

  async add(transaction: Transaction, attempt?: SaveAttempt): Promise<void> {
    if (attempt?.previous) {
      const { ref, value } = JSON.parse(attempt.previous) as { ref: CellRef; value: Cell };
      const [cell] = await this.readCells([ref]);
      if (holdsWrite(cell, value)) return;
    }
    const target = await this.targetCell(transaction);
    const [cell] = await this.readCells([target]);
    const value = appendAmount(cell, transaction.amount, this.decimalComma);
    attempt?.record(JSON.stringify({ ref: target, value }));
    await this.write([[target, value]]);
  }

  async update(transaction: Transaction): Promise<void> {
    const { ref, index } = this.editable(transaction.id);
    const target = await this.targetCell(transaction);
    if (sameCell(ref, target)) {
      const [cell] = await this.readCells([ref], transaction.id, index);
      await this.write([[ref, replaceAmount(cell, index, transaction.amount, this.decimalComma)]]);
      return;
    }
    const [from, to] = await this.readCells([ref, target], transaction.id, index);
    await this.write([
      [ref, replaceAmount(from, index, null, this.decimalComma)],
      [target, appendAmount(to, transaction.amount, this.decimalComma)],
    ]);
  }

  async remove(id: string): Promise<void> {
    const { ref, index } = this.editable(id);
    const [cell] = await this.readCells([ref], id, index);
    await this.write([[ref, replaceAmount(cell, index, null, this.decimalComma)]]);
  }

  private get decimalComma(): boolean {
    return this.state?.decimalComma ?? false;
  }

  private editable(id: string): { ref: CellRef; index: number } {
    const parsed = parseCellId(id);
    if (!parsed) {
      throw new Error('Сумите на приключени месеци се променят само в таблицата.');
    }
    return parsed;
  }

  /** Where a transaction goes: its category row and day in `Общи`, or the salary cell. */
  private async targetCell(transaction: Transaction): Promise<CellRef> {
    const state = this.state ?? (await this.load(), this.state!);
    if (monthKeyOf(transaction.date) !== state.gridMonth) {
      throw new Error(
        `В „${GRID_SHEET}“ е ${monthLabel(state.gridMonth, this.locale)}. ` +
          'Приключи месеца, преди да добавяш в друг.',
      );
    }

    if (transaction.type === 'income') {
      if (transaction.category !== SALARY || !state.salary) {
        throw new Error(`Приходите се записват само в реда „${SALARY}“ на годишния раздел.`);
      }
      return state.salary;
    }

    const [grid] = await this.api.batchGet([a1(GRID_SHEET, 'A1:AH60')], 'FORMULA');
    const wanted = normalizeCategory(transaction.group, transaction.category);
    const row = categoryRows(grid).find((r) => r.group === wanted.group && r.name === wanted.name);
    if (!row) throw new Error(`Няма ред „${transaction.category}“ в ${GRID_SHEET}.`);
    const day = Number(transaction.date.slice(8, 10));
    const col = [...dayColumns(grid[0], state.gridMonth)].find(([, d]) => d === day)?.[0];
    if (col === undefined) throw new Error(`Няма колона за ден ${day} в ${GRID_SHEET}.`);
    return { sheet: GRID_SHEET, row: row.row, col };
  }

  /**
   * Reads cells fresh before writing. When `id` is given, checks that the first cell still
   * holds that transaction's amount, so an edit never hits the wrong number.
   */
  private async readCells(refs: CellRef[], id?: string, index = 0) {
    const ranges = refs.map((r) => this.range(r));
    const [formulas, values] = await Promise.all([
      this.api.batchGet(ranges, 'FORMULA'),
      this.api.batchGet(ranges, 'UNFORMATTED_VALUE'),
    ]);
    const cells = refs.map((_, i) => parseCell(first(formulas[i]), first(values[i])));

    if (id !== undefined) {
      const expected = this.state?.amounts.get(id);
      const actual = cells[0].amounts[index];
      if (expected === undefined || actual === undefined || Math.abs(actual - expected) > 0.005) {
        throw new Error('Таблицата е променена междувременно. Презареди и опитай пак.');
      }
    }
    return cells;
  }

  private async write(changes: [CellRef, Cell][]): Promise<void> {
    await this.api.batchUpdate(
      changes.map(([ref, value]) => ({ range: this.range(ref), values: [[value]] })),
    );
  }

  private range(ref: CellRef): string {
    return a1(ref.sheet, `${columnLetter(ref.col)}${ref.row + 1}`);
  }
}

function first(rows: Row[] | undefined): Cell {
  return rows?.[0]?.[0];
}

function budgets(rows: Row[]): Category[] {
  const [header = [], ...rest] = rows;
  const headers = indexHeaders(header);
  return rest.map((row) => rowToCategory(row, headers)).filter((c): c is Category => c !== null);
}

/** Spreadsheet locales like bg_BG write 4,15 in formulas. */
function usesDecimalComma(locale: string): boolean {
  try {
    const parts = new Intl.NumberFormat(locale.replace('_', '-')).formatToParts(1.5);
    return parts.find((p) => p.type === 'decimal')?.value === ',';
  } catch {
    return false;
  }
}
