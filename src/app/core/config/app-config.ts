import { InjectionToken } from '@angular/core';
import { environment } from '../../../environments/environment';

export interface AppConfig {
  googleClientId: string;
  spreadsheetId: string;
  allowedEmails: string[];
  currency: string;
  locale: string;
  people: string[];
  /**
   * `grid`: the original `Общи` day grid + year tabs (the app types into the grid).
   * `list`: one row per transaction in a `Транзакции` tab.
   */
  sheetLayout: 'grid' | 'list';
  /**
   * Public half of the push key pair (the private half is `VAPID_PRIVATE_KEY` in Vercel).
   * Empty = no push notifications.
   */
  pushPublicKey: string;
}

export const APP_CONFIG = new InjectionToken<AppConfig>('APP_CONFIG', {
  providedIn: 'root',
  factory: () => environment,
});

/** Demo mode: no Google setup yet, the app runs on local sample data. */
export function isDemoMode(config: AppConfig): boolean {
  return !config.googleClientId || !config.spreadsheetId;
}
