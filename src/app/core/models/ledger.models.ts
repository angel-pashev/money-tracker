export type TransactionType = 'expense' | 'income';

export interface Transaction {
  id: string;
  /** ISO date, YYYY-MM-DD */
  date: string;
  type: TransactionType;
  /** Always positive; `type` carries the direction. */
  amount: number;
  /** Top-level category, e.g. "Необходими разходи". */
  group: string;
  /** Sub-category within the group, e.g. "Супермаркет". Equals `group` when there's no sub-level. */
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
  group: string;
  name: string;
  type: TransactionType;
  /** Monthly budget for expense categories, null when not budgeted. */
  monthlyBudget: number | null;
}

export interface LedgerData {
  transactions: Transaction[];
  categories: Category[];
}

/** "Група › Категория", or just the name when the category is its own group. */
export function categoryLabel(item: { group: string; category?: string; name?: string }): string {
  const name = item.category ?? item.name ?? '';
  return !name || name === item.group ? item.group : `${item.group} › ${name}`;
}
