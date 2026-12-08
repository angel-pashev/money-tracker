/**
 * POST /api/push   (called by the app, with the user's Google token)
 *   { action: 'save',   subscription, reminders }  register this phone / update its reminders
 *   { action: 'remove', subscription }             this phone turned notifications off
 *   { action: 'test',   subscription }             send a test notification right now
 */
import { notificationPayload, sanitizeReminders } from './_lib/schedule.mjs';
import {
  canOpenSheet,
  isValidSubscription,
  json,
  removeDevice,
  saveDevice,
  sendPush,
} from './_lib/push.mjs';

export async function POST(request) {
  if (!(await canOpenSheet(request))) return json({ error: 'unauthorized' }, 401);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'bad request' }, 400);
  }
  const { action, subscription } = body ?? {};
  if (!isValidSubscription(subscription)) return json({ error: 'bad subscription' }, 400);

  switch (action) {
    case 'save':
      await saveDevice(subscription, sanitizeReminders(body.reminders));
      return json({ ok: true });
    case 'remove':
      await removeDevice(subscription.endpoint);
      return json({ ok: true });
    case 'test': {
      const result = await sendPush(
        subscription,
        notificationPayload({
          id: 'test',
          title: 'Money Tracker',
          body: 'Известията работят. Напомнянията ще идват около 9 сутринта.',
          url: '/settings',
        }),
      );
      return json({ result }, result === 'sent' ? 200 : 502);
    }
    default:
      return json({ error: 'unknown action' }, 400);
  }
}
