import { computed, inject, Injectable, signal } from '@angular/core';
import { toast } from '@spartan-ng/brain/sonner';
import { AuthService } from '../auth/auth.service';
import { LedgerRepository, NoAccessError, SessionExpiredError } from '../data/ledger.repository';
import { Category, LedgerData, Transaction, TransactionDraft } from '../models/ledger.models';
import { UnsavedEntries } from './unsaved-entries';

type Status = 'idle' | 'loading' | 'ready' | 'error';

/**
 * Single source of truth for the UI. Writes are optimistic: the UI updates right away
 * and rolls back (with a toast) if the repository call fails.
 */
@Injectable({ providedIn: 'root' })
export class LedgerStore {
  private readonly repository = inject(LedgerRepository);
  private readonly auth = inject(AuthService);
  private readonly unsaved = inject(UnsavedEntries);
  /** Writes run one at a time: two quick adds to the same cell would overwrite each other. */
  private queue: Promise<unknown> = Promise.resolve();

  private readonly _transactions = signal<Transaction[]>([]);
  private readonly _categories = signal<Category[]>([]);
  private readonly _status = signal<Status>('idle');
  private readonly _error = signal<string | null>(null);
  private readonly _writableMonth = signal<string | null>(null);
  private readonly _loadNeedsSession = signal(false);
  private readonly _noAccess = signal(false);

  /** Newest first. */
  readonly transactions = computed(() =>
    [...this._transactions()].sort(
      (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
    ),
  );
  readonly categories = this._categories.asReadonly();
  readonly status = this._status.asReadonly();
  /** The last load failed only because the Google token ran out: reload after renewing. */
  readonly loadNeedsSession = this._loadNeedsSession.asReadonly();
  /** The last load failed because this account can't open the spreadsheet. */
  readonly noAccess = this._noAccess.asReadonly();
  readonly error = this._error.asReadonly();
  /** YYYY-MM when new transactions are limited to one month (the grid layout). */
  readonly writableMonth = this._writableMonth.asReadonly();
  /** Whether person and note are saved. */
  readonly storesDetails = this.repository.storesDetails;

  /** Category groups in sheet order, plus any only used in transactions. */
  readonly groups = computed(() => {
    const names = new Set(this._categories().map((c) => c.group));
    this._transactions().forEach((t) => names.add(t.group));
    return [...names];
  });

  async load(): Promise<void> {
    this._status.set('loading');
    this._error.set(null);
    this._loadNeedsSession.set(false);
    this._noAccess.set(false);
    try {
      this.apply(await this.repository.load());
      this._status.set('ready');
    } catch (error) {
      this._status.set('error');
      this._error.set(this.handleError(error));
      this._loadNeedsSession.set(error instanceof SessionExpiredError);
      this._noAccess.set(error instanceof NoAccessError);
    }
  }

  async add(draft: TransactionDraft): Promise<void> {
    const transaction: Transaction = {
      ...draft,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      createdBy: this.auth.user()?.email ?? '',
    };
    await this.save(transaction);
  }

  /** Tries the entries that didn't reach the spreadsheet again. */
  async retryUnsaved(): Promise<void> {
    for (const entry of this.unsaved.entries()) await this.save(entry.transaction);
  }

  /** Adds an entry; it stays on the device until the write succeeds. */
  private async save(transaction: Transaction): Promise<void> {
    const { id } = transaction;
    const { attempt } = this.unsaved.start(transaction);
    await this.mutate(
      (list) => [...list, transaction],
      async () => {
        await this.repository.add(transaction, {
          previous: attempt,
          record: (token) => this.unsaved.recordAttempt(id, token),
        });
        this.unsaved.remove(id);
      },
      'Добавено',
      {
        undo: (list) => list.filter((t) => t.id !== id),
        onError: (message) => {
          this.unsaved.fail(id, message);
          return 'Не се записа. Пази се на устройството, опитай пак горе.';
        },
      },
    );
  }

  async update(transaction: Transaction): Promise<void> {
    await this.mutate(
      (list) => list.map((t) => (t.id === transaction.id ? transaction : t)),
      () => this.repository.update(transaction),
      'Запазено',
    );
  }

  async remove(id: string): Promise<void> {
    await this.mutate(
      (list) => list.filter((t) => t.id !== id),
      () => this.repository.remove(id),
      'Изтрито',
    );
  }

  private async mutate(
    change: (list: Transaction[]) => Transaction[],
    persist: () => Promise<void>,
    successMessage: string,
    failure?: {
      undo: (list: Transaction[]) => Transaction[];
      /** Gets the error message, returns the one to show. */
      onError: (message: string) => string;
    },
  ): Promise<void> {
    const previous = this._transactions();
    this._transactions.set(change(previous));
    const run = this.queue.then(async () => {
      try {
        await persist();
        toast.success(successMessage);
        if (this.repository.reloadsAfterWrite) await this.refresh();
      } catch (error) {
        const message = this.handleError(error);
        this._transactions.set(failure ? failure.undo(this._transactions()) : previous);
        toast.error(failure ? failure.onError(message) : message);
      }
    });
    this.queue = run;
    await run;
  }

  /** Reload without the loading state, e.g. to pick up ids that changed on write. */
  private async refresh(): Promise<void> {
    try {
      this.apply(await this.repository.load());
    } catch (error) {
      toast.error(this.handleError(error));
    }
  }

  private apply(data: LedgerData): void {
    this._transactions.set(data.transactions);
    this._categories.set(data.categories);
    this._writableMonth.set(data.writableMonth ?? null);
  }

  private handleError(error: unknown): string {
    return error instanceof Error ? error.message : 'Нещо се обърка';
  }
}
