import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { APP_CONFIG } from '../../../core/config/app-config';
import { CHANGELOG } from '../../../core/changelog/changelog';
import { WhatsNew } from '../../../core/changelog/whats-new.service';

/** "What's new" popup: the latest release first, older ones below. */
@Component({
  selector: 'app-whats-new-dialog',
  imports: [HlmDialogImports, HlmButtonImports],
  templateUrl: './whats-new-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WhatsNewDialog {
  protected readonly whatsNew = inject(WhatsNew);
  protected readonly releases = CHANGELOG;
  private readonly dates = new Intl.DateTimeFormat(inject(APP_CONFIG).locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  protected formatDate(iso: string): string {
    const [y, m, d] = iso.split('-').map(Number);
    return this.dates.format(new Date(y, m - 1, d));
  }
}
