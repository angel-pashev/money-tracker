import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { form, FormField, FormRoot, max, min, required } from '@angular/forms/signals';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucidePencil, lucideTrash2 } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { categoryLabel, TransactionType } from '../../core/models/ledger.models';
import { RecurringPayment } from '../../core/recurring/recurring';
import { RecurringStore } from '../../core/recurring/recurring.store';
import { LedgerStore } from '../../core/state/ledger.store';
import { AmountInput } from '../../shared/directives/amount-input';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import {
  categoryKey,
  categoryOptions,
  splitCategoryKey,
} from '../../shared/utils/category-options';

interface FormModel {
  name: string;
  type: TransactionType;
  categoryKey: string;
  amount: number | null;
  day: number | null;
}

/** Passed as router state (`prefill`) to open the page with the form filled in. */
export type RecurringPrefill = Partial<Pick<FormModel, 'categoryKey' | 'amount' | 'day'>>;

function emptyModel(): FormModel {
  return { name: '', type: 'expense', categoryKey: '', amount: null, day: 1 };
}

/** List of monthly payments (rent, leasing, subscriptions) plus a form to add or edit one. */
@Component({
  selector: 'app-recurring-page',
  imports: [
    FormRoot,
    FormField,
    AmountInput,
    NgIcon,
    MoneyPipe,
    HlmButtonImports,
    HlmCardImports,
    HlmFieldImports,
    HlmInputImports,
    HlmNativeSelectImports,
  ],
  providers: [provideIcons({ lucidePencil, lucideTrash2 })],
  templateUrl: './recurring-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class RecurringPage {
  protected readonly recurring = inject(RecurringStore);
  private readonly ledger = inject(LedgerStore);
  protected readonly label = categoryLabel;

  /** Id of the payment being edited, null for a new one. */
  protected readonly editingId = signal<string | null>(null);
  protected readonly confirmingDelete = signal<string | null>(null);
  private readonly model = signal<FormModel>({
    ...emptyModel(),
    ...(inject(Router).currentNavigation()?.extras.state?.['prefill'] as
      RecurringPrefill | undefined),
  });

  protected readonly paymentForm = form(
    this.model,
    (path) => {
      required(path.name, { message: 'Дай име, напр. „Наем“' });
      required(path.categoryKey, { message: 'Избери категория' });
      required(path.amount, { message: 'Въведи сума' });
      min(path.amount, 0.01, { message: 'Трябва да е повече от 0' });
      required(path.day, { message: 'Въведи ден' });
      min(path.day, 1, { message: 'От 1 до 31' });
      max(path.day, 31, { message: 'От 1 до 31' });
    },
    {
      submission: {
        action: async () => {
          await this.save();
          return undefined;
        },
      },
    },
  );

  protected readonly categoryGroups = computed(() =>
    categoryOptions(this.ledger.categories(), this.model().type),
  );

  protected readonly monthlyTotal = computed(() =>
    this.recurring
      .items()
      .reduce((sum, i) => sum + (i.type === 'expense' ? i.amount : -i.amount), 0),
  );

  protected readonly sorted = computed(() =>
    [...this.recurring.items()].sort((a, b) => a.day - b.day || a.name.localeCompare(b.name)),
  );

  constructor() {
    void this.recurring.load();
  }

  protected setType(type: TransactionType): void {
    if (type === this.model().type) return;
    this.model.update((m) => ({ ...m, type, categoryKey: '' }));
  }

  protected edit(item: RecurringPayment): void {
    this.editingId.set(item.id);
    this.model.set({
      name: item.name,
      type: item.type,
      categoryKey: categoryKey(item),
      amount: item.amount,
      day: item.day,
    });
  }

  protected reset(): void {
    this.editingId.set(null);
    this.paymentForm().reset(emptyModel());
  }

  protected async remove(id: string): Promise<void> {
    if (this.confirmingDelete() !== id) {
      this.confirmingDelete.set(id);
      return;
    }
    this.confirmingDelete.set(null);
    if (this.editingId() === id) this.reset();
    await this.recurring.remove(id);
  }

  private async save(): Promise<void> {
    const value = this.model();
    const { group, category } = splitCategoryKey(value.categoryKey);
    await this.recurring.save({
      id: this.editingId() ?? crypto.randomUUID(),
      name: value.name.trim(),
      type: value.type,
      group,
      category,
      amount: Math.round((value.amount ?? 0) * 100) / 100,
      day: Math.round(value.day ?? 1),
    });
    this.reset();
  }
}
