/**
 * Which reminders are due on a given day. Pure functions, no Vercel or network here.
 *
 * A reminder: { id, title, body, days: number[], url }.
 * `days` are days of the month (1–31); a day past the month's end fires on its last day.
 */

export const TIME_ZONE = 'Europe/Sofia';

/** Today in Sofia as { year, month (1–12), day }. */
export function todayIn(timeZone = TIME_ZONE, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (type) => Number(parts.find((p) => p.type === type)?.value);
  return { year: get('year'), month: get('month'), day: get('day') };
}

function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** True when `reminder` fires on `today`. */
export function isDue(reminder, today) {
  const last = daysInMonth(today.year, today.month);
  return (reminder.days ?? []).some((day) => Math.min(day, last) === today.day);
}

/** Cleans what the app sent: only known fields, sane lengths, valid days. */
export function sanitizeReminders(input) {
  if (!Array.isArray(input)) return [];
  return input.slice(0, 50).flatMap((r) => {
    const days = Array.isArray(r?.days)
      ? [...new Set(r.days.map(Number).filter((d) => Number.isInteger(d) && d >= 1 && d <= 31))]
      : [];
    const title = String(r?.title ?? '').slice(0, 80);
    if (!title || days.length === 0) return [];
    const url = String(r?.url ?? '/');
    return [
      {
        id: String(r?.id ?? title).slice(0, 80),
        title,
        body: String(r?.body ?? '').slice(0, 200),
        days: days.sort((a, b) => a - b),
        // Only paths inside the app.
        url: url.startsWith('/') && !url.startsWith('//') ? url : '/',
      },
    ];
  });
}

/**
 * The push message. The format is the one Angular's service worker understands: it shows
 * `notification` and, on tap, opens `url` in the app (or focuses it when already open).
 */
export function notificationPayload(reminder) {
  return {
    notification: {
      title: reminder.title,
      body: reminder.body,
      icon: '/icons/icon-192x192.png',
      lang: 'bg',
      // Same tag = the new one replaces the old one instead of stacking up.
      tag: reminder.id,
      renotify: true,
      vibrate: [200, 100, 200],
      data: {
        onActionClick: {
          default: { operation: 'navigateLastFocusedOrOpen', url: reminder.url },
        },
      },
    },
  };
}
