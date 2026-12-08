import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, Observable } from 'rxjs';
import { AuthService } from '../../auth/auth.service';
import { APP_CONFIG } from '../../config/app-config';
import { Category, LedgerData, Transaction } from '../../models/ledger.models';
import { LedgerRepository, SessionExpiredError } from '../ledger.repository';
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

interface ValueRange {
  range: string;
  values?: Row[];
}

const API = 'https://sheets.googleapis.com/v4/spreadsheets';

/**
 * Google Sheets as the database. Rows are always located by their `id` cell right
 * before writing, never by a cached row number, so sorting or editing the sheet by
 * hand in between is safe.
 */
@Injectable({ providedIn: 'root' })
export class SheetsLedgerRepository extends LedgerRepository {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly spreadsheetId = inject(APP_CONFIG).spreadsheetId;

  private headers: HeaderIndex | null = null;
  private transactionsSheetGid: number | null = null;

  async load(): Promise<LedgerData> {
    const ranges = [TRANSACTIONS_SHEET, CATEGORIES_SHEET]
      .map((sheet) => `ranges=${encodeURIComponent(sheet)}`)
      .join('&');
    const { valueRanges } = await this.call(
      this.http.get<{ valueRanges: ValueRange[] }>(
        `${API}/${this.spreadsheetId}/values:batchGet?${ranges}` +
          '&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER',
        { headers: this.authHeaders() },
      ),
    );

    const [txHeader = [], ...txRows] = valueRanges[0]?.values ?? [];
    const [catHeader = [], ...catRows] = valueRanges[1]?.values ?? [];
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

  async add(transaction: Transaction): Promise<void> {
    const headers = await this.ensureHeaders();
    await this.call(
      this.http.post(
        `${API}/${this.spreadsheetId}/values/${encodeURIComponent(TRANSACTIONS_SHEET)}:append` +
          '?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS',
        { values: [this.toSafeRow(transaction, headers)] },
        { headers: this.authHeaders() },
      ),
    );
  }

  async update(transaction: Transaction): Promise<void> {
    const headers = await this.ensureHeaders();
    const rowNumber = await this.findRowNumber(transaction.id);
    const range = `${TRANSACTIONS_SHEET}!A${rowNumber}`;
    await this.call(
      this.http.put(
        `${API}/${this.spreadsheetId}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`,
        { values: [this.toSafeRow(transaction, headers)] },
        { headers: this.authHeaders() },
      ),
    );
  }

  async remove(id: string): Promise<void> {
    const rowNumber = await this.findRowNumber(id);
    const sheetId = await this.transactionsGid();
    await this.call(
      this.http.post(
        `${API}/${this.spreadsheetId}:batchUpdate`,
        {
          requests: [
            {
              deleteDimension: {
                range: {
                  sheetId,
                  dimension: 'ROWS',
                  startIndex: rowNumber - 1,
                  endIndex: rowNumber,
                },
              },
            },
          ],
        },
        { headers: this.authHeaders() },
      ),
    );
  }

  private async ensureHeaders(): Promise<HeaderIndex> {
    if (!this.headers) await this.load();
    if (!this.headers?.has('id')) {
      throw new Error(`The "${TRANSACTIONS_SHEET}" tab needs a header row with an "id" column.`);
    }
    return this.headers;
  }

  /** 1-based sheet row of the transaction with this id, read fresh from the sheet. */
  private async findRowNumber(id: string): Promise<number> {
    const headers = await this.ensureHeaders();
    const column = String.fromCharCode(65 + headers.get('id')!);
    const range = `${TRANSACTIONS_SHEET}!${column}:${column}`;
    const { values = [] } = await this.call(
      this.http.get<ValueRange>(
        `${API}/${this.spreadsheetId}/values/${encodeURIComponent(range)}`,
        {
          headers: this.authHeaders(),
        },
      ),
    );
    const index = values.findIndex((row) => String(row[0] ?? '') === id);
    if (index === -1) throw new Error('This transaction no longer exists in the spreadsheet.');
    return index + 1;
  }

  private async transactionsGid(): Promise<number> {
    if (this.transactionsSheetGid !== null) return this.transactionsSheetGid;
    const { sheets } = await this.call(
      this.http.get<{ sheets: { properties: { sheetId: number; title: string } }[] }>(
        `${API}/${this.spreadsheetId}?fields=sheets.properties(sheetId,title)`,
        { headers: this.authHeaders() },
      ),
    );
    const sheet = sheets.find((s) => s.properties.title === TRANSACTIONS_SHEET);
    if (!sheet) throw new Error(`No "${TRANSACTIONS_SHEET}" tab in the spreadsheet.`);
    return (this.transactionsSheetGid = sheet.properties.sheetId);
  }

  /** USER_ENTERED lets Sheets turn "2026-03-14" into a real date, but would also run formulas. */
  private toSafeRow(transaction: Transaction, headers: HeaderIndex): Row {
    return transactionToRow(transaction, headers).map((value) =>
      typeof value === 'string' && /^[=+\-@]/.test(value) ? `'${value}` : value,
    );
  }

  private authHeaders(): Record<string, string> {
    const token = this.auth.accessToken();
    if (!token) throw new SessionExpiredError();
    return { Authorization: `Bearer ${token}` };
  }

  private async call<T>(request: Observable<T>): Promise<T> {
    try {
      return await firstValueFrom(request);
    } catch (error) {
      if (error instanceof HttpErrorResponse) {
        if (error.status === 401) throw new SessionExpiredError();
        if (error.status === 403)
          throw new Error('Your Google account has no access to the spreadsheet.');
        if (error.status === 404) throw new Error('Spreadsheet not found. Check spreadsheetId.');
        throw new Error(error.error?.error?.message ?? `Google Sheets error (${error.status})`);
      }
      throw error;
    }
  }
}
