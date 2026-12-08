import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { RecurringDue as Due } from '../../../../core/recurring/recurring';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';

/** This month's recurring payments: added, due (one tap to add) or still to come. */
@Component({
  selector: 'app-recurring-due',
  imports: [RouterLink, MoneyPipe, HlmButtonImports],
  templateUrl: './recurring-due.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecurringDue {
  readonly dues = input.required<Due[]>();
  /** Adding is disabled while a write is in flight. */
  readonly busy = input(false);
  readonly add = output<Due[]>();

  protected readonly due = computed(() => this.dues().filter((d) => d.status === 'due'));
  protected readonly statusLabel = { added: 'добавено', due: 'дължимо', upcoming: 'предстои' };

  protected day(date: string): number {
    return Number(date.slice(8, 10));
  }
}
