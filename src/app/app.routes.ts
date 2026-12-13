import { Routes } from '@angular/router';
import { authChildGuard } from './core/guards/auth-guard';

export const routes: Routes = [
  { path: '', pathMatch: 'full', loadComponent: () => import('./pages/home/home').then((m) => m.Home) },
  { path: 'login', loadComponent: () => import('./pages/login/login').then((m) => m.Login) },
  {
    path: 'register',
    loadComponent: () => import('./pages/register/register').then((m) => m.Register),
  },
  {
    path: 'auth/callback',
    loadComponent: () =>
      import('./features/auth/auth-callback/auth-callback').then((m) => m.AuthCallback),
  },
  {
    path: '',
    loadComponent: () => import('./layouts/main-layout/main-layout').then((m) => m.MainLayout),
    canActivateChild: [authChildGuard],
    children: [
      { path: 'perfil', loadComponent: () => import('./pages/perfil/perfil').then((m) => m.Perfil) },
      { path: 'configuracoes', loadComponent: () => import('./pages/configuracoes/configuracoes').then((m) => m.Configuracoes) },
      {
        path: 'tarefas',
        loadComponent: () => import('./pages/tarefas/tarefas').then((m) => m.Tarefas),
      },
      { path: 'kanban', loadComponent: () => import('./pages/kanban/kanban').then((m) => m.Kanban) },
      {
        path: 'dashboard',
        loadComponent: () => import('./pages/dashboard/dashboard').then((m) => m.Dashboard),
      },
      {
        path: 'anotacoes',
        loadComponent: () => import('./pages/anotacoes/anotacoes').then(m => m.Anotacoes),
        canDeactivate: [component => component.canLeave()],
      },
      { path: 'agenda', loadComponent: () => import('./pages/agenda/agenda').then((m) => m.Agenda) },
      {
        path: 'chamados',
        loadComponent: () => import('./pages/chamados/chamados').then((m) => m.Chamados),
      },
    ],
  },
  { path: '**', redirectTo: 'dashboard' },
];
