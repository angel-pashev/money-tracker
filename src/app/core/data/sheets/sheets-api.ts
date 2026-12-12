import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, Observable } from 'rxjs';
import { AuthService } from '../../auth/auth.service';
import { APP_CONFIG } from '../../config/app-config';
import { SessionExpiredError } from '../ledger.repository';

/** A cell as the Sheets API returns it: numbers, text, formulas (FORMULA render) or booleans. */
export type Cell = string | number | boolean | null | undefined;
export type Row = Cell[];

export interface ValueRange {
  range: string;
  values?: Row[];
}

export type ValueRender = 'FORMULA' | 'UNFORMATTED_VALUE';

const API = 'https://sheets.googleapis.com/v4/spreadsheets';

/** Thin Sheets API v4 client: the signed-in user's token, friendly errors. */
@Injectable({ providedIn: 'root' })
export class SheetsApi {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly base = `${API}/${inject(APP_CONFIG).spreadsheetId}`;

  /** Tab titles and ids plus the spreadsheet locale (decides the decimal separator in formulas). */
  async metadata(): Promise<{
    locale: string;
    sheets: { sheetId: number; title: string; index: number }[];
  }> {
    const result = await this.call((headers) =>
      this.http.get<{
        properties: { locale: string };
        sheets: { properties: { sheetId: number; title: string; index: number } }[];
      }>(`${this.base}?fields=properties.locale,sheets.properties(sheetId,title,index)`, {
        headers,
      }),
    );
    return {
      locale: result.properties.locale,
      sheets: result.sheets.map((s) => s.properties),
    };
  }

  async batchGet(ranges: string[], render: ValueRender): Promise<Row[][]> {
    if (!ranges.length) return [];
    const query = ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join('&');
    const { valueRanges } = await this.call((headers) =>
      this.http.get<{ valueRanges: ValueRange[] }>(
        `${this.base}/values:batchGet?${query}` +
          `&valueRenderOption=${render}&dateTimeRenderOption=SERIAL_NUMBER`,
        { headers },
      ),
    );
    return valueRanges.map((v) => v.values ?? []);
  }

  async get(range: string): Promise<Row[]> {
    const { values = [] } = await this.call((headers) =>
      this.http.get<ValueRange>(`${this.base}/values/${encodeURIComponent(range)}`, { headers }),
    );
    return values;
  }

  /** Writes several ranges in one request, as if typed by a user (formulas are evaluated). */
  async batchUpdate(data: { range: string; values: Row[] }[]): Promise<void> {
    await this.call((headers) =>
      this.http.post(
        `${this.base}/values:batchUpdate`,
        { valueInputOption: 'USER_ENTERED', data },
        { headers },
      ),
    );
  }

  async append(range: string, values: Row[]): Promise<void> {
    await this.call((headers) =>
      this.http.post(
        `${this.base}/values/${encodeURIComponent(range)}:append` +
          '?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS',
        { values },
        { headers },
      ),
    );
  }

  async put(range: string, values: Row[]): Promise<void> {
    await this.call((headers) =>
      this.http.put(
        `${this.base}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`,
        { values },
        { headers },
      ),
    );
  }

  async spreadsheetBatchUpdate(requests: unknown[]): Promise<void> {
    await this.call((headers) =>
      this.http.post(`${this.base}:batchUpdate`, { requests }, { headers }),
    );
  }

  /**
   * Runs a request with a valid token. When Google says the token is no longer valid (401),
   * gets a new one quietly and tries once more.
   */
  private async call<T>(
    request: (headers: Record<string, string>) => Observable<T>,
    retry = true,
  ): Promise<T> {
    const token = await this.auth.ensureToken();
    try {
      return await firstValueFrom(request({ Authorization: `Bearer ${token}` }));
    } catch (error) {
      if (error instanceof HttpErrorResponse) {
        if (error.status === 401) {
          this.auth.markExpired();
          if (retry) return this.call(request, false);
          throw new SessionExpiredError();
        }
        if (error.status === 403) throw new Error('Този Google акаунт няма достъп до таблицата.');
        if (error.status === 404)
          throw new Error('Таблицата не е намерена. Провери spreadsheetId.');
        throw new Error(error.error?.error?.message ?? `Грешка от Google Sheets (${error.status})`);
      }
      throw error;
    }
  }
}

/** `'Общи'!A1:AH60`: sheet names with spaces, digits or Cyrillic need quotes. */
export function a1(sheet: string, range: string): string {
  return `'${sheet.replace(/'/g, "''")}'!${range}`;
}

/** 0-based column index → letters (0 → A, 33 → AH). */
export function columnLetter(index: number): string {
  let letters = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  }
  return letters;
}
