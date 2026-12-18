import { Row } from '../sheets/sheets-api';
import { categoryRows, dayColumns, GRID_SHEET, START_MONTH_LABEL, YearTab } from './grid-layout';
import { planClose } from './month-closing';

const MONTHS =
  'януари февруари март април май юни юли август септември октомври ноември декември'.split(' ');

/**
 * What would stop the app from using this spreadsheet, in words for the person connecting
 * it. Empty = the layout fits. Reads only.
 */
export function layoutProblems(
  grid: { formulas: Row[]; values: Row[] },
  tabs: YearTab[],
  /** Null when no month is closed and the sheet doesn't say where it starts. */
  month: string | null,
): string[] {
  const problems: string[] = [];

  const days = dayColumns(grid.formulas[0], '2026-01');
  if (days.size !== 31 || [...days].some(([col, day]) => col !== day + 2)) {
    problems.push(`В „${GRID_SHEET}“ дните 1–31 трябва да са на ред 1, от колона D до AH.`);
  }
  if (!grid.formulas.some((row) => label(row?.[0]).startsWith('Общо'))) {
    problems.push(`В „${GRID_SHEET}“ няма ред „Общо“ под категориите (в колона A).`);
  } else if (!categoryRows(grid.formulas).length) {
    problems.push(`В „${GRID_SHEET}“ няма категории над реда „Общо“.`);
  }

  if (!month) {
    problems.push(
      `Няма приключен месец. За да започнеш, напиши в „${GRID_SHEET}“, под „Общо“: ` +
        `„${START_MONTH_LABEL}“ в колона A и месеца в колона B, напр. 2026-12.`,
    );
  }
  // Without a usable grid the row-by-row comparison below would only add noise.
  if (problems.length || !month) return problems;

  const tab = tabs.find((t) => t.title === month.slice(0, 4));
  if (!tab) return [`Няма раздел „${month.slice(0, 4)}“ за годината.`];

  // Headers may have typos, but a known month in the wrong column means shifted columns.
  const shifted = (tab.values[0] ?? []).some((value, col) => {
    const index = MONTHS.indexOf(label(value).toLowerCase());
    return index !== -1 && col !== index + 2;
  });
  if (shifted) return [`В „${tab.title}“ месеците трябва да са от колона C (януари) до N.`];
  if (!tab.values.some((row) => label(row?.[0]).startsWith('Общо'))) {
    return [`В „${tab.title}“ няма ред „Общо“ под категориите (в колона A).`];
  }
  // The same check as before closing the month: every category has a row in the year tab.
  return planClose(grid, tab, month).problems;
}

function label(value: unknown): string {
  return value === null || value === undefined ? '' : String(value).trim();
}
