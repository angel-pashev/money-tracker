import { describe, expect, it } from 'vitest';
import { Category, Transaction } from '../models/ledger.models';
import { buildInsights, monthProgress } from './insights';
import { monthTotals, spendingByGroup } from './ledger-analytics';

let n = 0;
function tx(
  date: string,
  amount: number,
  category: string,
  type: Transaction['type'] = 'expense',
): Transaction {
  return {
    id: `t${++n}`,
    group: category,
    date,
    amount,
    category,
    type,
    person: '',
    note: '',
    createdAt: '',
    createdBy: '',
  };
}

const money = (v: number) => v.toFixed(0);
const categories: Category[] = [
  { group: 'Groceries', name: 'Groceries', type: 'expense', monthlyBudget: 400 },
];

describe('ledger analytics', () => {
  it('sums income and expenses per month', () => {
    const totals = monthTotals(
      [
        tx('2026-03-01', 1000, 'Salary', 'income'),
        tx('2026-03-02', 250, 'Rent'),
        tx('2026-04-01', 99, 'Rent'),
      ],
      '2026-03',
    );
    expect(totals).toEqual({ month: '2026-03', income: 1000, expenses: 250, net: 750 });
  });

  it('averages a category over previous months that have data', () => {
    const [groceries] = spendingByGroup(
      [
        tx('2026-01-10', 300, 'Groceries'),
        tx('2026-02-10', 500, 'Groceries'),
        tx('2026-03-10', 100, 'Groceries'),
      ],
      categories,
      '2026-03',
    );
    expect(groceries).toMatchObject({ spent: 100, budget: 400, average: 400 });
  });
});

describe('insights', () => {
  it('computes month progress', () => {
    expect(monthProgress('2026-03', '2026-04-02')).toBe(1);
    expect(monthProgress('2026-03', '2026-03-31')).toBe(1);
    expect(monthProgress('2026-04', '2026-04-15')).toBe(0.5);
  });

  it('warns when a category is over budget', () => {
    const insights = buildInsights(
      [tx('2026-03-10', 450, 'Groceries')],
      categories,
      '2026-03',
      '2026-04-01',
      money,
    );
    expect(insights[0]).toMatchObject({ level: 'warning', title: 'Groceries: над бюджета' });
  });

  it('warns when spending is ahead of previous months at the same point', () => {
    const history = [tx('2026-03-05', 100, 'Groceries'), tx('2026-03-20', 250, 'Groceries')];
    const insights = buildInsights(
      [...history, tx('2026-04-05', 200, 'Groceries')],
      categories,
      '2026-04',
      '2026-04-10',
      money,
    );
    // 200 so far + 250 usually still to come = 450 > 400 budget
    expect(insights.map((i) => i.title)).toContain('Groceries: вероятно ще надхвърли бюджета');
  });

  it('does not flag fixed costs paid early in the month', () => {
    const rent: Category[] = [
      { group: 'Rent', name: 'Rent', type: 'expense', monthlyBudget: 1000 },
    ];
    const insights = buildInsights(
      [tx('2026-03-02', 1000, 'Rent'), tx('2026-04-02', 1000, 'Rent')],
      rent,
      '2026-04',
      '2026-04-05',
      money,
    );
    expect(insights).toEqual([]);
  });

  it('warns near the budget when closed months are only totals, but not for rent', () => {
    const total = (month: string, amount: number, group: string) => ({
      ...tx(`${month}-01`, amount, group),
      locked: true,
    });
    const limits: Category[] = [
      ...categories,
      { group: 'Rent', name: 'Rent', type: 'expense', monthlyBudget: 1000 },
    ];
    const history = [total('2026-03', 350, 'Groceries'), total('2026-03', 1000, 'Rent')];
    const titles = (groceries: number, today: string) =>
      buildInsights(
        [...history, tx('2026-04-02', 1000, 'Rent'), tx('2026-04-05', groceries, 'Groceries')],
        limits,
        '2026-04',
        today,
        money,
      ).map((i) => i.title);
    expect(titles(360, '2026-04-10')).toEqual(['Groceries: близо до бюджета']);
    expect(titles(200, '2026-04-10')).toEqual([]);
    expect(titles(360, '2026-04-29')).toEqual([]);
  });

  it('flags a group that is well above its recent average, even without a budget', () => {
    const insights = buildInsights(
      [
        tx('2026-01-10', 100, 'Eating out'),
        tx('2026-02-10', 100, 'Eating out'),
        tx('2026-03-10', 100, 'Eating out'),
        tx('2026-04-10', 260, 'Eating out'),
      ],
      [],
      '2026-04',
      '2026-05-01',
      money,
    );
    expect(insights.map((i) => i.title)).toContain('Eating out: повече от обичайното');
  });

  it('sums budgets per group', () => {
    const cats: Category[] = [
      { group: 'Bills', name: 'Power', type: 'expense', monthlyBudget: 50 },
      { group: 'Bills', name: 'Water', type: 'expense', monthlyBudget: 20 },
    ];
    const power = { ...tx('2026-03-05', 80, 'Power'), group: 'Bills' };
    expect(spendingByGroup([power], cats, '2026-03')[0]).toMatchObject({
      group: 'Bills',
      spent: 80,
      budget: 70,
    });
  });

  it('praises a good savings rate for a finished month', () => {
    const insights = buildInsights(
      [tx('2026-03-01', 3000, 'Salary', 'income'), tx('2026-03-02', 1000, 'Rent')],
      [],
      '2026-03',
      '2026-04-10',
      money,
    );
    expect(insights).toEqual([
      expect.objectContaining({ level: 'success', title: 'Спестихте 67% от приходите' }),
    ]);
  });
});
