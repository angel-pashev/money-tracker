import { inject, Pipe, PipeTransform } from '@angular/core';
import { APP_CONFIG } from '../../core/config/app-config';

/** Formats with the household currency/locale from the app config. */
@Pipe({ name: 'money' })
export class MoneyPipe implements PipeTransform {
  private readonly config = inject(APP_CONFIG);
  private readonly format = createMoneyFormatter(this.config);
  private readonly whole = createMoneyFormatter(this.config, 0);

  /** `digits = 0` rounds to whole euros, for dense tables. */
  transform(value: number | null | undefined, digits?: 0): string {
    if (value === null || value === undefined) return '';
    return digits === 0 ? this.whole(value) : this.format(value);
  }
}

export function createMoneyFormatter(
  config: { locale: string; currency: string },
  maximumFractionDigits = 2,
) {
  const formatter = new Intl.NumberFormat(config.locale, {
    style: 'currency',
    currency: config.currency,
    minimumFractionDigits: Math.min(maximumFractionDigits, 2),
    maximumFractionDigits,
  });
  return (value: number) => formatter.format(value);
}
