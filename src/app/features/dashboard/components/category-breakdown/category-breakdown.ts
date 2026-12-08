import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { HlmProgressImports } from '@spartan-ng/helm/progress';
import { GroupSpend } from '../../../../core/analytics/ledger-analytics';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';

/** Spend per category group; budgeted groups show progress against their budget. */
@Component({
  selector: 'app-category-breakdown',
  imports: [HlmProgressImports, MoneyPipe],
  templateUrl: './category-breakdown.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CategoryBreakdown {
  readonly groups = input.required<GroupSpend[]>();

  protected readonly rows = computed(() => {
    const max = Math.max(1, ...this.groups().map((c) => c.spent));
    return this.groups().map((c) => {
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
