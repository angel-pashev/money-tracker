import { describe, expect, it } from 'vitest';
import { Row } from '../sheets/sheets-api';
import { blankGridRows, blankYearRows } from './blank-workbook';
import { findGridMonth, startMonth, YearTab, yearTabMonths } from './grid-layout';
import { layoutProblems } from './layout-check';
import { planClose } from './month-closing';

function yearTab(title: string, rows: Row[]): YearTab {
  return { title, months: yearTabMonths(title)!, values: rows, formulas: rows };
}
const asGrid = (rows: Row[]) => ({ formulas: rows, values: rows });
const blank = () => blankGridRows('2026-12');
const tabs = () => [yearTab('2026', blankYearRows())];

describe('a new empty spreadsheet', () => {
  it('passes the layout check and can close its first month', () => {
    const grid = blank();
    expect(layoutProblems(asGrid(grid), tabs(), '2026-12')).toEqual([]);

    grid[1][3] = 12.5;
    const plan = planClose(asGrid(grid), tabs()[0], '2026-12');
    expect(plan.problems).toEqual([]);
    expect(plan.total).toBe(12.5);
    expect(plan.writes[0]).toEqual({ ref: { sheet: '2026', row: 1, col: 13 }, value: 12.5 });
  });

  it('stays on its first month until that one is closed', () => {
    expect(findGridMonth(tabs(), startMonth(blank()))).toBe('2026-12');
    const closed = blankYearRows();
    closed[1][13] = 12.5;
    expect(findGridMonth([yearTab('2026', closed)], startMonth(blank()))).toBe('2027-01');
  });

  it('reads the first month as text or as a date', () => {
    expect(startMonth([['Първи месец', '2026-12']])).toBe('2026-12');
    expect(startMonth([['Първи месец', 46357]])).toBe('2026-12');
    expect(startMonth([['Първи месец', 'декември']])).toBeNull();
    expect(startMonth([])).toBeNull();
  });
});

describe('layoutProblems', () => {
  it('finds moved day columns and a missing total row', () => {
    const grid = blank()
      .filter((row) => row[0] !== 'Общо')
      .map((row) => ['', ...row]);
    const problems = layoutProblems(asGrid(grid), tabs(), '2026-12');
    expect(problems).toHaveLength(2);
    expect(problems[0]).toContain('дните');
    expect(problems[1]).toContain('Общо');
  });

  it('asks for the first month when nothing is closed', () => {
    expect(layoutProblems(asGrid(blank()), tabs(), null)[0]).toContain('Първи месец');
  });

  it('finds a missing year tab, moved months and a category without a row', () => {
    expect(layoutProblems(asGrid(blank()), [], '2026-12')[0]).toContain('2026');

    const moved = blankYearRows().map((row) => [row[0], '', ...row.slice(1)]);
    expect(layoutProblems(asGrid(blank()), [yearTab('2026', moved)], '2026-12')[0]).toContain(
      'месеците',
    );

    const grid = blank();
    grid.splice(2, 0, ['', 'Домашен любимец']);
    expect(layoutProblems(asGrid(grid), tabs(), '2026-12')[0]).toContain('Домашен любимец');
  });
});
