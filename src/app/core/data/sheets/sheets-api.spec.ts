import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { AuthService } from '../../auth/auth.service';
import { MissingPermissionError, NoAccessError } from '../ledger.repository';
import { SheetsApi } from './sheets-api';

function setup() {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: AuthService, useValue: { ensureToken: async () => 'token' } },
    ],
  });
  return { api: TestBed.inject(SheetsApi), http: TestBed.inject(HttpTestingController) };
}

async function refuse(http: HttpTestingController, error: object): Promise<void> {
  await Promise.resolve();
  http
    .expectOne(() => true)
    .flush({ error: { code: 403, ...error } }, { status: 403, statusText: 'Forbidden' });
}

describe('SheetsApi refusals', () => {
  it('names a missing spreadsheet permission, with or without details', async () => {
    const { api, http } = setup();
    for (const error of [
      { message: 'x', details: [{ reason: 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' }] },
      { message: 'Request had insufficient authentication scopes.' },
    ]) {
      const result = expect(api.create({})).rejects.toBeInstanceOf(MissingPermissionError);
      await refuse(http, error);
      await result;
    }
  });

  it("shows Google's reason when creating is refused, and keeps no-access for reading", async () => {
    const { api, http } = setup();
    const created = expect(api.create({})).rejects.toThrow('създаде таблица в този акаунт. Nope');
    await refuse(http, { message: 'Nope' });
    await created;
    const read = expect(api.metadata()).rejects.toBeInstanceOf(NoAccessError);
    await refuse(http, { message: 'The caller does not have permission' });
    await read;
  });
});
