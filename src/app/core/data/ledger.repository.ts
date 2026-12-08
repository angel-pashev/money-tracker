import { LedgerData, Transaction } from '../models/ledger.models';

/**
 * The only seam between the app and its storage. Today: Google Sheets (or demo data).
 * Moving to Supabase / a .NET API later means adding one class and switching the
 * provider in app.config.ts; nothing else should know where data lives.
 */
export abstract class LedgerRepository {
  abstract load(): Promise<LedgerData>;
  abstract add(transaction: Transaction): Promise<void>;
  abstract update(transaction: Transaction): Promise<void>;
  abstract remove(id: string): Promise<void>;
}

export class SessionExpiredError extends Error {
  constructor() {
    super('Your Google session expired. Please sign in again.');
  }
}
