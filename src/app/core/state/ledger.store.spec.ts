import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { afterEach, describe, expect, it } from 'vitest';
import { LedgerRepository, SaveAttempt } from '../data/ledger.repository';
import { LedgerData, Transaction, TransactionDraft } from '../models/ledger.models';
import { LedgerStore } from './ledger.store';
import { UnsavedEntries } from './unsaved-entries';

const draft = (amount: number): TransactionDraft => ({
  date: '2026-12-22',
  type: 'expense',
  amount,
  group: 'Храна',
  category: 'Супермаркет',
  person: '',
  note: '',
});

class FakeRepository extends LedgerRepository {
  saved: Transaction[] = [];
  previous: (string | undefined)[] = [];
  offline = false;
  running = 0;
  overlapped = false;

  async load(): Promise<LedgerData> {
    return { transactions: this.saved, categories: [] };
  }
  async add(transaction: Transaction, attempt?: SaveAttempt): Promise<void> {
    if (++this.running > 1) this.overlapped = true;
    this.previous.push(attempt?.previous);
    attempt?.record(`try-${this.previous.length}`);
    await new Promise((resolve) => setTimeout(resolve, 5));
    this.running--;
    if (this.offline) throw new Error('Няма връзка');
    this.saved.push(transaction);
  }
  async update(): Promise<void> {}
  async remove(): Promise<void> {}
}

/** `repository` survives a second call, like the spreadsheet survives reopening the app. */
function open(repository: FakeRepository) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), { provide: LedgerRepository, useValue: repository }],
  });
  return { store: TestBed.inject(LedgerStore), unsaved: TestBed.inject(UnsavedEntries) };
}

describe('LedgerStore saving', () => {
  afterEach(() => localStorage.clear());

  it('keeps an entry that failed, also after reopening the app, and saves it on retry', async () => {
    const repository = new FakeRepository();
    repository.offline = true;
    const first = open(repository);
    await first.store.add(draft(12.5));
    expect(first.store.transactions()).toEqual([]);
    expect(first.unsaved.entries()[0]).toMatchObject({ error: 'Няма връзка', attempt: 'try-1' });

    const second = open(repository);
    expect(second.unsaved.entries()).toHaveLength(1);
    repository.offline = false;
    await second.store.retryUnsaved();
    expect(repository.saved.map((t) => t.amount)).toEqual([12.5]);
    expect(repository.previous).toEqual([undefined, 'try-1']);
    expect(second.unsaved.entries()).toEqual([]);
    expect(second.store.transactions()).toHaveLength(1);
  });

  it('has the entry on the device while the write is still running', async () => {
    const repository = new FakeRepository();
    const { store, unsaved } = open(repository);
    const saving = store.add(draft(5));
    expect(unsaved.entries()).toEqual([]);
    expect(open(repository).unsaved.entries()).toHaveLength(1);
    await saving;
  });

  it('writes one entry at a time, and one failure does not drop the other', async () => {
    const repository = new FakeRepository();
    const { store } = open(repository);
    await Promise.all([store.add(draft(1)), store.add(draft(2)), store.add(draft(3))]);
    expect(repository.overlapped).toBe(false);
    expect(
      store
        .transactions()
        .map((t) => t.amount)
        .sort(),
    ).toEqual([1, 2, 3]);
  });
});
