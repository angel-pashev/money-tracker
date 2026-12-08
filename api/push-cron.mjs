/**
 * GET /api/push-cron   Vercel runs it once a day (see `crons` in vercel.json).
 * Sends every reminder whose day is today, to every registered phone. No checks against
 * the sheet: "pay the rent if you haven't yet". The Apps Script emails do the checking.
 */
import { isDue, notificationPayload, todayIn } from './_lib/schedule.mjs';
import { allDevices, json, removeDevice, sendPush } from './_lib/push.mjs';

export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return json({ error: 'unauthorized' }, 401);
  }

  const today = todayIn();
  const counts = { devices: 0, sent: 0, gone: 0, failed: 0 };
  for (const device of await allDevices()) {
    counts.devices++;
    for (const reminder of device.reminders ?? []) {
      if (!isDue(reminder, today)) continue;
      const result = await sendPush(device.subscription, notificationPayload(reminder));
      counts[result]++;
      if (result === 'gone') {
        await removeDevice(device.subscription.endpoint);
        break;
      }
    }
  }
  console.log('push-cron', today, counts);
  return json(counts);
}
