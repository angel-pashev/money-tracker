export type TransactionType = 'expense' | 'income';

export interface Transaction {
  id: string;
  /** ISO date, YYYY-MM-DD */
  date: string;
  type: TransactionType;
  /** Always positive; `type` carries the direction. */
  amount: number;
  category: string;
  person: string;
  note: string;
  /** ISO timestamp */
  createdAt: string;
  createdBy: string;
}

/** What the user fills in; the store adds id and audit fields. */
export type TransactionDraft = Omit<Transaction, 'id' | 'createdAt' | 'createdBy'>;

export interface Category {
  name: string;
  type: TransactionType;
  /** Monthly budget for expense categories, null when not budgeted. */
  monthlyBudget: number | null;
}

export interface LedgerData {
  transactions: Transaction[];
  categories: Category[];
}
