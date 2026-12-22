/** How an amount is shown while editing: `12,5`. */
export function formatAmountInput(value: number | null): string {
  return value === null ? '' : String(value).replace('.', ',');
}

/**
 * Reads a typed amount with either decimal separator: `12,50`, `12.50`, `1 234,56`,
 * `1.234,56`. Empty = null. Three digits after a single separator (`1,234`) is refused:
 * it could mean 1234 or 1.234.
 */
export function parseAmountInput(raw: string): { value: number | null } | { error: string } {
  const text = raw.replace(/[\s€]/g, '');
  if (!text) return { value: null };

  const grouped = /^\d{1,3}(?:([.,])\d{3})(?:\1\d{3})*(?!\1)[.,](\d{1,2})$/.exec(text);
  if (grouped) {
    const whole = text.slice(0, -grouped[2].length - 1).replace(/[.,]/g, '');
    return { value: Number(`${whole}.${grouped[2]}`) };
  }
  if (/^(\d+[.,]?|\d*[.,]\d{1,2})$/.test(text)) {
    return { value: Number(text.replace(',', '.')) };
  }
  return {
    error: /^\d*[.,]\d{3,}$/.test(text)
      ? 'Най-много 2 цифри след запетаята'
      : 'Въведи число, напр. 12,50',
  };
}
