import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import { form, FormField, FormRoot, min, required, validate } from '@angular/forms/signals';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideTrash2 } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { HlmSheetImports } from '@spartan-ng/helm/sheet';
import { APP_CONFIG } from '../../../../core/config/app-config';
import {
  Transaction,
  TransactionDraft,
  TransactionType,
} from '../../../../core/models/ledger.models';
import { AmountInput } from '../../../../shared/directives/amount-input';
import { LedgerStore } from '../../../../core/state/ledger.store';
import { daysInMonth, monthKeyOf, monthLabel, todayIso } from '../../../../shared/utils/date.utils';
import {
  categoryKey,
  categoryOptions,
  splitCategoryKey,
} from '../../../../shared/utils/category-options';
import { RecentCategories } from '../../recent-categories.service';
import { EditorTarget, TransactionEditor } from '../../transaction-editor.service';

interface FormModel {
  type: TransactionType;
  date: string;
  amount: number | null;
  /** `group||category`, split again on save. */
  categoryKey: string;
  person: string;
  note: string;
}

@Component({
  selector: 'app-transaction-form-sheet',
  imports: [
    FormRoot,
    FormField,
    AmountInput,
    NgIcon,
    HlmSheetImports,
    HlmButtonImports,
    HlmFieldImports,
    HlmInputImports,
    HlmNativeSelectImports,
  ],
  providers: [provideIcons({ lucideTrash2 })],
  templateUrl: './transaction-form-sheet.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransactionFormSheet {
  protected readonly editor = inject(TransactionEditor);
  private readonly store = inject(LedgerStore);
  private readonly recent = inject(RecentCategories);
  private readonly config = inject(APP_CONFIG);
  protected readonly people = this.config.people;
  /** The grid layout keeps neither person nor note. */
  protected readonly storesDetails = this.store.storesDetails;
  /** The only month new transactions can go into, when the sheet has one (the `Общи` grid). */
  protected readonly writableMonthLabel = computed(() => {
    const month = this.store.writableMonth();
    return month ? monthLabel(month, this.config.locale) : null;
  });

  protected readonly target = this.editor.target;
  protected readonly isEdit = computed(() => this.target()?.mode === 'edit');
  /** Closed months are monthly totals from the year tabs: view only. */
  protected readonly isLocked = computed(() => {
    const target = this.target();
    return target?.mode === 'edit' && !!target.transaction.locked;
  });
  /** Delete needs a second tap; resets whenever another transaction opens. */
  protected readonly confirmingDelete = linkedSignal({
    source: this.target,
    computation: () => false,
  });

  /** Resets every time the sheet opens for a different transaction. */
  private readonly model = linkedSignal<EditorTarget | null, FormModel>({
    source: this.target,
    computation: (target) => {
      if (target?.mode === 'edit') {
        const { type, date, amount, person, note } = target.transaction;
        return { type, date, amount, categoryKey: categoryKey(target.transaction), person, note };
      }
      const prefill = target?.prefill;
      return {
        type: target?.type ?? 'expense',
        date: this.defaultDate(),
        amount: prefill?.amount ?? null,
        categoryKey:
          prefill?.group && prefill.category
            ? categoryKey({ group: prefill.group, category: prefill.category })
            : '',
        person: this.people[0] ?? '',
        note: prefill?.note ?? '',
      };
    },
  });

  protected readonly txForm = form(
    this.model,
    (path) => {
      required(path.date, { message: 'Избери дата' });
      required(path.categoryKey, { message: 'Избери категория' });
      required(path.amount, { message: 'Въведи сума' });
      min(path.amount, 0.01, { message: 'Трябва да е повече от 0' });
      validate(path.date, ({ value }) => {
        const month = this.store.writableMonth();
        return month && value() && monthKeyOf(value()) !== month
          ? { kind: 'month', message: `Таблицата е на ${this.writableMonthLabel()}` }
          : null;
      });
    },
    {
      submission: {
        action: async () => {
          this.save();
          return undefined;
        },
      },
    },
  );

  /**
   * Categories for the selected type, grouped like the sheet's `Категории` tab.
   * Also keeps the edited transaction's own category, even if it is no longer listed.
   */
  protected readonly categoryGroups = computed(() => {
    const type = this.model().type;
    const target = this.target();
    const extra =
      target?.mode === 'edit' && target.transaction.type === type ? target.transaction : null;
    return categoryOptions(this.store.categories(), type, extra);
  });

  /** One-tap buttons for the categories used last. Pointless when there are only a few. */
  protected readonly recentCategories = computed(() => {
    const options = this.categoryGroups().flatMap((g) => g.options);
    if (this.isEdit() || options.length <= 5) return [];
    return this.recent
      .list(this.model().type)
      .map((key) => ({ key, name: options.find((o) => o.key === key)?.name ?? key }));
  });

  protected setType(type: TransactionType): void {
    if (type === this.model().type) return;
    this.txForm.type().value.set(type);
    this.txForm.categoryKey().value.set('');
  }

  protected onClosed(): void {
    this.editor.close();
  }

  protected remove(): void {
    const target = this.target();
    if (target?.mode !== 'edit') return;
    if (!this.confirmingDelete()) {
      this.confirmingDelete.set(true);
      return;
    }
    void this.store.remove(target.transaction.id);
    this.editor.close();
  }

  /** Today, or the nearest day of the month the sheet is on. */
  private defaultDate(): string {
    const today = todayIso();
    const month = this.store.writableMonth();
    if (!month || monthKeyOf(today) === month) return today;
    return month < monthKeyOf(today) ? `${month}-${daysInMonth(month)}` : `${month}-01`;
  }

  /** Writes are optimistic, so the sheet closes immediately. */
  private save(): void {
    if (this.isLocked()) return;
    const target = this.target();
    const { categoryKey: key, ...value } = this.model();
    this.recent.use(key);
    const { group, category } = splitCategoryKey(key);
    const draft: TransactionDraft = {
      ...value,
      amount: Math.round((value.amount ?? 0) * 100) / 100,
      group,
      category,
      note: value.note.trim(),
    };

    if (target?.mode === 'edit') {
      void this.store.update({ ...target.transaction, ...draft });
    } else {
      void this.store.add(draft);
    }
    this.editor.close();
  }
}
