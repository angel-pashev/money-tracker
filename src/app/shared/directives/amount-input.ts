import { Directive, model } from '@angular/core';
import { FormValueControl, transformedValue } from '@angular/forms/signals';
import { formatAmountInput, parseAmountInput } from '../utils/amount-input';

/**
 * A money field that takes both `12,50` and `12.50`. Works with `[formField]` or with
 * `[(value)]`. Not `type="number"`: which separator that accepts depends on the browser.
 */
@Directive({
  selector: 'input[appAmount]',
  exportAs: 'appAmount',
  host: {
    type: 'text',
    inputmode: 'decimal',
    autocomplete: 'off',
    '[value]': 'raw()',
    '(input)': 'raw.set($any($event.target).value)',
  },
})
export class AmountInput implements FormValueControl<number | null> {
  readonly value = model<number | null>(null);

  protected readonly raw = transformedValue<number | null, string>(this.value, {
    parse: (text) => {
      const result = parseAmountInput(text);
      return 'error' in result ? { error: { kind: 'amount', message: result.error } } : result;
    },
    format: formatAmountInput,
  });
  /** For use without `[formField]`, which reports these itself. */
  readonly parseErrors = this.raw.parseErrors;
}
