import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { Transaction } from '../../models/ledger.models';
import { Cell, Row, SheetsApi } from '../sheets/sheets-api';
import { blankGridRows, blankYearRows } from './blank-workbook';
import { budgetWrites } from './budgets';
import { gridCategories, holdsWrite, parseCell } from './grid-layout';
import { GridLedgerRepository } from './grid-ledger.repository';
import { MonthCloser } from './month-closer.service';

/** A small in-memory spreadsheet. `fail` decides which write breaks, and when. */
class FakeSheets {
  tabs = new Map<string, Row[]>([
    ['Общи', blankGridRows('2026-12')],
    ['2026', blankYearRows()],
  ]);
  fail: 'before' | 'after' | 'create' | null = null;
  log: string[] = [];

  async metadata() {
    return {
      title: 'Тест',
      locale: 'bg_BG',
      sheets: [...this.tabs.keys()].map((title, index) => ({ sheetId: index + 7, title, index })),
    };
  }
  async batchGet(ranges: string[]): Promise<Row[][]> {
    return ranges.map((range) => {
      const [, title, first, last] = /^'(.+)'!([A-Z]+\d*)(?::(.+))?$/.exec(range)!;
      const rows = this.tabs.get(title)!;
      if (last) return structuredClone(rows);
      const [row, col] = position(first);
      return [[rows[row]?.[col]]];
    });
  }
  async batchUpdate(data: { range: string; values: Row[] }[]): Promise<void> {
    this.log.push('write');
    if (this.fail === 'before') throw new Error('Няма връзка');
    for (const { range, values } of data) {
      const [, title, first] = /^'(.+)'!([A-Z]+\d+)/.exec(range)!;
      const [row, col] = position(first);
      values.forEach((line, r) =>
        line.forEach((value, c) => ((this.tabs.get(title)![row + r] ??= [])[col + c] = value)),
      );
    }
    if (this.fail === 'after') throw new Error('Няма връзка');
  }
  async spreadsheetBatchUpdate(requests: any[]): Promise<void> {
    this.log.push('create');
    if (this.fail === 'create') throw new Error('Няма връзка');
    const [{ duplicateSheet }, ...clears] = requests;
    const source = [...this.tabs.keys()][duplicateSheet.sourceSheetId - 7];
    const copy = structuredClone(this.tabs.get(source)!);
    for (const { updateCells } of clears) {
      const r = updateCells.range;
      expect(r.sheetId).toBe(duplicateSheet.newSheetId);
      for (let c = r.startColumnIndex; c < r.endColumnIndex; c++) copy[r.startRowIndex][c] = '';
    }
    this.tabs.set(duplicateSheet.newSheetName, copy);
  }
}

function position(cell: string): [number, number] {
  const [, letters, row] = /^([A-Z]+)(\d+)$/.exec(cell)!;
  return [Number(row) - 1, [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1];
}

function setup(sheets: FakeSheets) {
  TestBed.configureTestingModule({ providers: [{ provide: SheetsApi, useValue: sheets }] });
  return { repository: TestBed.inject(GridLedgerRepository), closer: TestBed.inject(MonthCloser) };
}

const expense = (amount: number): Transaction => ({
  id: 'x',
  date: '2026-12-01',
  type: 'expense',
  amount,
  group: 'Необходими разходи',
  category: 'Супермаркет',
  person: '',
  note: '',
  createdAt: '',
  createdBy: '',
});

afterEach(() => TestBed.resetTestingModule());

describe('adding again after a failure', () => {
  for (const [fail, name] of [
    ['before', 'writes an entry that never arrived'],
    ['after', 'does not write an entry that did arrive a second time'],
  ] as const) {
    it(name, async () => {
      const sheets = new FakeSheets();
      sheets.tabs.get('Общи')![1][3] = 4;
      const { repository } = setup(sheets);
      let token = '';
      sheets.fail = fail;
      await expect(repository.add(expense(12.5), { record: (t) => (token = t) })).rejects.toThrow();
      sheets.fail = null;
      await repository.add(expense(12.5), { previous: token, record: () => undefined });
      expect(sheets.tabs.get('Общи')![1][3]).toBe('=4+12,5');
    });
  }

  it('recognises a write with more added after it', () => {
    const held = (cell: Cell, written: Cell) => holdsWrite(parseCell(cell, 1), written);
    expect(held('=4+12.5+3', '=4+12,5')).toBe(true);
    expect(held(12.5, 12.5)).toBe(true);
    expect(held(4, '=4+12,5')).toBe(false);
    expect(held('', 12.5)).toBe(false);
    expect(held('=10-2+5', '=10-2+5')).toBe(true);
    expect(held('=10-2+55', '=10-2+5')).toBe(false);
  });
});

describe('closing December', () => {
  const december = () => {
    const sheets = new FakeSheets();
    sheets.tabs.get('Общи')![1][3] = 12.5;
    const year = sheets.tabs.get('2026')!;
    year[1][12] = 300; // November
    year.find((row) => row[0] === 'Заплати')![12] = 2000;
    return sheets;
  };

  it('moves to January with an empty new year tab', async () => {
    const sheets = december();
    const { closer, repository } = setup(sheets);
    expect(await closer.close(await closer.preview())).toBe('2027');
    expect(sheets.log).toEqual(['create', 'write']);
    expect((await repository.readWorkbook()).month).toBe('2027-01');
    const amounts = sheets.tabs
      .get('2027')!
      .slice(1)
      .flatMap((r) => r.slice(2));
    expect(amounts.filter((v) => typeof v === 'number')).toEqual([]);
    expect(sheets.tabs.get('2026')![1][13]).toBe(12.5);
  });

  for (const fail of ['create', 'before'] as const) {
    it(`leaves December open and can be repeated when "${fail}" fails`, async () => {
      const sheets = december();
      const { closer, repository } = setup(sheets);
      const plan = await closer.preview();
      sheets.fail = fail;
      await expect(closer.close(plan)).rejects.toThrow();
      expect((await repository.readWorkbook()).month).toBe('2026-12');
      expect(sheets.tabs.get('Общи')![1][3]).toBe(12.5);

      sheets.fail = null;
      await closer.close(await closer.preview());
      expect((await repository.readWorkbook()).month).toBe('2027-01');
      expect(sheets.tabs.has('2027')).toBe(true);
    });
  }
});

describe('budgets', () => {
  it('starts an empty tab with headers', () => {
    const cells = budgetWrites([], { Кола: 200, Сметки: null });
    expect(cells.map((c) => `${c.row}:${c.col}:${c.value}`)).toEqual([
      '0:0:group',
      '0:1:name',
      '0:2:type',
      '0:3:monthly_budget',
      '1:0:Кола',
      '1:1:Кола',
      '1:2:expense',
      '1:3:200',
    ]);
  });

  it('replaces limits of the group only, and refuses a tab that is something else', () => {
    const rows: Row[] = [
      ['group', 'name', 'type', 'monthly_budget'],
      ['Сметки', 'Ток', 'expense', 50],
      ['Сметки', 'Сметки', 'expense', 100],
      ['Кола', 'Кола', 'expense', 80],
    ];
    expect(budgetWrites(rows, { Сметки: 300 })).toEqual([
      { row: 1, col: 3, value: '' },
      { row: 2, col: 3, value: 300 },
    ]);
    expect(budgetWrites(rows, { Кола: null })).toEqual([{ row: 3, col: 3, value: '' }]);
    expect(() => budgetWrites([['Мои бележки']], { Кола: 1 })).toThrow();
  });

  it('counts a group limit once', () => {
    const limit = { group: 'Сметки', name: 'Сметки', type: 'expense' as const, monthlyBudget: 300 };
    const categories = gridCategories(blankGridRows('2026-12'), false, [limit]);
    expect(categories.filter((c) => c.monthlyBudget).map((c) => c.monthlyBudget)).toEqual([300]);
  });
});
