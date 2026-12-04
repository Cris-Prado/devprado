import { Routes } from '@angular/router';
import { authChildGuard } from './core/guards/auth-guard';
import { Register } from './pages/register/register';
import { MainLayout } from './layouts/main-layout/main-layout';
import { Dashboard } from './pages/dashboard/dashboard';

export const routes: Routes = [
  {
    path: '',
    title: 'DevPrado | Desenvolvimento Web por Cristiano Prado',
    loadComponent: () => import('./pages/home/home').then((module) => module.Home),
    pathMatch: 'full'
  },
  {
    path: 'login',
    title: 'Entrar | DevPrado',
    loadComponent: () => import('./pages/login/login').then((module) => module.Login),
  },
  {
    path: 'auth/callback',
    title: 'Autenticação | DevPrado',
    loadComponent: () => import('./features/auth/auth-callback/auth-callback').then((module) => module.AuthCallback),
  },
  {
    path: 'register',
    title: 'Criar conta | DevPrado',
    component: Register
  },
  {
    path: '',
    component: MainLayout,
    canActivateChild: [authChildGuard],
    children: [
      {
        path: '',
        pathMatch: 'full',
        redirectTo: 'dashboard',
      },
      {
        path: 'dashboard',
        title: 'Painel | DevPrado',
        component: Dashboard
      },
    ]
  }

];
