import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { HLM_CHART_THEME, HlmChartImports, hlmChartTooltip } from '@spartan-ng/helm/chart';
import { areaY, defineChart, lineY } from '@tanstack/charts';
import { scaleLinear } from '@tanstack/charts/scales/linear';
import { scalePoint } from '@tanstack/charts/scales/point';
import { SavingsPoint } from '../../../../core/analytics/year-analytics';
import { APP_CONFIG } from '../../../../core/config/app-config';

/** Running total of savings since the first month with data. */
@Component({
  selector: 'app-savings-chart',
  imports: [HlmChartImports],
  templateUrl: './savings-chart.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SavingsChart {
  private readonly config = inject(APP_CONFIG);
  private readonly compact = new Intl.NumberFormat(this.config.locale, {
    notation: 'compact',
    style: 'currency',
    currency: this.config.currency,
  });

  readonly points = input.required<SavingsPoint[]>();

  protected readonly options = computed(() => {
    const points = this.points();
    // One axis label per year, on its January (or the first month shown).
    const yearStarts = points
      .filter((p, i) => i === 0 || p.month.endsWith('-01'))
      .map((p) => p.month);

    return {
      ariaLabel: 'Натрупани спестявания по месеци',
      height: 240,
      definition: defineChart({
        theme: HLM_CHART_THEME,
        tooltip: hlmChartTooltip<SavingsPoint, string, number>(),
        marks: [
          areaY(points, {
            x: 'month',
            y: 'cumulative',
            fill: 'var(--chart-2)',
            fillOpacity: 0.15,
          }),
          lineY(points, { x: 'month', y: 'cumulative', stroke: 'var(--chart-2)', strokeWidth: 2 }),
        ],
        scales: {
          x: {
            scale: () => scalePoint<string>(),
            axis: { ticks: { values: yearStarts, format: (month: string) => month.slice(0, 4) } },
          },
          y: {
            scale: scaleLinear,
            nice: true,
            grid: true,
            axis: { ticks: { format: (value: number) => this.compact.format(value) } },
          },
        },
      }),
    };
  });
}
