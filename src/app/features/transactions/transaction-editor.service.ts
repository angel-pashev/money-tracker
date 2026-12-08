import { Injectable, signal } from '@angular/core';
import { Transaction, TransactionType } from '../../core/models/ledger.models';

export type EditorTarget =
  { mode: 'create'; type: TransactionType } | { mode: 'edit'; transaction: Transaction };

/**
 * Opens the one add/edit sheet that lives in the shell, from anywhere
 * (the + button, the dashboard, the transactions list).
 */
@Injectable({ providedIn: 'root' })
export class TransactionEditor {
  readonly target = signal<EditorTarget | null>(null);

  create(type: TransactionType = 'expense'): void {
    this.target.set({ mode: 'create', type });
  }

  edit(transaction: Transaction): void {
    this.target.set({ mode: 'edit', transaction });
  }

  close(): void {
    this.target.set(null);
  }
}
