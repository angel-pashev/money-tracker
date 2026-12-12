import { effect, inject, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { RecurringStore } from '../../core/recurring/recurring.store';
import { LedgerStore } from '../../core/state/ledger.store';
import { TransactionEditor } from '../../features/transactions/transaction-editor.service';

/**
 * Links that open the add form straight away:
 * - `?add` or `?add=income`: empty form (the Home Screen shortcut "Добави").
 * - `?pay=<id>`: filled in from that repeating payment (tapping a reminder notification).
 * The parameter is removed afterwards, so going back doesn't open the form again.
 * Call from the shell's constructor.
 */
export function openAddFormFromLinks(): void {
  const params = toSignal(inject(ActivatedRoute).queryParamMap);
  const router = inject(Router);
  const store = inject(LedgerStore);
  const recurring = inject(RecurringStore);
  const editor = inject(TransactionEditor);

  effect(() => {
    const query = params();
    const add = query?.get('add');
    const pay = query?.get('pay');
    if (add === null && pay === null) return;
    // Wait for the categories, so the prefilled one shows up in the list.
    if (store.status() !== 'ready') return;
    if (pay && !recurring.loaded()) {
      void recurring.load();
      return;
    }

    untracked(() => {
      const item = pay ? recurring.items().find((i) => i.id === pay) : undefined;
      if (item) {
        const { type, amount, group, category, name } = item;
        editor.create(type, { amount, group, category, note: name });
      } else {
        editor.create(add === 'income' ? 'income' : 'expense');
      }
      void router.navigate([], {
        queryParams: { add: null, pay: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    });
  });
}
