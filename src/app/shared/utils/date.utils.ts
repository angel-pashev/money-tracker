/** Month keys are 'YYYY-MM' strings; dates are 'YYYY-MM-DD'. Both sort correctly as strings. */

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function toIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function todayIso(): string {
  return toIsoDate(new Date());
}

export function monthKeyOf(isoDate: string): string {
  return isoDate.slice(0, 7);
}

export function currentMonthKey(): string {
  return monthKeyOf(todayIso());
}

export function addMonths(monthKey: string, delta: number): string {
  const [year, month] = monthKey.split('-').map(Number);
  const d = new Date(year, month - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

/** The `count` month keys ending with (and including) `monthKey`, oldest first. */
export function lastMonths(monthKey: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => addMonths(monthKey, i - count + 1));
}

export function daysInMonth(monthKey: string): number {
  const [year, month] = monthKey.split('-').map(Number);
  return new Date(year, month, 0).getDate();
}

export function monthLabel(
  monthKey: string,
  locale: string,
  style: 'long' | 'short' = 'long',
): string {
  const [year, month] = monthKey.split('-').map(Number);
  const date = new Date(year, month - 1, 1);
  if (style === 'short') {
    // Some locales (bg-BG) format a short month as "07", so cut the long name instead.
    return new Intl.DateTimeFormat(locale, { month: 'long' }).format(date).slice(0, 3);
  }
  const label = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(date);
  return label.charAt(0).toLocaleUpperCase(locale) + label.slice(1);
}

/** Google Sheets serial date (days since 1899-12-30) to ISO date. */
export function sheetsSerialToIso(serial: number): string {
  const ms = Math.round((serial - 25569) * 86400 * 1000);
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** Accepts ISO (2026-03-14) or day-first (14/03/2026, 14.03.2026) dates. */
export function parseLooseDate(value: string): string | null {
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
  const m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(trimmed);
  return m ? `${m[3]}-${pad(Number(m[2]))}-${pad(Number(m[1]))}` : null;
}
