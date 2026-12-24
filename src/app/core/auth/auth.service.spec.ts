import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { MissingPermissionError, SessionExpiredError } from '../data/ledger.repository';
import { AuthService } from './auth.service';
import type { GoogleTokenResponse } from './google-identity';

/** Stand-in for Google's library: each popup either fails or returns a token. */
const popup = {
  sheetsGranted: true,
  prompt: '' as string | undefined,
  opened: 0,
  result: null as 'fail' | 'ok' | null,
};

function fakeGoogle(): void {
  (window as { google?: unknown }).google = {
    accounts: {
      oauth2: {
        initTokenClient: (options: {
          callback: (r: GoogleTokenResponse) => void;
          error_callback?: (e: { type: string }) => void;
        }) => ({
          requestAccessToken: (options2?: { prompt?: string }) => {
            popup.opened++;
            popup.prompt = options2?.prompt;
            if (popup.result === 'ok') {
              options.callback({ access_token: 'new-token', expires_in: 3600 });
            } else {
              options.error_callback?.({ type: 'popup_failed_to_open' });
            }
          },
        }),
        hasGrantedAllScopes: () => popup.sheetsGranted,
      },
    },
  };
}

const config: AppConfig = {
  googleClientId: 'client',
  spreadsheetId: 'sheet',
  allowedEmails: [],
  currency: 'EUR',
  locale: 'bg-BG',
  people: [],
  sheetLayout: 'grid',
  pushPublicKey: '',
};

function setup(expiresAt: number): AuthService {
  localStorage.setItem(
    'mt.session',
    JSON.stringify({
      token: 'old-token',
      expiresAt,
      user: { email: 'a@example.com', name: 'A', picture: null },
    }),
  );
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), { provide: APP_CONFIG, useValue: config }],
  });
  return TestBed.inject(AuthService);
}

describe('AuthService quiet renew', () => {
  beforeEach(() => {
    popup.opened = 0;
    popup.sheetsGranted = true;
    popup.result = null;
    fakeGoogle();
  });
  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    delete (window as { google?: unknown }).google;
  });

  it('stays signed in after the token runs out', () => {
    const auth = setup(Date.now() - 1000);
    expect(auth.isSignedIn()).toBe(true);
    expect(auth.sessionExpired()).toBe(true);
    expect(auth.accessToken()).toBeNull();
  });

  it('uses the current token without a popup while it is valid', async () => {
    const auth = setup(Date.now() + 60_000);
    expect(await auth.ensureToken()).toBe('old-token');
    expect(popup.opened).toBe(0);
  });

  it('gets a new token and keeps the user', async () => {
    const auth = setup(Date.now() - 1000);
    popup.result = 'ok';
    expect(await auth.ensureToken()).toBe('new-token');
    expect(auth.sessionExpired()).toBe(false);
    expect(auth.user()?.email).toBe('a@example.com');
    expect(JSON.parse(localStorage.getItem('mt.session')!).token).toBe('new-token');
  });

  it('opens one popup per tap, even when the tap fires pointerdown and click', async () => {
    const auth = setup(Date.now() - 1000);
    popup.result = 'fail';
    await expect(auth.renew()).rejects.toBeInstanceOf(SessionExpiredError);
    await expect(auth.renew()).rejects.toBeInstanceOf(SessionExpiredError);
    expect(popup.opened).toBe(1);
    expect(auth.isSignedIn()).toBe(true);
  });

  it('shares one popup between requests made at the same time', async () => {
    const auth = setup(Date.now() - 1000);
    popup.result = 'ok';
    const tokens = await Promise.all([auth.ensureToken(), auth.ensureToken()]);
    expect(tokens).toEqual(['new-token', 'new-token']);
    expect(popup.opened).toBe(1);
  });

  it('refuses a sign-in without the spreadsheet permission, and asks for it next time', async () => {
    const auth = setup(Date.now() - 1000);
    auth.signOut();
    popup.result = 'ok';
    popup.sheetsGranted = false;
    await expect(auth.signIn()).rejects.toBeInstanceOf(MissingPermissionError);
    expect(auth.isSignedIn()).toBe(false);
    expect(popup.prompt).toBe('');
    await expect(auth.signIn()).rejects.toBeInstanceOf(MissingPermissionError);
    expect(popup.prompt).toBe('consent');
  });

  it('treats a token Google rejected as run out', () => {
    const auth = setup(Date.now() + 60_000);
    auth.markExpired();
    expect(auth.sessionExpired()).toBe(true);
    expect(auth.accessToken()).toBeNull();
  });
});
