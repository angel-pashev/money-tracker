import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { PushNotifications } from '../../../../core/push/push-notifications.service';
import { parseDays } from '../../../../core/push/push-reminders';
import { RecurringStore } from '../../../../core/recurring/recurring.store';

@Component({
  selector: 'app-push-settings',
  imports: [HlmCardImports, HlmButtonImports, HlmInputImports],
  templateUrl: './push-settings.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PushSettings {
  protected readonly push = inject(PushNotifications);
  /** iPhone/iPad Safari only allows push from the Home Screen app. */
  protected readonly needsHomeScreen =
    /iPhone|iPad|iPod/.test(navigator.userAgent) &&
    !window.matchMedia('(display-mode: standalone)').matches;

  constructor() {
    void inject(RecurringStore).load();
  }

  protected async enable(): Promise<void> {
    try {
      await this.push.enable();
      toast.success('Известията са включени на това устройство');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Известията не се включиха');
    }
  }

  protected async disable(): Promise<void> {
    await this.push.disable();
    toast.success('Известията са изключени на това устройство');
  }

  protected async test(): Promise<void> {
    if (await this.push.test()) toast.success('Изпратено, трябва да пристигне след секунди');
    else toast.error('Не се изпрати. Влез отново и опитай пак.');
  }

  protected toggle(id: string, event: Event): void {
    this.push.setReminder(id, { enabled: (event.target as HTMLInputElement).checked });
  }

  protected setDays(id: string, event: Event): void {
    const input = event.target as HTMLInputElement;
    const days = parseDays(input.value);
    if (days.length) this.push.setReminder(id, { days });
    // Show what was understood (or put the old value back).
    input.value =
      this.push
        .options()
        .find((o) => o.id === id)
        ?.days.join(', ') ?? '';
  }
}
