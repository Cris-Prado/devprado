import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { authChildGuard } from './core/guards/auth-guard';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'DevPrado | Portfólio e desenvolvimento web de Cristiano Prado',
    canActivate: [(route) => {
      const params = route.queryParamMap;
      if (!params.has('code') && !params.has('error')) return true;

      return inject(Router).createUrlTree(['/auth/callback'], {
        queryParams: route.queryParams,
      });
    }],
    loadComponent: () => import('./pages/home/home').then((module) => module.Home),
  },
  { path: 'login', title: 'Entrar | DevPrado', loadComponent: () => import('./pages/login/login').then((m) => m.Login) },
  {
    path: 'register', title: 'Criar conta | DevPrado',
    loadComponent: () => import('./pages/register/register').then((m) => m.Register),
  },
  {
    path: 'auth/callback', title: 'Autenticação | DevPrado',
    loadComponent: () =>
      import('./features/auth/auth-callback/auth-callback').then((m) => m.AuthCallback),
  },
  {
    path: '',
    loadComponent: () => import('./layouts/main-layout/main-layout').then((m) => m.MainLayout),
    canActivateChild: [authChildGuard],
    children: [
      {
        path: 'tarefas', title: 'Tarefas | DevPrado',
        loadComponent: () => import('./pages/tarefas/tarefas').then((m) => m.Tarefas),
      },
      { path: 'kanban', title: 'Kanban | DevPrado', loadComponent: () => import('./pages/kanban/kanban').then((m) => m.Kanban) },
      {
        path: 'dashboard', title: 'Dashboard | DevPrado',
        loadComponent: () => import('./pages/dashboard/dashboard').then((m) => m.Dashboard),
      },
      {
        path: 'chamados', title: 'Chamados | DevPrado',
        loadComponent: () => import('./pages/chamados/chamados').then((m) => m.Chamados),
      },
    ],
  },
  { path: '**', redirectTo: 'dashboard' },
];
