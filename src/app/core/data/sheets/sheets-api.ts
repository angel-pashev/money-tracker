import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, Observable } from 'rxjs';
import { AuthService } from '../../auth/auth.service';
import { MissingPermissionError, NoAccessError, SessionExpiredError } from '../ledger.repository';
import { SheetConnection } from './sheet-connection';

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
  private readonly connection = inject(SheetConnection);
  private readonly base = `${API}/${this.connection.id}`;

  /** Creates a spreadsheet in the signed-in user's Drive and returns its id. */
  async create(body: unknown): Promise<string> {
    try {
      const { spreadsheetId } = await this.call((headers) =>
        this.http.post<{ spreadsheetId: string }>(`${API}?fields=spreadsheetId`, body, { headers }),
      );
      return spreadsheetId;
    } catch (error) {
      // There's no spreadsheet yet, so "no access to the spreadsheet" would mislead.
      if (!(error instanceof NoAccessError)) throw error;
      throw new Error(`Google отказа да създаде таблица в този акаунт. ${error.reason}`.trim());
    }
  }

  /** Name, tabs and locale (decides the decimal separator in formulas) of a spreadsheet. */
  async metadata(sheetId = this.connection.id): Promise<{
    title: string;
    locale: string;
    sheets: { sheetId: number; title: string; index: number }[];
  }> {
    const result = await this.call((headers) =>
      this.http.get<{
        properties: { title: string; locale: string };
        sheets: { properties: { sheetId: number; title: string; index: number } }[];
      }>(
        `${API}/${sheetId}?fields=properties(title,locale),sheets.properties(sheetId,title,index)`,
        { headers },
      ),
    );
    if (sheetId === this.connection.id) this.connection.title.set(result.properties.title);
    return {
      title: result.properties.title,
      locale: result.properties.locale,
      sheets: result.sheets.map((s) => s.properties),
    };
  }

  async batchGet(
    ranges: string[],
    render: ValueRender,
    sheetId = this.connection.id,
  ): Promise<Row[][]> {
    if (!ranges.length) return [];
    const query = ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join('&');
    const { valueRanges } = await this.call((headers) =>
      this.http.get<{ valueRanges: ValueRange[] }>(
        `${API}/${sheetId}/values:batchGet?${query}` +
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
        if (missingScope(error)) {
          throw new MissingPermissionError();
        }
        if (error.status === 403) {
          throw new NoAccessError(
            'Този Google акаунт няма достъп до таблицата или само я гледа.',
            googleMessage(error),
          );
        }
        if (error.status === 404) throw new NoAccessError('Таблицата не е намерена.');
        if (error.status === 0) throw new Error('Няма връзка с Google. Провери интернета.');
        throw new Error(googleMessage(error) || `Грешка от Google Sheets (${error.status})`);
      }
      throw error;
    }
  }
}

/** Signed in, but the "see and edit spreadsheets" box on Google's screen wasn't ticked. */
function missingScope(error: HttpErrorResponse): boolean {
  const details: { reason?: string }[] = error.error?.error?.details ?? [];
  return (
    details.some((d) => d.reason === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT') ||
    /insufficient.*scope/i.test(googleMessage(error))
  );
}

/** Google's own words, or empty. */
function googleMessage(error: HttpErrorResponse): string {
  return error.error?.error?.message ?? '';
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
