import { LedgerData, Transaction } from '../models/ledger.models';

/**
 * The only seam between the app and its storage. Today: Google Sheets (or demo data).
 * Moving to Supabase / a .NET API later means adding one class and switching the
 * provider in app.config.ts; nothing else should know where data lives.
 */
export abstract class LedgerRepository {
  /** Whether `person` and `note` are kept. The grid layout has no place for them. */
  readonly storesDetails: boolean = true;
  /** Ids derive from cell positions and shift on write, so the store reloads after each one. */
  readonly reloadsAfterWrite: boolean = false;

  abstract load(): Promise<LedgerData>;
  abstract add(transaction: Transaction): Promise<void>;
  abstract update(transaction: Transaction): Promise<void>;
  abstract remove(id: string): Promise<void>;
}

export class SessionExpiredError extends Error {
  constructor() {
    super('Google сесията изтече. Натисни „Продължи“ горе.');
  }
}

/** The signed-in account can't open this storage, or it doesn't exist. */
export class NoAccessError extends Error {}
