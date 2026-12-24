import { Category, LedgerData, Transaction } from '../../models/ledger.models';
import {
  addMonths,
  currentMonthKey,
  daysInMonth,
  todayIso,
} from '../../../shared/utils/date.utils';

/** A trimmed-down version of the real `Категории` tab. */
const CATEGORIES: Category[] = [
  { group: 'Приходи', name: 'Заплати', type: 'income', monthlyBudget: null },
  { group: 'Приходи', name: 'Бонуси', type: 'income', monthlyBudget: null },
  { group: 'Необходими разходи', name: 'Супермаркет', type: 'expense', monthlyBudget: 450 },
  { group: 'Необходими разходи', name: 'Ресторант', type: 'expense', monthlyBudget: null },
  { group: 'Необходими разходи', name: 'Поръчка за вкъщи', type: 'expense', monthlyBudget: 100 },
  { group: 'Сметки', name: 'Наем+заем', type: 'expense', monthlyBudget: null },
  { group: 'Сметки', name: 'Ток', type: 'expense', monthlyBudget: null },
  { group: 'Сметки', name: 'Интернет', type: 'expense', monthlyBudget: null },
  { group: 'Кола', name: 'Бензин', type: 'expense', monthlyBudget: 120 },
  { group: 'Медицински', name: 'Лекарства, добавки', type: 'expense', monthlyBudget: null },
  { group: 'Абонаменти', name: 'Абонаменти', type: 'expense', monthlyBudget: 45 },
  { group: 'Бизнес', name: 'Бизнес', type: 'expense', monthlyBudget: null },
  { group: 'Дрехи', name: 'Дрехи', type: 'expense', monthlyBudget: 200 },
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
    group: string,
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
      group,
      category,
      person: ['Общи', 'Ангел', 'Деси'][Math.floor(rand() * 3)],
      note,
      createdAt: `${date}T12:00:00.000Z`,
      createdBy: 'demo@example.com',
    });
  };

  const food = 'Необходими разходи';
  for (let back = 5; back >= 0; back--) {
    const month = addMonths(currentMonthKey(), -back);
    const day = (d: number) =>
      `${month}-${String(Math.min(d, daysInMonth(month))).padStart(2, '0')}`;

    push(day(1), 'income', 'Приходи', 'Заплати', 2650, 'Заплата А');
    push(day(1), 'income', 'Приходи', 'Заплати', 2380, 'Заплата Б');
    if (rand() > 0.6) push(day(18), 'income', 'Приходи', 'Бонуси', 150 + rand() * 250);
    push(day(2), 'expense', 'Сметки', 'Наем+заем', 1100);
    push(day(5), 'expense', 'Сметки', 'Ток', 70 + rand() * 50);
    push(day(6), 'expense', 'Сметки', 'Интернет', 25);
    push(day(7), 'expense', 'Абонаменти', 'Абонаменти', 17.99, 'Netflix');
    push(day(9), 'expense', 'Бизнес', 'Бизнес', 22.8 + (back % 3) * 15, 'Хостинг');
    push(day(12), 'expense', 'Абонаменти', 'Абонаменти', 9.99, 'iCloud');

    for (let week = 0; week < 5; week++) {
      push(day(3 + week * 7), 'expense', food, 'Супермаркет', 60 + rand() * 55);
      if (rand() > 0.3) push(day(5 + week * 7), 'expense', food, 'Ресторант', 18 + rand() * 45);
      if (rand() > 0.6)
        push(day(6 + week * 7), 'expense', food, 'Поръчка за вкъщи', 15 + rand() * 20);
      if (rand() > 0.5) push(day(4 + week * 6), 'expense', 'Кола', 'Бензин', 25 + rand() * 20);
    }
    if (rand() > 0.4) push(day(20), 'expense', 'Дрехи', 'Дрехи', 40 + rand() * 160);
    if (rand() > 0.7)
      push(day(23), 'expense', 'Медицински', 'Лекарства, добавки', 15 + rand() * 40);
  }

  // A couple of things for the insights to pick up in the current month.
  const month = currentMonthKey();
  push(`${month}-01`, 'expense', food, 'Ресторант', 96, 'Годишнина');
  push(`${month}-02`, 'expense', 'Дрехи', 'Дрехи', 389, 'Зимно яке');

  return { transactions, categories: CATEGORIES };
}
