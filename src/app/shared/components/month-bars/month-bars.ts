import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { CategoryHistory } from '../../../core/analytics/category-history';
import { APP_CONFIG } from '../../../core/config/app-config';
import { MoneyPipe } from '../../pipes/money.pipe';
import { monthLabel } from '../../utils/date.utils';

/** Totals per month, newest first, with a bar against the most expensive one. */
@Component({
  selector: 'app-month-bars',
  imports: [MoneyPipe],
  templateUrl: './month-bars.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MonthBars {
  private readonly locale = inject(APP_CONFIG).locale;

  /** Oldest first. */
  readonly months = input.required<CategoryHistory['months']>();

  protected readonly bars = computed(() => {
    const top = Math.max(...this.months().map((m) => m.total));
    return this.months()
      .map(({ month, total }) => ({
        month,
        total,
        label: monthLabel(month, this.locale),
        width: top > 0 ? (total / top) * 100 : 0,
      }))
      .reverse();
  });
}
