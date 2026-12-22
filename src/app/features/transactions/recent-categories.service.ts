import { inject, Injectable, signal } from '@angular/core';
import { TransactionType } from '../../core/models/ledger.models';
import { LedgerStore } from '../../core/state/ledger.store';
import { categoryKey } from '../../shared/utils/category-options';

const STORAGE_KEY = 'mt.recent-categories';
const SHOWN = 5;

/** The categories used last, for one-tap picking in the add form. */
@Injectable({ providedIn: 'root' })
export class RecentCategories {
  private readonly store = inject(LedgerStore);
  /** Picked on this device, newest first. */
  private readonly used = signal<string[]>(read());

  /** Keys for `type`: this device's first, then the sheet's newest entries. */
  list(type: TransactionType): string[] {
    const available = new Set(
      this.store
        .categories()
        .filter((c) => c.type === type)
        .map((c) => categoryKey({ group: c.group, category: c.name })),
    );
    const inSheet = this.store
      .transactions()
      .filter((t) => !t.locked)
      .map(categoryKey);
    return [...new Set([...this.used(), ...inSheet])]
      .filter((key) => available.has(key))
      .slice(0, SHOWN);
  }

  use(key: string): void {
    this.used.update((keys) => [key, ...keys.filter((k) => k !== key)].slice(0, 20));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.used()));
  }
}

function read(): string[] {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]') as string[];
  } catch {
    return [];
  }
}
