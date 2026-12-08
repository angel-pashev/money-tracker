import { Category, TransactionType } from '../../core/models/ledger.models';

/** A category as one select value: `group||category`. */
const SEPARATOR = '||';

export function categoryKey(item: { group: string; category: string }): string {
  return `${item.group}${SEPARATOR}${item.category}`;
}

export function splitCategoryKey(key: string): { group: string; category: string } {
  const [group, category] = key.split(SEPARATOR);
  return { group, category: category ?? group };
}

export interface CategoryOptionGroup {
  group: string;
  options: { key: string; name: string }[];
}

/** Options for a grouped <select>: one optgroup per group, in sheet order. */
export function categoryOptions(
  categories: Category[],
  type: TransactionType,
  extra: { group: string; category: string } | null = null,
): CategoryOptionGroup[] {
  const items = categories
    .filter((c) => c.type === type)
    .map((c) => ({ group: c.group, category: c.name }));
  if (extra) items.push(extra);

  const groups = new Map<string, Map<string, string>>();
  for (const item of items) {
    const options = groups.get(item.group) ?? new Map<string, string>();
    options.set(categoryKey(item), item.category);
    groups.set(item.group, options);
  }
  return [...groups].map(([group, options]) => ({
    group,
    options: [...options].map(([key, name]) => ({ key, name })),
  }));
}
