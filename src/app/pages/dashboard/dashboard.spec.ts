import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { AuthService } from '../../core/services/auth';
import { Dashboard } from './dashboard';

describe('Dashboard', () => {
  const tasksKey = 'devprado-tarefas:dashboard-test';
  const boardKey = 'devprado-kanban:dashboard-test';
  beforeEach(async () => {
    localStorage.removeItem(tasksKey);
    localStorage.removeItem(boardKey);
    await TestBed.configureTestingModule({
      imports: [Dashboard],
      providers: [{ provide: AuthService, useValue: { user: signal({ id: 'dashboard-test' }) } }],
    }).compileComponents();
  });
  afterEach(() => { localStorage.removeItem(tasksKey); localStorage.removeItem(boardKey); });
  it('shows zero for an empty account', () => {
    const component = TestBed.createComponent(Dashboard).componentInstance;
    expect(component.total()).toBe(0);
    expect(component.error()).toBe('');
  });
  it('counts each task once using Kanban positions, including custom columns', () => {
    localStorage.setItem(tasksKey, JSON.stringify([1, 2, 3, 4, 5, 6].map(id => ({ id }))));
    localStorage.setItem(boardKey, JSON.stringify({
      columns: [{ id: 'pending', name: 'Pendente' }, { id: 'progress', name: 'Em andamento' },
        { id: 'done', name: 'Concluído' }, { id: 'late-custom', name: 'Atrasadas' },
        { id: 'analysis', name: 'Em análise' }, { id: 'custom', name: 'Revisão' }],
      positions: { 2: 'progress', 3: 'done', 4: 'late-custom', 5: 'analysis', 6: 'custom', 99: 'done' },
    }));
    const component = TestBed.createComponent(Dashboard).componentInstance;
    expect(component.counts()).toEqual({ pending: 1, progress: 2, done: 1, late: 1, other: 1 });
    expect(component.total()).toBe(6);
  });
  it('refreshes saved tasks and reports corrupted data', () => {
    const component = TestBed.createComponent(Dashboard).componentInstance;
    localStorage.setItem(tasksKey, JSON.stringify([{ id: 1 }]));
    component.load();
    expect(component.counts().pending).toBe(1);
    localStorage.setItem(boardKey, 'invalid');
    component.load();
    expect(component.error()).not.toBe('');
  });
});
