import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { averageByGroup, budgetByGroup } from '../../core/analytics/ledger-analytics';
import { BudgetsService, GroupBudgets } from '../../core/data/grid/budgets';
import { LedgerStore } from '../../core/state/ledger.store';
import { LedgerState } from '../../shared/components/ledger-state/ledger-state';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { currentMonthKey } from '../../shared/utils/date.utils';

/** Monthly limit per category group. Empty = no limit. */
@Component({
  selector: 'app-budgets-page',
  imports: [RouterLink, HlmButtonImports, HlmCardImports, HlmInputImports, LedgerState, MoneyPipe],
  templateUrl: './budgets-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class BudgetsPage {
  private readonly store = inject(LedgerStore);
  private readonly budgets = inject(BudgetsService);

  /** Only what was changed on this page, until it's saved. */
  private readonly edits = signal<GroupBudgets>({});
  protected readonly busy = signal(false);
  protected readonly changed = computed(() => Object.keys(this.edits()).length > 0);

  protected readonly rows = computed(() => {
    const month = this.store.writableMonth() ?? currentMonthKey();
    const averages = averageByGroup(this.store.transactions(), month);
    const saved = budgetByGroup(this.store.categories());
    const edits = this.edits();
    const groups = this.store
      .categories()
      .filter((c) => c.type === 'expense')
      .map((c) => c.group);
    return [...new Set(groups)].map((group) => ({
      group,
      average: averages.get(group) ?? 0,
      budget: group in edits ? edits[group] : (saved.get(group) ?? null),
    }));
  });
  protected readonly total = computed(() =>
    this.rows().reduce((sum, row) => sum + (row.budget ?? 0), 0),
  );

  protected edit(group: string, value: number): void {
    const budget = value > 0 ? Math.round(value * 100) / 100 : null;
    this.edits.update((edits) => ({ ...edits, [group]: budget }));
  }

  protected async save(): Promise<void> {
    this.busy.set(true);
    try {
      await this.budgets.save(this.edits());
      await this.store.load();
      this.edits.set({});
      toast.success('Бюджетите са запазени');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Неуспешен запис');
    } finally {
      this.busy.set(false);
    }
  }
}
