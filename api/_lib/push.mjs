/**
 * Shared by the push functions: storage (Vercel Blob), sending (Web Push) and sign-in checks.
 *
 * Vercel environment variables:
 *   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY  the push key pair (public half is also in the app)
 *   CRON_SECRET                          Vercel sends it to the daily job; nobody else can run it
 *   BLOB_READ_WRITE_TOKEN                added by Vercel when a Blob store is connected
 *
 * One small private file per phone: push/<hash of its push address>.json
 *   { subscription, reminders, updatedAt }
 */
import { createHash } from 'node:crypto';
import { del, get, list, put } from '@vercel/blob';
import { sendNotification, setVapidDetails } from 'web-push';

/** Same value as `googleClientId` in src/environments/environment.ts (not a secret). */
const GOOGLE_CLIENT_ID = '667505026990-32vra5dgsv19ssq5ef7p3nhnsa8kbjlv.apps.googleusercontent.com';
const PREFIX = 'push/';
/** Drop a reminder Google/Apple couldn't deliver within a day (phone off): it's stale by then. */
const TTL_SECONDS = 24 * 3600;

export function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

/**
 * Only people signed in to this app may register a phone: Google confirms the token is
 * valid and was issued to our client. While the Google project is in Testing, only its
 * test users can get one. Doesn't depend on which spreadsheet they connected.
 */
export async function isSignedIn(request) {
  const auth = request.headers.get('authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return false;
  const response = await fetch('https://oauth2.googleapis.com/tokeninfo', {
    method: 'POST',
    body: new URLSearchParams({ access_token: auth.slice('Bearer '.length) }),
  });
  return response.ok && (await response.json()).aud === GOOGLE_CLIENT_ID;
}

export function isValidSubscription(s) {
  return (
    typeof s?.endpoint === 'string' &&
    s.endpoint.startsWith('https://') &&
    typeof s?.keys?.p256dh === 'string' &&
    typeof s?.keys?.auth === 'string'
  );
}

function pathFor(endpoint) {
  return `${PREFIX}${createHash('sha256').update(endpoint).digest('hex').slice(0, 32)}.json`;
}

export async function saveDevice(subscription, reminders) {
  const device = {
    subscription: { endpoint: subscription.endpoint, keys: subscription.keys },
    reminders,
    updatedAt: new Date().toISOString(),
  };
  await put(pathFor(subscription.endpoint), JSON.stringify(device), {
    access: 'private',
    contentType: 'application/json',
    addRandomSuffix: false,
    allowOverwrite: true,
  });
}

export async function removeDevice(endpoint) {
  await del(pathFor(endpoint));
}

export async function allDevices() {
  const devices = [];
  let cursor;
  do {
    const page = await list({ prefix: PREFIX, cursor });
    for (const blob of page.blobs) {
      const file = await get(blob.pathname, { access: 'private', useCache: false });
      if (!file) continue;
      try {
        devices.push(await new Response(file.stream).json());
      } catch {
        // A broken file shouldn't stop the others.
      }
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return devices;
}

/**
 * Sends one notification. Returns 'sent', 'gone' (the phone turned notifications off or
 * the app was removed: forget it) or 'failed'.
 */
export async function sendPush(subscription, payload) {
  setVapidDetails(
    `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL ?? 'localhost'}`,
    process.env.VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY,
  );
  try {
    await sendNotification(subscription, JSON.stringify(payload), {
      TTL: TTL_SECONDS,
      urgency: 'normal',
    });
    return 'sent';
  } catch (error) {
    if (error?.statusCode === 404 || error?.statusCode === 410) return 'gone';
    console.error('push failed', error?.statusCode, error?.body ?? error?.message);
    return 'failed';
  }
}
