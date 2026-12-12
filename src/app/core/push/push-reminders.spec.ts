import { describe, expect, it } from 'vitest';
import { RecurringPayment } from '../recurring/recurring';
import { defaultDays, parseDays, reminderOptions } from './push-reminders';

const rent: RecurringPayment = {
  id: 'r1',
  name: 'Наем',
  type: 'expense',
  group: 'Сметки',
  category: 'Наем+заем',
  amount: 650,
  day: 7,
};
const salary: RecurringPayment = { ...rent, id: 'r2', name: 'Заплата', type: 'income', day: 10 };
const money = (v: number) => `${v} €`;

describe('push reminders', () => {
  it('reminds 4 days before and on the day', () => {
    expect(defaultDays(7)).toEqual([3, 7]);
    expect(defaultDays(2)).toEqual([1, 2]);
    expect(defaultDays(1)).toEqual([1]);
  });

  it('parses day lists', () => {
    expect(parseDays('7, 3 ,3; 40 x 10')).toEqual([3, 7, 10]);
    expect(parseDays('')).toEqual([]);
  });

  it('builds one reminder per repeating expense, plus close the month', () => {
    const options = reminderOptions([salary, rent], {}, money, true);
    expect(options.map((o) => [o.id, o.days, o.enabled])).toEqual([
      ['recurring:r1', [3, 7], true],
      ['close-month', [1], true],
    ]);
    expect(options[0].body).toContain('650 €');
    expect(options[0].url).toBe('/dashboard?pay=r1');
    expect(options[1].url).toBe('/close-month');
  });

  it('applies what the user changed', () => {
    const options = reminderOptions(
      [rent],
      {
        'recurring:r1': { enabled: false, days: [1, 5] },
        'close-month': { enabled: true, days: [] },
      },
      money,
      true,
    );
    expect(options.map((o) => [o.days, o.enabled])).toEqual([
      [[1, 5], false],
      [[1], true],
    ]);
  });
});
