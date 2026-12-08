import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { HLM_CHART_THEME, HlmChartImports, hlmChartTooltip } from '@spartan-ng/helm/chart';
import { barY, colorLegend, defineChart, group } from '@tanstack/charts';
import { scaleBand } from '@tanstack/charts/scales/band';
import { scaleLinear } from '@tanstack/charts/scales/linear';
import { MonthTotals } from '../../../../core/analytics/ledger-analytics';
import { APP_CONFIG } from '../../../../core/config/app-config';
import { monthLabel } from '../../../../shared/utils/date.utils';

interface Bar {
  id: string;
  month: string;
  series: 'Income' | 'Expenses';
  amount: number;
}

/** Income vs expenses per month, as grouped bars. */
@Component({
  selector: 'app-cashflow-chart',
  imports: [HlmChartImports],
  templateUrl: './cashflow-chart.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CashflowChart {
  private readonly config = inject(APP_CONFIG);
  private readonly compact = new Intl.NumberFormat(this.config.locale, {
    notation: 'compact',
    style: 'currency',
    currency: this.config.currency,
  });

  readonly months = input.required<MonthTotals[]>();

  protected readonly options = computed(() => {
    const bars: Bar[] = this.months().flatMap((m) => {
      const label = monthLabel(m.month, this.config.locale, 'short');
      return [
        { id: `${m.month}-in`, month: label, series: 'Income' as const, amount: m.income },
        { id: `${m.month}-out`, month: label, series: 'Expenses' as const, amount: m.expenses },
      ];
    });

    return {
      ariaLabel: 'Income and expenses per month',
      height: 260,
      definition: defineChart({
        theme: HLM_CHART_THEME,
        tooltip: hlmChartTooltip<Bar, string, number>(),
        marks: [
          barY(bars, {
            x: 'month',
            y: 'amount',
            z: 'series',
            color: 'series',
            layout: group({ padding: 0.1 }),
            inset: 1,
          }),
        ],
        scales: {
          x: { scale: () => scaleBand<string>().padding(0.25) },
          y: {
            scale: scaleLinear,
            nice: true,
            grid: true,
            axis: { ticks: { format: (value: number) => this.compact.format(value) } },
          },
        },
        color: {
          domain: ['Income', 'Expenses'],
          range: ['var(--chart-2)', 'var(--chart-1)'],
          legend: colorLegend({ placement: 'bottom' }),
        },
      }),
    };
  });
}
