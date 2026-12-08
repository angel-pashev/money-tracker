import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { HlmAlertImports } from '@spartan-ng/helm/alert';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmSkeletonImports } from '@spartan-ng/helm/skeleton';
import { LedgerStore } from '../../../core/state/ledger.store';

/** Shows loading / error states for the ledger, and the projected content once it's ready. */
@Component({
  selector: 'app-ledger-state',
  imports: [HlmSkeletonImports, HlmAlertImports, HlmButtonImports],
  templateUrl: './ledger-state.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LedgerState {
  protected readonly store = inject(LedgerStore);
}
