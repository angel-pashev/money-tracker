import { Category, LedgerData, Transaction } from '../../models/ledger.models';
import {
  addMonths,
  currentMonthKey,
  daysInMonth,
  todayIso,
} from '../../../shared/utils/date.utils';

const CATEGORIES: Category[] = [
  { name: 'Salary', type: 'income', monthlyBudget: null },
  { name: 'Side income', type: 'income', monthlyBudget: null },
  { name: 'Rent', type: 'expense', monthlyBudget: 1100 },
  { name: 'Groceries', type: 'expense', monthlyBudget: 450 },
  { name: 'Utilities', type: 'expense', monthlyBudget: 160 },
  { name: 'Transport', type: 'expense', monthlyBudget: 120 },
  { name: 'Eating out', type: 'expense', monthlyBudget: 180 },
  { name: 'Subscriptions', type: 'expense', monthlyBudget: 45 },
  { name: 'Shopping', type: 'expense', monthlyBudget: 200 },
  { name: 'Health', type: 'expense', monthlyBudget: null },
];

/** Small deterministic PRNG so the demo looks the same on every machine. */
function random(seed: number): () => number {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

export function createDemoData(): LedgerData {
  const rand = random(42);
  const today = todayIso();
  const transactions: Transaction[] = [];
  let n = 0;

  const push = (
    date: string,
    type: Transaction['type'],
    category: string,
    amount: number,
    note = '',
  ) => {
    if (date > today) return;
    transactions.push({
      id: `demo-${++n}`,
      date,
      type,
      amount: Math.round(amount * 100) / 100,
      category,
      person: ['Shared', 'Angel', 'Partner'][Math.floor(rand() * 3)],
      note,
      createdAt: `${date}T12:00:00.000Z`,
      createdBy: 'demo@example.com',
    });
  };

  for (let back = 5; back >= 0; back--) {
    const month = addMonths(currentMonthKey(), -back);
    const day = (d: number) =>
      `${month}-${String(Math.min(d, daysInMonth(month))).padStart(2, '0')}`;

    push(day(1), 'income', 'Salary', 2650, 'Salary A');
    push(day(1), 'income', 'Salary', 2380, 'Salary B');
    if (rand() > 0.6) push(day(18), 'income', 'Side income', 150 + rand() * 250, 'Freelance');
    push(day(2), 'expense', 'Rent', 1100, 'Rent');
    push(day(5), 'expense', 'Utilities', 110 + rand() * 60, 'Electricity + water');
    push(day(7), 'expense', 'Subscriptions', 17.99, 'Streaming');
    push(day(7), 'expense', 'Subscriptions', 11.99, 'Music');
    push(day(12), 'expense', 'Subscriptions', 9.99, 'Cloud storage');

    for (let week = 0; week < 5; week++) {
      push(day(3 + week * 7), 'expense', 'Groceries', 60 + rand() * 55, 'Supermarket');
      if (rand() > 0.3) push(day(5 + week * 7), 'expense', 'Eating out', 18 + rand() * 45);
      if (rand() > 0.5) push(day(4 + week * 6), 'expense', 'Transport', 25 + rand() * 20, 'Fuel');
    }
    if (rand() > 0.4) push(day(20), 'expense', 'Shopping', 40 + rand() * 160);
    if (rand() > 0.7) push(day(23), 'expense', 'Health', 30 + rand() * 70, 'Pharmacy');
  }

  // A couple of things for the insights to pick up in the current month.
  const month = currentMonthKey();
  push(`${month}-01`, 'expense', 'Eating out', 96, 'Anniversary dinner');
  push(`${month}-02`, 'expense', 'Shopping', 389, 'New vacuum cleaner');

  return { transactions, categories: CATEGORIES };
}
