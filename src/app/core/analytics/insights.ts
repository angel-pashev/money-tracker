import { Category, Transaction } from '../models/ledger.models';
import { daysInMonth, lastMonths, monthKeyOf } from '../../shared/utils/date.utils';
import { inMonth, monthTotals, savingsRate, spendingByGroup } from './ledger-analytics';

export type InsightLevel = 'warning' | 'info' | 'success';

export interface Insight {
  level: InsightLevel;
  title: string;
  description: string;
}

type Money = (amount: number) => string;

/** How far through `month` we are on `today` (1 for past months). */
export function monthProgress(month: string, today: string): number {
  if (monthKeyOf(today) > month) return 1;
  if (monthKeyOf(today) < month) return 0;
  return Number(today.slice(8, 10)) / daysInMonth(month);
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Month-end estimate for a category group: spent so far plus what was usually spent after this
 * day of the month in previous months. Unlike a straight-line projection this handles
 * fixed costs paid early in the month (rent, subscriptions). Null without history, or when
 * it's only monthly totals (closed months of the grid layout), which don't say what came when.
 */
export function projectMonthEnd(
  transactions: Transaction[],
  group: string,
  spentSoFar: number,
  month: string,
  today: string,
  historyMonths = 3,
): number | null {
  const day = today.slice(8, 10);
  const expenses = transactions.filter((t) => t.type === 'expense');
  const history = lastMonths(month, historyMonths + 1)
    .slice(0, -1)
    .filter((m) => inMonth(transactions, m).length > 0);
  if (!history.length || history.some((m) => inMonth(transactions, m).some((t) => t.locked))) {
    return null;
  }

  const usuallyStillToCome =
    history
      .flatMap((m) => inMonth(expenses, m))
      .filter((t) => t.group === group && t.date.slice(8, 10) > day)
      .reduce((total, t) => total + t.amount, 0) / history.length;
  return spentSoFar + usuallyStillToCome;
}

/**
 * Rule-based warnings and suggestions for one month. Deliberately simple and explainable;
 * every rule says why it fired.
 */
export function buildInsights(
  transactions: Transaction[],
  categories: Category[],
  month: string,
  today: string,
  money: Money,
): Insight[] {
  const insights: Insight[] = [];
  const progress = monthProgress(month, today);
  const isCurrentMonth = progress > 0 && progress < 1;

  for (const c of spendingByGroup(transactions, categories, month)) {
    // 1. Budgets: over budget, or on pace to go over.
    if (c.budget && c.spent > c.budget) {
      insights.push({
        level: 'warning',
        title: `${c.group}: над бюджета`,
        description: `Похарчени ${money(c.spent)} от ${money(c.budget)} (${money(c.spent - c.budget)} отгоре).`,
      });
      continue;
    }
    if (c.budget && isCurrentMonth) {
      const projected = projectMonthEnd(transactions, c.group, c.spent, month, today);
      if (projected !== null && projected > c.budget * 1.05) {
        insights.push({
          level: 'warning',
          title: `${c.group}: вероятно ще надхвърли бюджета`,
          description: `Досега ${money(c.spent)}. По предишните месеци ще стигне около ${money(projected)} при бюджет ${money(c.budget)}.`,
        });
        continue;
      }
      // Without daily history: most of the budget is gone early, and it isn't just a group
      // that always costs about this much (rent).
      const unusual = c.spent > c.average || c.average > c.budget;
      if (
        projected === null &&
        unusual &&
        c.spent >= c.budget * 0.8 &&
        c.spent / c.budget > progress
      ) {
        insights.push({
          level: 'warning',
          title: `${c.group}: близо до бюджета`,
          description: `Похарчени ${money(c.spent)} от ${money(c.budget)}. Остават ${money(c.budget - c.spent)} до края на месеца.`,
        });
        continue;
      }
    }

    // 2. Unusual month for a group compared to its recent average (works without budgets).
    if (c.average > 50 && c.spent > c.average * 1.5) {
      insights.push({
        level: 'info',
        title: `${c.group}: повече от обичайното`,
        description: `${money(c.spent)} този месец при средно ${money(c.average)} за последните 3 месеца.`,
      });
    }
  }

  // 3. Unusually large single expenses (3x the category's median, with enough history).
  const lookback = new Set(lastMonths(month, 6));
  const expenses = transactions.filter(
    (t) => t.type === 'expense' && lookback.has(monthKeyOf(t.date)),
  );
  for (const t of inMonth(expenses, month)) {
    // Imported history is monthly totals per category, not individual expenses: not comparable.
    const peers = expenses.filter(
      (p) =>
        p.group === t.group &&
        p.category === t.category &&
        p.id !== t.id &&
        p.createdBy !== 'import' &&
        !p.locked,
    );
    if (peers.length >= 5 && t.amount > 3 * median(peers.map((p) => p.amount)) && t.amount > 50) {
      insights.push({
        level: 'info',
        title: `Голям разход: ${t.category}`,
        description: `${money(t.amount)}${t.note ? ` (${t.note})` : ''} на ${t.date}, около ${Math.round(t.amount / median(peers.map((p) => p.amount)))} пъти над обичайното.`,
      });
    }
  }

  // 4. Overall balance for the month.
  const totals = monthTotals(transactions, month);
  const rate = savingsRate(totals);
  if (totals.expenses > totals.income && totals.income > 0 && !isCurrentMonth) {
    insights.push({
      level: 'warning',
      title: 'Похарчено повече от изкараното',
      description: `Разходите са с ${money(totals.expenses - totals.income)} повече от приходите.`,
    });
  } else if (rate !== null && rate >= 0.2 && !isCurrentMonth) {
    insights.push({
      level: 'success',
      title: `Спестихте ${Math.round(rate * 100)}% от приходите`,
      description: `Остават ${money(totals.net)}. Над 20% е отлично.`,
    });
  }

  const order: Record<InsightLevel, number> = { warning: 0, info: 1, success: 2 };
  return insights.sort((a, b) => order[a.level] - order[b.level]);
}
