import { ChangeDetectionStrategy, Component, computed, inject, model } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronLeft, lucideChevronRight } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { APP_CONFIG } from '../../../core/config/app-config';
import { addMonths, currentMonthKey, monthLabel } from '../../utils/date.utils';

@Component({
  selector: 'app-month-switcher',
  imports: [HlmButtonImports, NgIcon],
  providers: [provideIcons({ lucideChevronLeft, lucideChevronRight })],
  templateUrl: './month-switcher.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MonthSwitcher {
  private readonly locale = inject(APP_CONFIG).locale;

  /** 'YYYY-MM' */
  readonly month = model.required<string>();

  protected readonly label = computed(() => monthLabel(this.month(), this.locale));
  protected readonly isCurrent = computed(() => this.month() >= currentMonthKey());

  protected shift(delta: number): void {
    this.month.update((m) => addMonths(m, delta));
  }
}
