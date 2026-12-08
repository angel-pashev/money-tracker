import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { HlmProgressImports } from '@spartan-ng/helm/progress';
import { CategorySpend } from '../../../../core/analytics/ledger-analytics';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';

/** Spend per category; budgeted categories show progress against their budget. */
@Component({
  selector: 'app-category-breakdown',
  imports: [HlmProgressImports, MoneyPipe],
  templateUrl: './category-breakdown.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CategoryBreakdown {
  readonly categories = input.required<CategorySpend[]>();

  protected readonly rows = computed(() => {
    const max = Math.max(1, ...this.categories().map((c) => c.spent));
    return this.categories().map((c) => {
      const ratio = c.budget ? c.spent / c.budget : null;
      return {
        ...c,
        // Budgeted: percentage of budget. Otherwise: relative to the biggest category.
        percent: Math.min(100, Math.round(((ratio ?? c.spent / max) || 0) * 100)),
        status: ratio === null ? 'none' : ratio > 1 ? 'over' : ratio > 0.85 ? 'close' : 'ok',
      };
    });
  });
}
