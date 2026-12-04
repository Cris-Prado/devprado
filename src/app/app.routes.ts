import { Routes } from '@angular/router';
import { Login } from './pages/login/login';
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
    component: Login
  },
  {
    path: 'register',
    title: 'Criar conta | DevPrado',
    component: Register
  },
  {
    path: '',
    component: MainLayout,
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
