import { inject, Injectable } from '@angular/core';
import { indexHeaders } from '../sheets/sheet-mapping';
import { a1, Cell, columnLetter, Row, SheetsApi } from '../sheets/sheets-api';
import { CATEGORIES_SHEET } from './grid-layout';

const HEADERS = ['group', 'name', 'type', 'monthly_budget'];

/** Monthly limit per group; null removes it. */
export type GroupBudgets = Record<string, number | null>;

/** Saves monthly limits to the `Категории` tab, creating it the first time. */
@Injectable({ providedIn: 'root' })
export class BudgetsService {
  private readonly api = inject(SheetsApi);

  async save(budgets: GroupBudgets): Promise<void> {
    const { sheets } = await this.api.metadata();
    let rows: Row[] = [];
    if (sheets.some((s) => s.title === CATEGORIES_SHEET)) {
      rows = (await this.api.batchGet([a1(CATEGORIES_SHEET, 'A:Z')], 'UNFORMATTED_VALUE'))[0] ?? [];
    } else {
      await this.api.spreadsheetBatchUpdate([
        { addSheet: { properties: { title: CATEGORIES_SHEET } } },
      ]);
    }
    await this.api.batchUpdate(
      budgetWrites(rows, budgets).map(({ row, col, value }) => ({
        range: a1(CATEGORIES_SHEET, `${columnLetter(col)}${row + 1}`),
        values: [[value]],
      })),
    );
  }
}

/**
 * The cells to write (0-based). One row per group holds its limit; limits on the group's
 * sub-categories are emptied, or they would add up with it. Other rows aren't touched.
 */
export function budgetWrites(
  rows: Row[],
  budgets: GroupBudgets,
): { row: number; col: number; value: Cell }[] {
  const isEmpty = !rows.some((row) => row.some((v) => text(v)));
  const headers = indexHeaders(isEmpty ? HEADERS : rows[0]);
  if (HEADERS.some((name) => !headers.has(name))) {
    throw new Error(
      `Раздел „${CATEGORIES_SHEET}“ трябва да има колони ${HEADERS.join(', ')} на ред 1.`,
    );
  }
  const col = (name: string) => headers.get(name)!;
  const writes: { row: number; col: number; value: Cell }[] = isEmpty
    ? HEADERS.map((value, i) => ({ row: 0, col: i, value }))
    : [];
  let next = isEmpty ? 1 : rows.length;

  for (const [group, budget] of Object.entries(budgets)) {
    let saved = false;
    rows.forEach((row, r) => {
      if (r === 0 || text(row[col('type')]) === 'income') return;
      const name = text(row[col('name')]);
      if ((text(row[col('group')]) || name) !== group) return;
      const isGroupRow = !saved && (!name || name === group);
      if (isGroupRow) saved = true;
      const value = isGroupRow && budget !== null ? budget : '';
      if (value !== '' || text(row[col('monthly_budget')])) {
        writes.push({ row: r, col: col('monthly_budget'), value });
      }
    });
    if (!saved && budget !== null) {
      const values = [group, group, 'expense', budget];
      HEADERS.forEach((name, i) => writes.push({ row: next, col: col(name), value: values[i] }));
      next++;
    }
  }
  return writes;
}

function text(value: Cell): string {
  return value === null || value === undefined ? '' : String(value).trim();
}
