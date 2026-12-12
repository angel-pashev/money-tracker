import { RecurringPayment } from '../recurring/recurring';

/** What the server stores per phone and sends on `days` (days of the month). */
export interface PushReminder {
  id: string;
  title: string;
  body: string;
  days: number[];
  /** Opened when the notification is tapped. */
  url: string;
}

/** What the user changed for one reminder on this phone. */
export interface ReminderSetting {
  enabled: boolean;
  days: number[];
}

export interface ReminderOption extends PushReminder {
  enabled: boolean;
}

export const CLOSE_MONTH_REMINDER = 'close-month';
/** Repeating payments: by default a reminder this many days before their day, and on the day. */
const DAYS_BEFORE = 4;

/** Rent on the 7th → [3, 7]. */
export function defaultDays(day: number): number[] {
  return [...new Set([Math.max(1, day - DAYS_BEFORE), day])];
}

/** "3, 7" → [3, 7]. Invalid parts are dropped. */
export function parseDays(text: string): number[] {
  const days = text
    .split(/[\s,;]+/)
    .map(Number)
    .filter((d) => Number.isInteger(d) && d >= 1 && d <= 31);
  return [...new Set(days)].sort((a, b) => a - b);
}

/** One reminder per repeating expense, plus "close the month" on the 1st. */
export function reminderOptions(
  payments: RecurringPayment[],
  settings: Record<string, ReminderSetting>,
  money: (value: number) => string,
  withCloseMonth: boolean,
): ReminderOption[] {
  const defaults: PushReminder[] = payments
    .filter((p) => p.type === 'expense')
    .sort((a, b) => a.day - b.day || a.name.localeCompare(b.name))
    .map((p) => ({
      id: `recurring:${p.id}`,
      title: p.name,
      body: `${money(p.amount)}, срок ${p.day} число. Ако е платено, натисни, за да го въведеш.`,
      days: defaultDays(p.day),
      // Tapping it opens the add form filled in with this payment.
      url: `/dashboard?pay=${encodeURIComponent(p.id)}`,
    }));
  if (withCloseMonth) {
    defaults.push({
      id: CLOSE_MONTH_REMINDER,
      title: 'Приключи месеца',
      body: 'Прехвърли миналия месец в годишния раздел.',
      days: [1],
      url: '/close-month',
    });
  }
  return defaults.map((reminder) => {
    const setting = settings[reminder.id];
    return {
      ...reminder,
      days: setting?.days.length ? setting.days : reminder.days,
      enabled: setting?.enabled ?? true,
    };
  });
}
