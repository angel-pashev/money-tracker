import { HttpClient, HttpHeaders } from '@angular/common/http';
import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { SwPush } from '@angular/service-worker';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { APP_CONFIG, isDemoMode } from '../config/app-config';
import { RecurringStore } from '../recurring/recurring.store';
import { createMoneyFormatter } from '../../shared/pipes/money.pipe';
import { PushReminder, ReminderSetting, reminderOptions } from './push-reminders';

const SETTINGS_KEY = 'mt.push-settings';
/** What was last sent to the server, so opening the app doesn't write again for nothing. */
const SYNCED_KEY = 'mt.push-synced';

type Action = 'save' | 'remove' | 'test';

/**
 * Reminders on this phone, sent by our server (Vercel) on fixed days of the month.
 *
 * Turning them on: the browser gets a push address from Google/Apple (`requestSubscription`),
 * then we send that address and the reminders to `/api/push`. Each time the app opens,
 * the address and reminders are sent again if anything changed (addresses can rotate,
 * payments get added). Showing the notification is done by Angular's service worker.
 */
@Injectable({ providedIn: 'root' })
export class PushNotifications {
  private readonly swPush = inject(SwPush);
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly config = inject(APP_CONFIG);
  private readonly recurring = inject(RecurringStore);
  private readonly money = createMoneyFormatter(this.config);

  /** False in dev builds, in demo mode and in browsers without push. */
  readonly supported =
    this.swPush.isEnabled && !!this.config.pushPublicKey && !isDemoMode(this.config);
  readonly permission = signal<NotificationPermission>(
    typeof Notification === 'undefined' ? 'denied' : Notification.permission,
  );
  readonly subscription = toSignal(this.swPush.subscription, { initialValue: null });
  readonly enabled = computed(() => this.subscription() !== null);
  readonly busy = signal(false);

  private readonly settings = signal<Record<string, ReminderSetting>>(readSettings());
  readonly options = computed(() =>
    reminderOptions(
      this.recurring.items(),
      this.settings(),
      this.money,
      this.config.sheetLayout === 'grid',
    ),
  );
  private readonly reminders = computed<PushReminder[]>(() =>
    this.options()
      .filter((o) => o.enabled)
      .map(({ id, title, body, days, url }) => ({ id, title, body, days, url })),
  );

  constructor() {
    // Keep the server up to date; wait for the payments so we never send an empty list.
    effect((onCleanup) => {
      const subscription = this.subscription();
      const reminders = this.reminders();
      // Runs again once an expired Google token is renewed.
      if (!subscription || !this.recurring.loaded() || this.auth.sessionExpired()) return;
      const state = JSON.stringify([subscription.endpoint, reminders]);
      if (state === localStorage.getItem(SYNCED_KEY)) return;
      const timer = setTimeout(async () => {
        if (await this.call('save', subscription, reminders)) {
          localStorage.setItem(SYNCED_KEY, state);
        }
      }, 1000);
      onCleanup(() => clearTimeout(timer));
    });
  }

  async enable(): Promise<void> {
    this.busy.set(true);
    try {
      void this.recurring.load();
      await this.swPush.requestSubscription({ serverPublicKey: this.config.pushPublicKey });
      // The effect above sends the address to the server.
    } catch (error) {
      console.error(error);
      throw new Error(
        Notification.permission === 'denied'
          ? 'Известията са блокирани за този сайт.'
          : 'Известията не се включиха.',
      );
    } finally {
      this.permission.set(Notification.permission);
      this.busy.set(false);
    }
  }

  async disable(): Promise<void> {
    const subscription = this.subscription();
    if (!subscription) return;
    this.busy.set(true);
    try {
      await this.call('remove', subscription, undefined, true);
      await this.swPush.unsubscribe();
      localStorage.removeItem(SYNCED_KEY);
    } finally {
      this.busy.set(false);
    }
  }

  /** Sends a notification to this phone right away. */
  async test(): Promise<boolean> {
    const subscription = this.subscription();
    return !!subscription && this.call('test', subscription, undefined, true);
  }

  setReminder(id: string, change: Partial<ReminderSetting>): void {
    const option = this.options().find((o) => o.id === id);
    if (!option) return;
    this.settings.update((all) => {
      const next = {
        ...all,
        [id]: { enabled: option.enabled, days: option.days, ...change },
      };
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      return next;
    });
  }

  private async call(
    action: Action,
    subscription: PushSubscription,
    reminders?: PushReminder[],
    /** After a tap: may renew the Google token. Background syncs never open a popup. */
    interactive = false,
  ): Promise<boolean> {
    try {
      const token = interactive ? await this.auth.ensureToken() : this.auth.accessToken();
      if (!token) return false;
      await firstValueFrom(
        this.http.post(
          '/api/push',
          { action, subscription: subscription.toJSON(), reminders },
          { headers: new HttpHeaders({ Authorization: `Bearer ${token}` }) },
        ),
      );
      return true;
    } catch (error) {
      console.error('push', action, error);
      return false;
    }
  }
}

function readSettings(): Record<string, ReminderSetting> {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}');
  } catch {
    return {};
  }
}
