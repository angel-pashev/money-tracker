import { inject, Pipe, PipeTransform } from '@angular/core';
import { APP_CONFIG } from '../../core/config/app-config';

/** Formats with the household currency/locale from the app config. */
@Pipe({ name: 'money' })
export class MoneyPipe implements PipeTransform {
  private readonly format = createMoneyFormatter(inject(APP_CONFIG));

  transform(value: number | null | undefined): string {
    return value === null || value === undefined ? '' : this.format(value);
  }
}

export function createMoneyFormatter(config: { locale: string; currency: string }) {
  const formatter = new Intl.NumberFormat(config.locale, {
    style: 'currency',
    currency: config.currency,
    maximumFractionDigits: 2,
  });
  return (value: number) => formatter.format(value);
}
