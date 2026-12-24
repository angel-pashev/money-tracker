import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { CategoryHistory } from '../../../core/analytics/category-history';
import { APP_CONFIG } from '../../../core/config/app-config';
import { createMoneyFormatter } from '../../pipes/money.pipe';
import { monthLabel } from '../../utils/date.utils';
import { StatCard } from '../stat-card/stat-card';

/** This month, the monthly average and the last 12 months of one kind of expense. */
@Component({
  selector: 'app-spending-stats',
  imports: [StatCard],
  templateUrl: './spending-stats.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpendingStats {
  private readonly config = inject(APP_CONFIG);
  private readonly money = createMoneyFormatter(this.config);

  readonly history = input.required<CategoryHistory>();

  protected readonly stats = computed(() => {
    const { spent, average, yearTotal, months } = this.history();
    const month = monthLabel(months[months.length - 1].month, this.config.locale);
    return [
      { label: 'Този месец', value: this.money(spent), hint: month },
      { label: 'Средно на месец', value: average === null ? '-' : this.money(average) },
      { label: 'За 12 месеца', value: this.money(yearTotal) },
    ];
  });
}
