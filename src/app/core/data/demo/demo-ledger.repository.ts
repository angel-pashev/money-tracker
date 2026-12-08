import { Injectable } from '@angular/core';
import { LedgerData, Transaction } from '../../models/ledger.models';
import { LedgerRepository } from '../ledger.repository';
import { createDemoData } from './demo-data';

/** Versioned: bump when the demo data shape changes, so old copies are regenerated. */
const STORAGE_KEY = 'mt.demo-ledger.v2';

/** Used while no Google project is configured. Data lives in localStorage. */
@Injectable({ providedIn: 'root' })
export class DemoLedgerRepository extends LedgerRepository {
  async load(): Promise<LedgerData> {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) return JSON.parse(stored) as LedgerData;
    const data = createDemoData();
    this.save(data);
    return data;
  }

  async add(transaction: Transaction): Promise<void> {
    const data = await this.load();
    this.save({ ...data, transactions: [...data.transactions, transaction] });
  }

  async update(transaction: Transaction): Promise<void> {
    const data = await this.load();
    this.save({
      ...data,
      transactions: data.transactions.map((t) => (t.id === transaction.id ? transaction : t)),
    });
  }

  async remove(id: string): Promise<void> {
    const data = await this.load();
    this.save({ ...data, transactions: data.transactions.filter((t) => t.id !== id) });
  }

  private save(data: LedgerData): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  }
}

export function resetDemoData(): void {
  localStorage.removeItem(STORAGE_KEY);
}
