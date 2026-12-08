import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import { form, FormField, FormRoot, min, required } from '@angular/forms/signals';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideTrash2 } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { HlmSheetImports } from '@spartan-ng/helm/sheet';
import { APP_CONFIG } from '../../../../core/config/app-config';
import { TransactionDraft, TransactionType } from '../../../../core/models/ledger.models';
import { LedgerStore } from '../../../../core/state/ledger.store';
import { todayIso } from '../../../../shared/utils/date.utils';
import { EditorTarget, TransactionEditor } from '../../transaction-editor.service';

interface FormModel {
  type: TransactionType;
  date: string;
  amount: number | null;
  category: string;
  person: string;
  note: string;
}

@Component({
  selector: 'app-transaction-form-sheet',
  imports: [
    FormRoot,
    FormField,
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
  protected readonly people = inject(APP_CONFIG).people;

  protected readonly target = this.editor.target;
  protected readonly isEdit = computed(() => this.target()?.mode === 'edit');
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
        const { type, date, amount, category, person, note } = target.transaction;
        return { type, date, amount, category, person, note };
      }
      return {
        type: target?.type ?? 'expense',
        date: todayIso(),
        amount: null,
        category: '',
        person: this.people[0] ?? '',
        note: '',
      };
    },
  });

  protected readonly txForm = form(
    this.model,
    (path) => {
      required(path.date, { message: 'Pick a date' });
      required(path.category, { message: 'Pick or type a category' });
      required(path.amount, { message: 'Enter an amount' });
      min(path.amount, 0.01, { message: 'Must be more than 0' });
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

  /** Suggestions for the category field, matching the selected type. */
  protected readonly categorySuggestions = computed(() => {
    const type = this.model().type;
    const fromSheet = this.store
      .categories()
      .filter((c) => c.type === type)
      .map((c) => c.name);
    const used = this.store
      .transactions()
      .filter((t) => t.type === type)
      .map((t) => t.category);
    return [...new Set([...fromSheet, ...used])].sort((a, b) => a.localeCompare(b));
  });

  protected setType(type: TransactionType): void {
    this.txForm.type().value.set(type);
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

  /** Writes are optimistic, so the sheet closes immediately. */
  private save(): void {
    const target = this.target();
    const value = this.model();
    const draft: TransactionDraft = {
      ...value,
      amount: Math.round((value.amount ?? 0) * 100) / 100,
      category: value.category.trim(),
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
