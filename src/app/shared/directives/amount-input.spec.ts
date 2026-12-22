import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { form, FormField, required } from '@angular/forms/signals';
import { describe, expect, it } from 'vitest';
import { parseAmountInput } from '../utils/amount-input';
import { AmountInput } from './amount-input';

describe('parseAmountInput', () => {
  it('reads commas, dots and thousands', () => {
    const cases: [string, number | null][] = [
      ['12,50', 12.5],
      ['12.50', 12.5],
      ['12,', 12],
      [',5', 0.5],
      ['1234', 1234],
      ['1 234,56', 1234.56],
      ['1.234,56', 1234.56],
      ['1,234.56', 1234.56],
      ['1.234.567,8', 1234567.8],
      ['12,50 €', 12.5],
      ['', null],
    ];
    for (const [text, value] of cases) expect(parseAmountInput(text), text).toEqual({ value });
  });

  it('refuses what it would have to guess', () => {
    for (const text of ['1,234', '1.234', '12,3,4', 'abc', '-5', ',', '1e5']) {
      expect(parseAmountInput(text), text).toHaveProperty('error');
    }
  });
});

@Component({
  imports: [FormField, AmountInput],
  template: `<input appAmount [formField]="f.amount" />`,
})
class Host {
  readonly model = signal<{ amount: number | null }>({ amount: 6.37 });
  readonly f = form(this.model, (path) => required(path.amount));
}

describe('AmountInput in a form', () => {
  it('keeps what is typed, updates the number and blocks bad text', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const input: HTMLInputElement = fixture.nativeElement.querySelector('input');
    const type = async (text: string) => {
      input.value = text;
      input.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    };
    const { model, f } = fixture.componentInstance;
    expect(input.value).toBe('6,37');

    await type('12,');
    expect(input.value).toBe('12,');
    await type('12,50');
    expect(input.value).toBe('12,50');
    expect(model().amount).toBe(12.5);
    expect(f().valid()).toBe(true);

    await type('1,234');
    expect(f().valid()).toBe(false);
    expect(f.amount().errors()[0].message).toContain('2 цифри');

    model.set({ amount: null });
    await fixture.whenStable();
    expect(input.value).toBe('');
  });
});
