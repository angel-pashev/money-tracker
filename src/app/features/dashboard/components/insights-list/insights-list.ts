import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCircleCheck, lucideInfo, lucideTriangleAlert } from '@ng-icons/lucide';
import { HlmAlertImports } from '@spartan-ng/helm/alert';
import { Insight } from '../../../../core/analytics/insights';

@Component({
  selector: 'app-insights-list',
  imports: [HlmAlertImports, NgIcon],
  providers: [provideIcons({ lucideTriangleAlert, lucideInfo, lucideCircleCheck })],
  templateUrl: './insights-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InsightsList {
  readonly insights = input.required<Insight[]>();

  protected readonly icons = {
    warning: 'lucideTriangleAlert',
    info: 'lucideInfo',
    success: 'lucideCircleCheck',
  } as const;
}
