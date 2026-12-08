import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { APP_CONFIG, isDemoMode } from '../config/app-config';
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
const SCOPES = 'openid email profile https://www.googleapis.com/auth/spreadsheets';
const DEMO_USER: AppUser = { email: 'demo@example.com', name: 'Demo', picture: null };

/**
 * Google sign-in with the OAuth token model: each user gets their own short-lived (1h)
 * access token, and the Sheets API checks that user's permissions on the spreadsheet.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly config = inject(APP_CONFIG);
  private readonly session = signal<StoredSession | null>(this.restore());

  readonly demoMode = isDemoMode(this.config);
  readonly user = computed(() => this.session()?.user ?? null);
  readonly isSignedIn = computed(() => this.user() !== null);

  async signIn(): Promise<void> {
    if (this.demoMode) {
      this.save({ token: 'demo', expiresAt: Number.MAX_SAFE_INTEGER, user: DEMO_USER });
      return;
    }

    const token = await this.requestToken();
    const user = await this.fetchUser(token.access_token);

    if (!this.isAllowed(user.email)) {
      throw new Error(`${user.email} is not allowed to use this app.`);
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

  /** Current access token, or null when it's missing or expired (user must sign in again). */
  accessToken(): string | null {
    const session = this.session();
    if (!session || session.expiresAt < Date.now()) return null;
    return session.token;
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
        callback: (response) =>
          response.error
            ? reject(new Error(response.error_description ?? response.error))
            : resolve(response),
        error_callback: (error) => reject(new Error(error.message ?? error.type)),
      });
      // Empty prompt: no consent screen again once the user has granted access.
      client.requestAccessToken({ prompt: '', hint: this.user()?.email });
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
      return session && session.expiresAt > Date.now() ? session : null;
    } catch {
      return null;
    }
  }
}
