import { describe, expect, it } from 'vitest';
import { Row } from '../sheets/sheets-api';
import {
  appendAmount,
  categoryRows,
  cellId,
  currentTransactions,
  findGridMonth,
  historyTransactions,
  parseCell,
  parseCellId,
  replaceAmount,
  YearTab,
  yearTabMonths,
} from './grid-layout';

const header: Row = [220, null, 'Дата', ...Array.from({ length: 31 }, (_, i) => i + 1)];

const grid: Row[] = [
  header,
  ['Необходими разходи', 'Супермаркет', '=SUM(D2:AH2)', 6.37, '=4.15+3.3'],
  [null, 'Ресторант', '=SUM(D3:AH3)', '=5.5+7.8'],
  ['Медицински ', 'Прегледи, изследвания', '=SUM(D4:AH4)'],
  ['Почивки', null, '=SUM(D5:AH5)', null, null, null, null, '47.85'],
  ['Общо', null, '=SUM(C2:C5)', 999],
  ['Общо разходи от 01.12.2021', null, 'Дневно', 'Месечно/Разход'],
  ['Декември 2021', null, null, 1955.83, 3911.66, 0],
  [null, 'януари 2022', null, 2000, 4000, 500],
];

function yearTab(title: string, rows: Row[]): YearTab {
  return { title, months: yearTabMonths(title)!, values: rows, formulas: rows };
}

describe('grid cells', () => {
  it('splits sums into separate amounts', () => {
    expect(parseCell('=4.15+3.3')).toEqual({ kind: 'sum', amounts: [4.15, 3.3] });
    expect(parseCell(6.37)).toEqual({ kind: 'sum', amounts: [6.37] });
    expect(parseCell('47.85')).toEqual({ kind: 'sum', amounts: [47.85] });
    expect(parseCell('=4,15+3,3')).toEqual({ kind: 'sum', amounts: [4.15, 3.3] });
    expect(parseCell(null)).toEqual({ kind: 'sum', amounts: [] });
  });

  it('keeps other formulas as one amount and refuses text', () => {
    expect(parseCell('=10-2', 8)).toEqual({ kind: 'formula', amounts: [8], formula: '=10-2' });
    expect(parseCell('бележка').kind).toBe('text');
    expect(() => appendAmount(parseCell('бележка'), 5, false)).toThrow();
  });

  it('appends the way a person would type it', () => {
    expect(appendAmount(parseCell(null), 12.5, false)).toBe(12.5);
    expect(appendAmount(parseCell(6.37), 12.5, false)).toBe('=6.37+12.5');
    expect(appendAmount(parseCell('=4.15+3.3'), 2, false)).toBe('=4.15+3.3+2');
    expect(appendAmount(parseCell('=10-2', 8), 2, false)).toBe('=10-2+2');
    expect(appendAmount(parseCell('47.85'), 1.1, true)).toBe('=47,85+1,1');
  });

  it('replaces or removes one amount and leaves the rest', () => {
    const cell = parseCell('=4.15+3.3+2');
    expect(replaceAmount(cell, 1, 5, false)).toBe('=4.15+5+2');
    expect(replaceAmount(cell, 0, null, false)).toBe('=3.3+2');
    expect(replaceAmount(parseCell('=4.15+3.3'), 0, null, false)).toBe(3.3);
    expect(replaceAmount(parseCell(6.37), 0, null, false)).toBe('');
  });

  it('round-trips ids', () => {
    const ref = { sheet: 'Общи', row: 1, col: 4 };
    expect(parseCellId(cellId(ref, 1))).toEqual({ ref, index: 1 });
    expect(parseCellId('history|2026|3|0')).toBeNull();
  });
});

describe('grid layout', () => {
  it('reads category rows with groups carried down and names normalized', () => {
    expect(categoryRows(grid).map((r) => `${r.row}:${r.group}›${r.name}`)).toEqual([
      '1:Необходими разходи›Супермаркет',
      '2:Необходими разходи›Ресторант',
      '3:Медицински›Прегледи, изследвания',
      '4:Почивки›Почивки',
    ]);
  });

  it('turns the current grid into one transaction per amount', () => {
    const list = currentTransactions(grid, grid, '2026-12', null);
    expect(list.map((t) => `${t.date} ${t.category} ${t.amount}`)).toEqual([
      '2026-12-01 Супермаркет 6.37',
      '2026-12-02 Супермаркет 4.15',
      '2026-12-02 Супермаркет 3.3',
      '2026-12-01 Ресторант 5.5',
      '2026-12-01 Ресторант 7.8',
      '2026-12-05 Почивки 47.85',
    ]);
    expect(list.every((t) => !t.locked)).toBe(true);
  });

  it('puts the grid on the month after the last closed one', () => {
    const tab = yearTab('2026', [[null, null, 'януари'], ['Почивки', null, 100, 0, 50], ['Общо']]);
    expect(findGridMonth([tab], '2026-07')).toBe('2026-04');
    expect(findGridMonth([], '2026-07')).toBe('2026-07');
  });

  it('builds read-only history in EUR, with salaries from year tabs winning', () => {
    const y2021 = yearTab('2022+2023', [[], ['Почивки', null, 195.583], ['Общо']]);
    const y2026 = yearTab('2026', [[], ['Почивки', null, 100], ['Общо'], ['Заплати', null, 3000]]);
    const list = historyTransactions([y2021, y2026], grid, '2026-02');
    const show = (t: { date: string; type: string; category: string; amount: number }) =>
      `${t.date} ${t.type} ${t.category} ${t.amount}`;
    expect(list.map(show).sort()).toEqual(
      [
        '2021-12-01 expense Почивки 100',
        '2021-12-01 income Заплати 2000',
        '2022-01-01 expense Неразпределени 1022.58',
        '2022-01-01 income Бонуси 255.65',
        '2022-01-01 income Заплати 2045.17',
        '2026-01-01 expense Почивки 100',
        '2026-01-01 income Заплати 3000',
      ].sort(),
    );
    expect(list.every((t) => t.locked)).toBe(true);
  });
});
