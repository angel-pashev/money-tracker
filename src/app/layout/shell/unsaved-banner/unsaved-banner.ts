import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideTrash2 } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { categoryLabel } from '../../../core/models/ledger.models';
import { LedgerStore } from '../../../core/state/ledger.store';
import { UnsavedEntries } from '../../../core/state/unsaved-entries';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';

/** Entries that didn't reach the spreadsheet: try again, or drop one. */
@Component({
  selector: 'app-unsaved-banner',
  imports: [NgIcon, HlmButtonImports, MoneyPipe],
  providers: [provideIcons({ lucideTrash2 })],
  templateUrl: './unsaved-banner.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnsavedBanner {
  protected readonly unsaved = inject(UnsavedEntries);
  private readonly store = inject(LedgerStore);
  protected readonly label = categoryLabel;
  protected readonly busy = signal(false);
  /** Dropping an entry needs a second tap. */
  protected readonly confirming = signal<string | null>(null);

  protected async retry(): Promise<void> {
    this.busy.set(true);
    try {
      await this.store.retryUnsaved();
    } finally {
      this.busy.set(false);
    }
  }

  protected discard(id: string): void {
    if (this.confirming() !== id) {
      this.confirming.set(id);
      return;
    }
    this.confirming.set(null);
    this.unsaved.remove(id);
  }
}
