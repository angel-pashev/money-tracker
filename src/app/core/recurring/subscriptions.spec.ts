import { describe, expect, it } from 'vitest';
import { Transaction } from '../models/ledger.models';
import { RecurringPayment } from './recurring';
import { isSubscription, subscriptionCategory, subscriptionsOverview } from './subscriptions';

const SUBS = 'Абонаменти';

function tx(date: string, amount: number, extra: Partial<Transaction> = {}): Transaction {
  return {
    id: `${date}-${amount}`,
    date,
    type: 'expense',
    amount,
    group: SUBS,
    category: SUBS,
    person: '',
    note: '',
    createdAt: '',
    createdBy: '',
    ...extra,
  };
}

function payment(name: string, amount: number, day: number, group = SUBS): RecurringPayment {
  return { id: name, name, type: 'expense', group, category: group, amount, day };
}

describe('subscriptions', () => {
  it('recognises the category by group or name', () => {
    expect(isSubscription({ group: 'Абонаменти ', category: '' })).toBe(true);
    expect(isSubscription({ group: 'Сметки', category: 'абонамент' })).toBe(true);
    expect(isSubscription({ group: 'Сметки', category: 'Интернет' })).toBe(false);
    expect(
      subscriptionCategory([
        { group: 'Кола', name: 'Бензин', type: 'expense', monthlyBudget: null },
      ]),
    ).toBeUndefined();
  });

  it('splits the month into named subscriptions and entries without a name', () => {
    const result = subscriptionsOverview(
      [
        tx('2026-12-12', 9.99),
        tx('2026-12-07', 17.99),
        tx('2026-12-07', 330, { group: 'Сметки', category: 'Наем' }),
      ],
      [payment('Netflix', 17.99, 7), payment('Spotify', 6, 20), payment('Наем', 330, 7, 'Сметки')],
      '2026-12',
      '2026-12-24',
    );
    expect(result.named.map((n) => `${n.item.name}:${n.status}`)).toEqual([
      'Netflix:added',
      'Spotify:due',
    ]);
    expect(result.namedTotal).toBeCloseTo(23.99);
    expect(result.unnamed.map((t) => t.amount)).toEqual([9.99]);
    expect(result.spent).toBeCloseTo(27.98);
  });

  it('leaves the second of two equal payments without a name', () => {
    const twice = [tx('2026-12-07', 5, { id: 'a' }), tx('2026-12-07', 5, { id: 'b' })];
    const result = subscriptionsOverview(twice, [payment('X', 5, 7)], '2026-12', '2026-12-24');
    expect(result.unnamed.map((t) => t.id)).toEqual(['b']);
  });

  it('averages the earlier months from the first with a subscription', () => {
    const result = subscriptionsOverview(
      [
        tx('2025-12-01', 500, { locked: true }), // older than 12 months
        tx('2026-09-01', 30, { locked: true }),
        tx('2026-11-01', 60, { locked: true }),
        tx('2026-12-03', 10),
      ],
      [],
      '2026-12',
      '2026-12-24',
    );
    expect(result.months).toHaveLength(12);
    expect(result.months[0].month).toBe('2026-01');
    expect(result.average).toBe(30); // 30, 0, 60
    expect(result.yearTotal).toBe(100);
  });

  it('has no average without history, and no unnamed entries in a closed month', () => {
    const result = subscriptionsOverview(
      [tx('2026-11-01', 60, { locked: true })],
      [],
      '2026-11',
      '2026-12-24',
    );
    expect(result.average).toBeNull();
    expect(result.unnamed).toEqual([]);
    expect(result.spent).toBe(60);
  });
});
