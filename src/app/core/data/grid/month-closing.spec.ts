import { describe, expect, it } from 'vitest';
import { Row } from '../sheets/sheets-api';
import { YearTab, yearTabMonths } from './grid-layout';
import {
  amountsToClear,
  emptyGrid,
  gridClearRange,
  planClose,
  shiftColumns,
} from './month-closing';

const header: Row = [null, null, 'Дата', ...Array.from({ length: 31 }, (_, i) => i + 1)];
const grid: Row[] = [
  header,
  ['Необходими разходи', 'Супермаркет', '=SUM(D2:AH2)', 6.37, '=4.15+3.3'],
  [null, 'Ресторант', '=SUM(D3:AH3)'],
  ['Сметки', 'Наем+заем', '=SUM(D4:AH4)', 330],
  ['Кола', 'Бензин', '=SUM(D5:AH5)', null, '47.85'],
  ['Общо', null, '=SUM(C2:C5)'],
];
const values: Row[] = grid.map((row) =>
  row.map((v) => (typeof v === 'string' && v.startsWith('=4.15') ? 7.45 : v)),
);

function tab(rows: Row[]): YearTab {
  return { title: '2026', months: yearTabMonths('2026')!, formulas: rows, values: rows };
}

// November (M) filled, December (N) empty. "Наем" is the old name of "Наем+заем".
const novIndex = 2 + 10;
function yearRow(label: Row, nov: unknown): Row {
  const row: Row = [...label];
  row[novIndex] = nov as number;
  return row;
}
const year2026 = tab([
  [null, null, 'януари'],
  yearRow(['Необходими разходи', 'Супермаркет'], 596.36),
  yearRow([null, 'Ресторант'], 17.5),
  yearRow(['Сметки', 'Наем'], 846.62),
  yearRow(['Кола', 'Бензин'], 43.74),
  yearRow(['Общо'], 3855.22),
  yearRow(['Без инвестиции'], '=M6-M4'),
  yearRow(['Заплати'], '=1953.38+1243.06'),
]);

describe('closing a month', () => {
  it('copies category totals into the month column and clears the grid', () => {
    const plan = planClose({ formulas: grid, values }, year2026, '2026-12');
    expect(plan.problems).toEqual([]);
    expect(plan.column).toBe('N');
    expect(plan.lines.map((l) => [l.name, l.amount, l.targetLabel])).toEqual([
      ['Супермаркет', 13.82, null],
      ['Ресторант', 0, null],
      ['Наем+заем', 330, null], // old name, matched through the rename table
      ['Бензин', 47.85, null],
    ]);
    expect(plan.lines[3].note).toContain('47.85');
    expect(plan.total).toBe(391.67);
    expect(plan.writes.map((w) => `${w.ref.row}:${w.value}`)).toEqual([
      '1:13.82',
      '2:0',
      '3:330',
      '4:47.85',
      '5:=SUM(N2:N5)',
      '6:=N6-N4',
    ]);
    expect(gridClearRange(plan.gridClear!)).toBe("'Общи'!D2:AH5");
    expect(emptyGrid(plan.gridClear!)).toHaveLength(4);
  });

  it('refuses when the month is already filled in or the tab is missing', () => {
    expect(planClose({ formulas: grid, values }, year2026, '2026-11').problems[0]).toContain(
      'вече е попълнена',
    );
    expect(planClose({ formulas: grid, values }, undefined, '2027-01').problems[0]).toContain(
      '„2027“',
    );
  });

  it('shifts relative references like dragging a formula right', () => {
    expect(shiftColumns('=M35-M31', 1)).toBe('=N35-N31');
    expect(shiftColumns('=SUM(C2:C30)*$B$1', 2)).toBe('=SUM(E2:E30)*$B$1');
    expect(shiftColumns('=Z1+LOG10(A1)', 1)).toBe('=AA1+LOG10(B1)');
  });

  it('empties amounts but keeps formulas when copying a year tab', () => {
    const cleared = amountsToClear(year2026).map((r) => `${r.row}:${r.col}`);
    expect(cleared).toContain(`7:${novIndex}`); // typed salary sum
    expect(cleared).toContain(`5:${novIndex}`); // typed total
    expect(cleared).not.toContain(`6:${novIndex}`); // real formula
  });
});
