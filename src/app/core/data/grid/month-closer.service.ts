import { inject, Injectable } from '@angular/core';
import { currentMonthKey } from '../../../shared/utils/date.utils';
import { a1, Cell, columnLetter, SheetsApi } from '../sheets/sheets-api';
import { CellRef, findGridMonth, YearTab } from './grid-layout';
import { GridLedgerRepository } from './grid-ledger.repository';
import { amountsToClear, ClosingPlan, emptyGrid, gridClearRange, planClose } from './month-closing';

/** Previews and performs "close the month" on the `Общи` grid. */
@Injectable({ providedIn: 'root' })
export class MonthCloser {
  private readonly api = inject(SheetsApi);
  private readonly repository = inject(GridLedgerRepository);

  async preview(): Promise<ClosingPlan> {
    const { grid, tabs } = await this.repository.readWorkbook();
    const month = findGridMonth(tabs, currentMonthKey());
    return planClose(grid, findTab(tabs, month), month);
  }

  /**
   * Re-plans from a fresh read and only writes if nothing changed since `preview`.
   * Returns the title of next year's tab when closing December created one.
   */
  async close(previewed: ClosingPlan): Promise<string | null> {
    const workbook = await this.repository.readWorkbook();
    const month = findGridMonth(workbook.tabs, currentMonthKey());
    const tab = findTab(workbook.tabs, month);
    const plan = planClose(workbook.grid, tab, month);

    if (plan.problems.length) throw new Error(plan.problems[0]);
    if (plan.month !== previewed.month || plan.total !== previewed.total) {
      throw new Error('Таблицата се промени след прегледа. Отвори прегледа отново.');
    }

    // Totals into the year tab and the emptied grid in one request: all or nothing.
    await this.api.batchUpdate([
      ...plan.writes.map(({ ref, value }) => ({ range: cellRange(ref), values: [[value]] })),
      ...(plan.gridClear
        ? [{ range: gridClearRange(plan.gridClear), values: emptyGrid(plan.gridClear) }]
        : []),
    ]);

    if (!month.endsWith('-12') || !tab) return null;
    return this.createNextYear(tab, workbook.sheets);
  }

  /** A copy of this year's tab with all amounts emptied; formulas (totals) stay. */
  private async createNextYear(
    tab: YearTab,
    sheets: { sheetId: number; title: string; index: number }[],
  ): Promise<string | null> {
    const title = String(Number(tab.title) + 1);
    const source = sheets.find((s) => s.title === tab.title);
    if (!source || sheets.some((s) => s.title === title)) return null;

    await this.api.spreadsheetBatchUpdate([
      {
        duplicateSheet: {
          sourceSheetId: source.sheetId,
          insertSheetIndex: source.index,
          newSheetName: title,
        },
      },
    ]);
    const clear = amountsToClear({ ...tab, title });
    if (clear.length) {
      await this.api.batchUpdate(
        clear.map((ref) => ({ range: cellRange(ref), values: [['' as Cell]] })),
      );
    }
    return title;
  }
}

function findTab(tabs: YearTab[], month: string): YearTab | undefined {
  return tabs.find((t) => t.title === month.slice(0, 4));
}

function cellRange(ref: CellRef): string {
  return a1(ref.sheet, `${columnLetter(ref.col)}${ref.row + 1}`);
}
