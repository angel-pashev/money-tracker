import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/auth/auth.guards';

export const routes: Routes = [
  {
    path: 'login',
    canMatch: [guestGuard],
    title: 'Вход · Money Tracker',
    loadComponent: () => import('./features/auth/login-page/login-page'),
  },
  {
    path: 'connect',
    canMatch: [authGuard],
    title: 'Таблица · Money Tracker',
    loadComponent: () => import('./features/connect/connect-page'),
  },
  {
    path: '',
    canMatch: [authGuard],
    loadComponent: () => import('./layout/shell/shell').then((m) => m.Shell),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      {
        path: 'dashboard',
        title: 'Преглед · Money Tracker',
        loadComponent: () => import('./features/dashboard/dashboard-page/dashboard-page'),
      },
      {
        path: 'transactions',
        title: 'Разходи · Money Tracker',
        loadComponent: () => import('./features/transactions/transactions-page/transactions-page'),
      },
      {
        path: 'year',
        title: 'Година · Money Tracker',
        loadComponent: () => import('./features/year/year-page'),
      },
      {
        path: 'recurring',
        title: 'Повтарящи · Money Tracker',
        loadComponent: () => import('./features/recurring/recurring-page'),
      },
      {
        path: 'subscriptions',
        title: 'Абонаменти · Money Tracker',
        loadComponent: () => import('./features/subscriptions/subscriptions-page'),
      },
      {
        path: 'business',
        title: 'Бизнес · Money Tracker',
        loadComponent: () => import('./features/business/business-page'),
      },
      {
        path: 'budgets',
        title: 'Бюджети · Money Tracker',
        loadComponent: () => import('./features/budgets/budgets-page'),
      },
      {
        path: 'close-month',
        title: 'Приключване · Money Tracker',
        loadComponent: () => import('./features/close-month/close-month-page'),
      },
      {
        path: 'settings',
        title: 'Настройки · Money Tracker',
        loadComponent: () => import('./features/settings/settings-page/settings-page'),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
