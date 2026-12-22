import { Cell, columnLetter, Row } from '../sheets/sheets-api';
import { categoryRows, CellRef, GRID_SHEET, parseCell, SALARY, YearTab } from './grid-layout';

/**
 * Closing a month, the way it's done by hand: copy each category's total from the
 * `Общи` grid into the month's column of the year tab, then clear the grid.
 */

export interface ClosingLine {
  group: string;
  name: string;
  amount: number;
  /** Year-tab row label when it differs from the grid (a renamed row matched by position). */
  targetLabel: string | null;
  /** E.g. an amount typed as text, which the sheet's own sum skips. */
  note: string | null;
}

export interface ClosingPlan {
  month: string;
  tab: string;
  column: string;
  lines: ClosingLine[];
  total: number;
  /** Anything here blocks closing. */
  problems: string[];
  /** Year-tab totals plus the emptied grid, written in one request. */
  writes: { ref: CellRef; value: Cell }[];
  gridClear: { firstRow: number; lastRow: number } | null;
}

const TOTAL_LABEL = 'Общо';
const FIRST_DAY_COL = 3; // D
const LAST_DAY_COL = 33; // AH

function text(value: Cell): string {
  return value === null || value === undefined ? '' : String(value).trim();
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function isRealFormula(value: Cell): boolean {
  return typeof value === 'string' && value.startsWith('=') && parseCell(value).kind !== 'sum';
}

/** Moves relative column references by `delta`, like dragging a formula to the right. */
export function shiftColumns(formula: string, delta: number): string {
  return formula.replace(
    /(?<![A-Za-z_$])(\$?)([A-Z]{1,3})(\$?)(\d+)(?![\d(])/g,
    (match, colAbs: string, letters: string, rowAbs: string, row: string) => {
      if (colAbs) return match;
      const index = [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
      return `${columnLetter(index + delta)}${rowAbs}${row}`;
    },
  );
}

export function planClose(
  grid: { formulas: Row[]; values: Row[] },
  tab: YearTab | undefined,
  month: string,
): ClosingPlan {
  const plan: ClosingPlan = {
    month,
    tab: tab?.title ?? month.slice(0, 4),
    column: '',
    lines: [],
    total: 0,
    problems: [],
    writes: [],
    gridClear: null,
  };
  if (!tab) {
    plan.problems.push(`Няма раздел „${plan.tab}“ за годината.`);
    return plan;
  }
  const monthIndex = tab.months.indexOf(month);
  if (monthIndex === -1) {
    plan.problems.push(`Разделът „${tab.title}“ няма колона за този месец.`);
    return plan;
  }
  const col = 2 + monthIndex;
  plan.column = columnLetter(col);

  const gridRows = categoryRows(grid.formulas);
  const tabRows = categoryRows(tab.formulas);
  const key = (r: { group: string; name: string }) => `${r.group}|${r.name}`;
  const tabByName = new Map(tabRows.map((r) => [key(r), r]));
  const gridNames = new Set(gridRows.map(key));

  if (tabRows.some((r) => text(tab.values[r.row]?.[col]) !== '')) {
    plan.problems.push(
      `${plan.column} в „${tab.title}“ вече е попълнена. Месецът изглежда приключен.`,
    );
  }

  for (const row of gridRows) {
    const amounts: number[] = [];
    const notes: string[] = [];
    for (let c = FIRST_DAY_COL; c <= LAST_DAY_COL; c++) {
      const raw = grid.formulas[row.row]?.[c];
      const cell = parseCell(raw, grid.values[row.row]?.[c]);
      if (cell.kind === 'text') notes.push(`текст в ${columnLetter(c)}${row.row + 1} е пропуснат`);
      if (typeof raw === 'string' && /^\d/.test(raw.trim()))
        notes.push(`${raw} е въведено като текст`);
      amounts.push(...cell.amounts);
    }
    const amount = round2(amounts.reduce((sum, a) => sum + a, 0));

    // By name; otherwise the same row, if that year-tab row isn't claimed by another name.
    let target = tabByName.get(key(row));
    if (!target) {
      const samePosition = tabRows.find((r) => r.row === row.row);
      if (samePosition && !gridNames.has(key(samePosition))) target = samePosition;
    }
    if (!target) {
      plan.problems.push(`Няма ред за „${row.name}“ в „${tab.title}“.`);
      continue;
    }

    plan.lines.push({
      group: row.group,
      name: row.name,
      amount,
      targetLabel: key(target) === key(row) ? null : target.name,
      note: notes.length ? notes.join(', ') : null,
    });
    plan.writes.push({ ref: { sheet: tab.title, row: target.row, col }, value: amount });
  }
  plan.total = round2(plan.lines.reduce((sum, l) => sum + l.amount, 0));

  // Summary rows under the categories: a total, and formulas continued from last month.
  const firstTabRow = tabRows[0]?.row ?? 1;
  const lastTabRow = tabRows.at(-1)?.row ?? firstTabRow;
  for (let r = lastTabRow + 1; r < tab.formulas.length; r++) {
    const label = text(tab.formulas[r]?.[0]);
    const current = tab.formulas[r]?.[col];
    if (!label || label === SALARY || isRealFormula(current)) continue;
    const ref = { sheet: tab.title, row: r, col };
    if (label === TOTAL_LABEL) {
      plan.writes.push({
        ref,
        value: `=SUM(${plan.column}${firstTabRow + 1}:${plan.column}${lastTabRow + 1})`,
      });
    } else {
      // The nearest month to the left that has a formula (some months hold typed numbers).
      for (let c = col - 1; c >= 2; c--) {
        if (isRealFormula(tab.formulas[r]?.[c])) {
          plan.writes.push({ ref, value: shiftColumns(String(tab.formulas[r][c]), col - c) });
          break;
        }
      }
    }
  }

  if (gridRows.length) {
    plan.gridClear = { firstRow: gridRows[0].row, lastRow: gridRows.at(-1)!.row };
  }
  return plan;
}

/** Values for `Общи!D{first}:AH{last}`, all empty. */
export function emptyGrid(clear: { firstRow: number; lastRow: number }): Row[] {
  return Array.from({ length: clear.lastRow - clear.firstRow + 1 }, () =>
    Array.from({ length: LAST_DAY_COL - FIRST_DAY_COL + 1 }, () => ''),
  );
}

export function gridClearRange(clear: { firstRow: number; lastRow: number }): string {
  return `'${GRID_SHEET}'!${columnLetter(FIRST_DAY_COL)}${clear.firstRow + 1}:${columnLetter(LAST_DAY_COL)}${clear.lastRow + 1}`;
}

/**
 * Sheets API requests that add next year's tab: a copy of this year's with the amounts
 * emptied. Sent together, so a half-made copy (still holding this year's amounts) can't exist.
 */
export function nextYearRequests(
  tab: YearTab,
  source: { sheetId: number; index: number },
  title: string,
  newSheetId: number,
): unknown[] {
  // Neighbouring cells of a row go into one range.
  const ranges: { row: number; from: number; to: number }[] = [];
  for (const { row, col } of amountsToClear(tab)) {
    const last = ranges.at(-1);
    if (last?.row === row && last.to === col) last.to++;
    else ranges.push({ row, from: col, to: col + 1 });
  }
  return [
    {
      duplicateSheet: {
        sourceSheetId: source.sheetId,
        insertSheetIndex: source.index,
        newSheetId,
        newSheetName: title,
      },
    },
    ...ranges.map(({ row, from, to }) => ({
      updateCells: {
        range: {
          sheetId: newSheetId,
          startRowIndex: row,
          endRowIndex: row + 1,
          startColumnIndex: from,
          endColumnIndex: to,
        },
        fields: 'userEnteredValue',
      },
    })),
  ];
}

/**
 * Cells to empty in a copy of a year tab, so it can serve as next year's tab:
 * amounts and typed sums in the month columns. Real formulas (totals) stay.
 */
export function amountsToClear(tab: YearTab): CellRef[] {
  const refs: CellRef[] = [];
  tab.formulas.forEach((row, r) => {
    if (r === 0) return;
    for (let c = 2; c < 2 + tab.months.length; c++) {
      const value = row?.[c];
      if (text(value) !== '' && !isRealFormula(value))
        refs.push({ sheet: tab.title, row: r, col: c });
    }
  });
  return refs;
}
