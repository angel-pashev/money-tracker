import { HttpClient } from '@angular/common/http';
import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { APP_CONFIG, isDemoMode } from '../config/app-config';
import { MissingPermissionError, SessionExpiredError } from '../data/ledger.repository';
import { GoogleTokenResponse, loadGoogleIdentity } from './google-identity';

export interface AppUser {
  email: string;
  name: string;
  picture: string | null;
}

interface StoredSession {
  token: string;
  expiresAt: number;
  user: AppUser;
}

const STORAGE_KEY = 'mt.session';
const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
const SCOPES = `openid email profile ${SHEETS_SCOPE}`;
const DEMO_USER: AppUser = { email: 'demo@example.com', name: 'Demo', picture: null };

/**
 * Google sign-in with the OAuth token model: each user gets their own short-lived (1h)
 * access token, and the Sheets API checks that user's permissions on the spreadsheet.
 *
 * When the token runs out the user stays signed in: the next tap asks Google for a new one
 * (`prompt: ''`), which only flashes a popup since access was already granted. Browsers only
 * allow that popup right after a tap, so without one the shell shows a "Продължи" button.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly config = inject(APP_CONFIG);
  private readonly session = signal<StoredSession | null>(this.restore());

  /** Updated when the token runs out, so `sessionExpired` changes on time. */
  private readonly now = signal(Date.now());
  private renewing: Promise<string> | null = null;
  /** One tap fires both `pointerdown` and `click`: don't open a second popup for it. */
  private lastFailedRenewal = 0;
  /** The spreadsheet box wasn't ticked last time: show Google's permission screen again. */
  private askForConsent = false;

  readonly demoMode = isDemoMode(this.config);
  readonly user = computed(() => this.session()?.user ?? null);
  readonly isSignedIn = computed(() => this.user() !== null);
  /** Signed in, but the Google token ran out: a tap gets a new one. */
  readonly sessionExpired = computed(() => {
    const session = this.session();
    return !!session && session.expiresAt <= this.now();
  });

  constructor() {
    effect((onCleanup) => {
      const session = this.session();
      if (!session || this.demoMode) return;
      // Load Google's script early: the renew popup must open right after the tap.
      void loadGoogleIdentity().catch(() => undefined);
      const timer = setTimeout(
        () => this.now.set(Date.now()),
        Math.min(Math.max(session.expiresAt - Date.now(), 0) + 100, 2 ** 31 - 1),
      );
      onCleanup(() => clearTimeout(timer));
    });

    // "On the next tap": any tap while the token is out renews it.
    document.addEventListener(
      'pointerdown',
      () => {
        if (this.sessionExpired()) void this.renew().catch(() => undefined);
      },
      { capture: true },
    );
  }

  async signIn(): Promise<void> {
    if (this.demoMode) {
      this.save({ token: 'demo', expiresAt: Number.MAX_SAFE_INTEGER, user: DEMO_USER });
      return;
    }

    const token = await this.requestToken();
    const user = await this.fetchUser(token.access_token);

    if (!this.isAllowed(user.email)) {
      throw new Error(`${user.email} няма достъп до приложението.`);
    }

    // Refresh a minute early so a request never goes out with an about-to-expire token.
    this.save({
      token: token.access_token,
      expiresAt: Date.now() + (token.expires_in - 60) * 1000,
      user,
    });
  }

  signOut(): void {
    localStorage.removeItem(STORAGE_KEY);
    this.session.set(null);
  }

  /** Current access token, or null when it's missing or expired. Never opens a popup. */
  accessToken(): string | null {
    const session = this.session();
    if (!session || session.expiresAt < Date.now()) return null;
    return session.token;
  }

  /** A valid token, renewed quietly when it ran out. Throws `SessionExpiredError` if it can't. */
  async ensureToken(): Promise<string> {
    return this.accessToken() ?? this.renew();
  }

  /** Asks Google for a new token without the sign-in screen. Needs a recent tap. */
  renew(): Promise<string> {
    if (!this.renewing && Date.now() - this.lastFailedRenewal < 1000) {
      return Promise.reject(new SessionExpiredError());
    }
    this.renewing ??= this.requestRenewal()
      .catch((error: unknown) => {
        this.lastFailedRenewal = Date.now();
        throw error;
      })
      .finally(() => (this.renewing = null));
    return this.renewing;
  }

  /** Google rejected the token (401): treat it as run out. */
  markExpired(): void {
    const session = this.session();
    if (session && session.expiresAt > Date.now()) this.save({ ...session, expiresAt: 0 });
    this.now.set(Date.now());
  }

  private async requestRenewal(): Promise<string> {
    const session = this.session();
    // Without a recent tap the browser would block the popup (and show a warning).
    const activation = (navigator as { userActivation?: { isActive: boolean } }).userActivation;
    if (!session || this.demoMode || activation?.isActive === false) {
      throw new SessionExpiredError();
    }
    try {
      const token = await this.requestToken();
      this.save({
        ...session,
        token: token.access_token,
        expiresAt: Date.now() + (token.expires_in - 60) * 1000,
      });
      this.now.set(Date.now());
      return token.access_token;
    } catch (error) {
      throw error instanceof MissingPermissionError ? error : new SessionExpiredError();
    }
  }

  private isAllowed(email: string): boolean {
    const allowed = this.config.allowedEmails.map((e) => e.toLowerCase());
    return allowed.length === 0 || allowed.includes(email.toLowerCase());
  }

  private async requestToken(): Promise<GoogleTokenResponse> {
    const oauth2 = await loadGoogleIdentity();
    return new Promise((resolve, reject) => {
      const client = oauth2.initTokenClient({
        client_id: this.config.googleClientId,
        scope: SCOPES,
        callback: (response) => {
          if (response.error) {
            reject(new Error(response.error_description ?? response.error));
            return;
          }
          this.askForConsent = !oauth2.hasGrantedAllScopes(response, SHEETS_SCOPE);
          if (this.askForConsent) reject(new MissingPermissionError());
          else resolve(response);
        },
        error_callback: (error) => reject(new Error(error.message ?? error.type)),
      });
      // Empty prompt: no consent screen again once the user has granted access.
      client.requestAccessToken({
        prompt: this.askForConsent ? 'consent' : '',
        hint: this.user()?.email,
      });
    });
  }

  private async fetchUser(token: string): Promise<AppUser> {
    const info = await firstValueFrom(
      this.http.get<{ email: string; name?: string; given_name?: string; picture?: string }>(
        'https://www.googleapis.com/oauth2/v3/userinfo',
        { headers: { Authorization: `Bearer ${token}` } },
      ),
    );
    return {
      email: info.email,
      name: info.given_name ?? info.name ?? info.email,
      picture: info.picture ?? null,
    };
  }

  private save(session: StoredSession): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    this.session.set(session);
  }

  private restore(): StoredSession | null {
    try {
      const session = JSON.parse(
        localStorage.getItem(STORAGE_KEY) ?? 'null',
      ) as StoredSession | null;
      // Kept after the token runs out: the user stays signed in and the next tap renews it.
      return session?.user ? session : null;
    } catch {
      return null;
    }
  }
}
