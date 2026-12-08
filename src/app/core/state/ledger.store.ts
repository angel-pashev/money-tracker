import { computed, inject, Injectable, signal } from '@angular/core';
import { toast } from '@spartan-ng/brain/sonner';
import { AuthService } from '../auth/auth.service';
import { LedgerRepository, SessionExpiredError } from '../data/ledger.repository';
import { Category, Transaction, TransactionDraft } from '../models/ledger.models';

type Status = 'idle' | 'loading' | 'ready' | 'error';

/**
 * Single source of truth for the UI. Writes are optimistic: the UI updates right away
 * and rolls back (with a toast) if the repository call fails.
 */
@Injectable({ providedIn: 'root' })
export class LedgerStore {
  private readonly repository = inject(LedgerRepository);
  private readonly auth = inject(AuthService);

  private readonly _transactions = signal<Transaction[]>([]);
  private readonly _categories = signal<Category[]>([]);
  private readonly _status = signal<Status>('idle');
  private readonly _error = signal<string | null>(null);

  /** Newest first. */
  readonly transactions = computed(() =>
    [...this._transactions()].sort(
      (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
    ),
  );
  readonly categories = this._categories.asReadonly();
  readonly status = this._status.asReadonly();
  readonly error = this._error.asReadonly();

  /** Categories from the Categories tab plus any only used in transactions. */
  readonly categoryNames = computed(() => {
    const names = new Set(this._categories().map((c) => c.name));
    this._transactions().forEach((t) => names.add(t.category));
    return [...names].sort((a, b) => a.localeCompare(b));
  });

  async load(): Promise<void> {
    this._status.set('loading');
    this._error.set(null);
    try {
      const data = await this.repository.load();
      this._transactions.set(data.transactions);
      this._categories.set(data.categories);
      this._status.set('ready');
    } catch (error) {
      this._status.set('error');
      this._error.set(this.handleError(error));
    }
  }

  async add(draft: TransactionDraft): Promise<void> {
    const transaction: Transaction = {
      ...draft,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      createdBy: this.auth.user()?.email ?? '',
    };
    await this.mutate(
      (list) => [...list, transaction],
      () => this.repository.add(transaction),
      'Transaction added',
    );
  }

  async update(transaction: Transaction): Promise<void> {
    await this.mutate(
      (list) => list.map((t) => (t.id === transaction.id ? transaction : t)),
      () => this.repository.update(transaction),
      'Transaction updated',
    );
  }

  async remove(id: string): Promise<void> {
    await this.mutate(
      (list) => list.filter((t) => t.id !== id),
      () => this.repository.remove(id),
      'Transaction deleted',
    );
  }

  private async mutate(
    change: (list: Transaction[]) => Transaction[],
    persist: () => Promise<void>,
    successMessage: string,
  ): Promise<void> {
    const previous = this._transactions();
    this._transactions.set(change(previous));
    try {
      await persist();
      toast.success(successMessage);
    } catch (error) {
      this._transactions.set(previous);
      toast.error(this.handleError(error));
    }
  }

  private handleError(error: unknown): string {
    if (error instanceof SessionExpiredError) this.auth.signOut();
    return error instanceof Error ? error.message : 'Something went wrong';
  }
}
