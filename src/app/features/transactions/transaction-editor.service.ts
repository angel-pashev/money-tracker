import { Injectable, signal } from '@angular/core';
import { Transaction, TransactionDraft, TransactionType } from '../../core/models/ledger.models';

/** Values to start a new transaction with, e.g. a repeating payment from a notification. */
export type DraftPrefill = Partial<
  Pick<TransactionDraft, 'amount' | 'group' | 'category' | 'note'>
>;

export type EditorTarget =
  | { mode: 'create'; type: TransactionType; prefill?: DraftPrefill }
  | { mode: 'edit'; transaction: Transaction };

/**
 * Opens the one add/edit sheet that lives in the shell, from anywhere
 * (the + button, the dashboard, the transactions list).
 */
@Injectable({ providedIn: 'root' })
export class TransactionEditor {
  readonly target = signal<EditorTarget | null>(null);

  create(type: TransactionType = 'expense', prefill?: DraftPrefill): void {
    this.target.set({ mode: 'create', type, prefill });
  }

  edit(transaction: Transaction): void {
    this.target.set({ mode: 'edit', transaction });
  }

  close(): void {
    this.target.set(null);
  }
}
