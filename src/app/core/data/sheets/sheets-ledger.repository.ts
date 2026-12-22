import { inject, Injectable } from '@angular/core';
import { Category, LedgerData, Transaction } from '../../models/ledger.models';
import { LedgerRepository, SaveAttempt } from '../ledger.repository';
import {
  CATEGORIES_SHEET,
  HeaderIndex,
  indexHeaders,
  Row,
  rowToCategory,
  rowToTransaction,
  TRANSACTIONS_SHEET,
  transactionToRow,
} from './sheet-mapping';
import { a1, columnLetter, SheetsApi } from './sheets-api';

/**
 * List layout: one row per transaction in the `Транзакции` tab. Rows are always located
 * by their `id` cell right before writing, never by a cached row number, so sorting or
 * editing the sheet by hand in between is safe.
 */
@Injectable({ providedIn: 'root' })
export class SheetsLedgerRepository extends LedgerRepository {
  private readonly api = inject(SheetsApi);

  private headers: HeaderIndex | null = null;
  private transactionsSheetGid: number | null = null;

  async load(): Promise<LedgerData> {
    const [txValues, catValues] = await this.api.batchGet(
      [TRANSACTIONS_SHEET, CATEGORIES_SHEET].map((sheet) => a1(sheet, 'A:Z')),
      'UNFORMATTED_VALUE',
    );
    const [txHeader = [], ...txRows] = txValues ?? [];
    const [catHeader = [], ...catRows] = catValues ?? [];
    this.headers = indexHeaders(txHeader);
    const categoryHeaders = indexHeaders(catHeader);

    return {
      transactions: txRows
        .map((row) => rowToTransaction(row, this.headers!))
        .filter((tx): tx is Transaction => tx !== null),
      categories: catRows
        .map((row) => rowToCategory(row, categoryHeaders))
        .filter((c): c is Category => c !== null),
    };
  }

  async add(transaction: Transaction, attempt?: SaveAttempt): Promise<void> {
    const headers = await this.ensureHeaders();
    if (attempt?.previous && (await this.findRow(transaction.id)) !== null) return;
    attempt?.record('sent');
    await this.api.append(a1(TRANSACTIONS_SHEET, 'A1'), [this.toSafeRow(transaction, headers)]);
  }

  async update(transaction: Transaction): Promise<void> {
    const headers = await this.ensureHeaders();
    const rowNumber = await this.findRowNumber(transaction.id);
    await this.api.put(a1(TRANSACTIONS_SHEET, `A${rowNumber}`), [
      this.toSafeRow(transaction, headers),
    ]);
  }

  async remove(id: string): Promise<void> {
    const rowNumber = await this.findRowNumber(id);
    const sheetId = await this.transactionsGid();
    await this.api.spreadsheetBatchUpdate([
      {
        deleteDimension: {
          range: { sheetId, dimension: 'ROWS', startIndex: rowNumber - 1, endIndex: rowNumber },
        },
      },
    ]);
  }

  private async ensureHeaders(): Promise<HeaderIndex> {
    if (!this.headers) await this.load();
    if (!this.headers?.has('id')) {
      throw new Error(`Разделът „${TRANSACTIONS_SHEET}“ трябва да има заглавен ред с колона „id“.`);
    }
    return this.headers;
  }

  private async findRowNumber(id: string): Promise<number> {
    const row = await this.findRow(id);
    if (row === null) throw new Error('Този запис вече не съществува в таблицата.');
    return row;
  }

  /** 1-based sheet row of the transaction with this id, read fresh from the sheet. */
  private async findRow(id: string): Promise<number | null> {
    const headers = await this.ensureHeaders();
    const column = columnLetter(headers.get('id')!);
    const values = await this.api.get(a1(TRANSACTIONS_SHEET, `${column}:${column}`));
    const index = values.findIndex((row) => String(row[0] ?? '') === id);
    return index === -1 ? null : index + 1;
  }

  private async transactionsGid(): Promise<number> {
    if (this.transactionsSheetGid !== null) return this.transactionsSheetGid;
    const { sheets } = await this.api.metadata();
    const sheet = sheets.find((s) => s.title === TRANSACTIONS_SHEET);
    if (!sheet) throw new Error(`Няма раздел „${TRANSACTIONS_SHEET}“ в таблицата.`);
    return (this.transactionsSheetGid = sheet.sheetId);
  }

  /** USER_ENTERED lets Sheets turn "2026-03-14" into a real date, but would also run formulas. */
  private toSafeRow(transaction: Transaction, headers: HeaderIndex): Row {
    return transactionToRow(transaction, headers).map((value) =>
      typeof value === 'string' && /^[=+\-@]/.test(value) ? `'${value}` : value,
    );
  }
}
