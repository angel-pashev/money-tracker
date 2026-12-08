import { provideHttpClient, withFetch } from '@angular/common/http';
import {
  ApplicationConfig,
  inject,
  provideBrowserGlobalErrorListeners,
  isDevMode,
} from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { routes } from './app.routes';
import { APP_CONFIG, isDemoMode } from './core/config/app-config';
import { DemoLedgerRepository } from './core/data/demo/demo-ledger.repository';
import { LedgerRepository } from './core/data/ledger.repository';
import { GridLedgerRepository } from './core/data/grid/grid-ledger.repository';
import { SheetsLedgerRepository } from './core/data/sheets/sheets-ledger.repository';
import { provideServiceWorker } from '@angular/service-worker';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    provideHttpClient(withFetch()),
    // The one place that decides where data lives. Swap here when moving off Sheets.
    {
      provide: LedgerRepository,
      useFactory: () => {
        const config = inject(APP_CONFIG);
        if (isDemoMode(config)) return inject(DemoLedgerRepository);
        return config.sheetLayout === 'grid'
          ? inject(GridLedgerRepository)
          : inject(SheetsLedgerRepository);
      },
    },
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
  ],
};
