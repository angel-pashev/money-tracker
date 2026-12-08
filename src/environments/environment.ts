import type { AppConfig } from '../app/core/config/app-config';

/**
 * Nothing in here is secret: an OAuth Client ID and a spreadsheet ID are safe to ship in a
 * frontend bundle. Access to the data is enforced by Google (the signed-in user must have
 * edit access to the spreadsheet).
 *
 * Leave `googleClientId` empty to run in demo mode with local sample data.
 */
export const environment: AppConfig = {
  googleClientId: '667505026990-32vra5dgsv19ssq5ef7p3nhnsa8kbjlv.apps.googleusercontent.com',
  spreadsheetId: '1kfb1tuOQxlLp9KonmqKa9oNywjiGUp-Ts8Hte4i7WKk',
  /** Emails allowed into the app. Empty = anyone who can sign in (Google still guards the sheet). */
  allowedEmails: [],
  currency: 'EUR',
  locale: 'bg-BG',
  /** Values for the "person" column (who paid / who it's for). */
  people: ['Общи', 'Ангел', 'Деси'],
  sheetLayout: 'grid',
  /** Push notifications: must match `VAPID_PUBLIC_KEY` in Vercel. */
  pushPublicKey:
    'BFtQBFuV1QSVi3xyaPbTlKuNDfLrrhaHtAYKd47fZXvHYwZXWc3NCWaBKdGQz3Nv9YyEk7yGKLKMAQktO8Wkuu8',
};
