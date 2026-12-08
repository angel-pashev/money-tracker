import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/auth/auth.guards';

export const routes: Routes = [
  {
    path: 'login',
    canMatch: [guestGuard],
    title: 'Sign in · Money Tracker',
    loadComponent: () => import('./features/auth/login-page/login-page'),
  },
  {
    path: '',
    canMatch: [authGuard],
    loadComponent: () => import('./layout/shell/shell').then((m) => m.Shell),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      {
        path: 'dashboard',
        title: 'Dashboard · Money Tracker',
        loadComponent: () => import('./features/dashboard/dashboard-page/dashboard-page'),
      },
      {
        path: 'transactions',
        title: 'Transactions · Money Tracker',
        loadComponent: () => import('./features/transactions/transactions-page/transactions-page'),
      },
      {
        path: 'settings',
        title: 'Settings · Money Tracker',
        loadComponent: () => import('./features/settings/settings-page/settings-page'),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
