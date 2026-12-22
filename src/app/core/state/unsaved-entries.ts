import { computed, inject, Injectable, signal } from '@angular/core';
import { SheetConnection } from '../data/sheets/sheet-connection';
import { Transaction } from '../models/ledger.models';

const STORAGE_KEY = 'mt.unsaved';

export interface UnsavedEntry {
  transaction: Transaction;
  /** The spreadsheet it was meant for. */
  sheetId: string;
  /** What the last try was about to write, to recognise it if it did arrive after all. */
  attempt?: string;
  error?: string;
}

/**
 * New entries that aren't in the spreadsheet yet, kept on this device. An entry goes in
 * before the write starts and comes out when it succeeds, so a lost connection or a closed
 * app never loses it.
 */
@Injectable({ providedIn: 'root' })
export class UnsavedEntries {
  private readonly sheetId = inject(SheetConnection).id;
  private readonly all = signal<UnsavedEntry[]>(read());
  private readonly saving = signal<ReadonlySet<string>>(new Set());

  /** The ones waiting for "try again", without those being written right now. */
  readonly entries = computed(() =>
    this.all().filter((e) => e.sheetId === this.sheetId && !this.saving().has(e.transaction.id)),
  );

  /** Keeps the entry and hides it from `entries` while it's being written. */
  start(transaction: Transaction): UnsavedEntry {
    this.saving.update((ids) => new Set(ids).add(transaction.id));
    const existing = this.all().find((e) => e.transaction.id === transaction.id);
    const entry = existing ?? { transaction, sheetId: this.sheetId };
    if (!existing) this.save([...this.all(), entry]);
    return entry;
  }

  recordAttempt(id: string, attempt: string): void {
    this.patch(id, { attempt });
  }

  fail(id: string, error: string): void {
    this.patch(id, { error });
    this.stopSaving(id);
  }

  remove(id: string): void {
    this.save(this.all().filter((e) => e.transaction.id !== id));
    this.stopSaving(id);
  }

  private patch(id: string, change: Partial<UnsavedEntry>): void {
    this.save(this.all().map((e) => (e.transaction.id === id ? { ...e, ...change } : e)));
  }

  private stopSaving(id: string): void {
    this.saving.update((ids) => new Set([...ids].filter((i) => i !== id)));
  }

  private save(entries: UnsavedEntry[]): void {
    this.all.set(entries);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  }
}

function read(): UnsavedEntry[] {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]') as UnsavedEntry[];
  } catch {
    return [];
  }
}
