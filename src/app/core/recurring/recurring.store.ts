import { inject, Injectable, signal } from '@angular/core';
import { toast } from '@spartan-ng/brain/sonner';
import { APP_CONFIG, isDemoMode } from '../config/app-config';
import { NoAccessError } from '../data/ledger.repository';
import { a1, Row, SheetsApi } from '../data/sheets/sheets-api';
import { RECURRING_SHEET, RecurringPayment, recurringToRows, rowsToRecurring } from './recurring';

const DEMO_KEY = 'mt.demo-recurring';
const MAX_ROWS = 200;

/**
 * The list of recurring payments, kept in its own small `Повтарящи` tab so both of you
 * see the same list (demo mode: this browser only). The app creates the tab on first save.
 */
@Injectable({ providedIn: 'root' })
export class RecurringStore {
  private readonly api = inject(SheetsApi);
  private readonly demo = isDemoMode(inject(APP_CONFIG));

  private readonly _items = signal<RecurringPayment[]>([]);
  private readonly _loaded = signal(false);
  readonly items = this._items.asReadonly();
  /** True once the list was read (an empty list then really means no payments). */
  readonly loaded = this._loaded.asReadonly();

  async load(force = false): Promise<void> {
    if (this._loaded() && !force) return;
    try {
      this._items.set(this.demo ? this.readDemo() : await this.readSheet());
      this._loaded.set(true);
    } catch (error) {
      // The shell opens the connect page for this one.
      if (error instanceof NoAccessError) return;
      toast.error(error instanceof Error ? error.message : 'Повтарящите не се заредиха');
    }
  }

  async save(item: RecurringPayment): Promise<void> {
    const exists = this._items().some((i) => i.id === item.id);
    await this.persist(
      exists ? this._items().map((i) => (i.id === item.id ? item : i)) : [...this._items(), item],
    );
  }

  async remove(id: string): Promise<void> {
    await this.persist(this._items().filter((i) => i.id !== id));
  }

  private async persist(items: RecurringPayment[]): Promise<void> {
    const previous = this._items();
    this._items.set(items);
    try {
      if (this.demo) localStorage.setItem(DEMO_KEY, JSON.stringify(items));
      else await this.writeSheet(items);
      toast.success('Запазено');
    } catch (error) {
      this._items.set(previous);
      toast.error(error instanceof Error ? error.message : 'Неуспешен запис');
    }
  }

  private readDemo(): RecurringPayment[] {
    return JSON.parse(localStorage.getItem(DEMO_KEY) ?? '[]') as RecurringPayment[];
  }

  private async readSheet(): Promise<RecurringPayment[]> {
    const { sheets } = await this.api.metadata();
    if (!sheets.some((s) => s.title === RECURRING_SHEET)) return [];
    const [rows] = await this.api.batchGet([a1(RECURRING_SHEET, 'A:G')], 'UNFORMATTED_VALUE');
    return rowsToRecurring(rows ?? []);
  }

  /** Rewrites the whole (small) tab; empty rows clear whatever was below. */
  private async writeSheet(items: RecurringPayment[]): Promise<void> {
    if (items.length + 1 > MAX_ROWS) throw new Error('Твърде много повтарящи се плащания.');
    const { sheets } = await this.api.metadata();
    if (!sheets.some((s) => s.title === RECURRING_SHEET)) {
      await this.api.spreadsheetBatchUpdate([
        { addSheet: { properties: { title: RECURRING_SHEET } } },
      ]);
    }
    const rows: Row[] = recurringToRows(items).map((row) =>
      // Text is written as typed (USER_ENTERED): never let a name become a formula.
      row.map((v) => (typeof v === 'string' && /^[=+\-@]/.test(v) ? `'${v}` : v)),
    );
    while (rows.length < MAX_ROWS) rows.push(['', '', '', '', '', '', '']);
    await this.api.batchUpdate([{ range: a1(RECURRING_SHEET, `A1:G${MAX_ROWS}`), values: rows }]);
  }
}
