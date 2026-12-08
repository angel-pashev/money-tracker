import type { AppConfig } from '../app/core/config/app-config';

/**
 * Nothing in here is secret: an OAuth Client ID and a spreadsheet ID are safe to ship in a
 * frontend bundle. Access to the data is enforced by Google (the signed-in user must have
 * edit access to the spreadsheet).
 *
 * Leave `googleClientId` empty to run in demo mode with local sample data.
 */
export const environment: AppConfig = {
  googleClientId: '',
  spreadsheetId: '',
  /** Emails allowed into the app. Empty = anyone who can sign in (Google still guards the sheet). */
  allowedEmails: [],
  currency: 'EUR',
  locale: 'en-GB',
  /** Values for the "person" column. TODO: replace with real names once we see the sheet. */
  people: ['Shared', 'Angel', 'Partner'],
};
