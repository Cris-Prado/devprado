import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { AuthService } from '../../core/services/auth';
import { Kanban } from './kanban';
describe('Kanban persistence', () => {
  const task = { id: 1, titulo: 'Entrega', descricao: 'Revisar', prioridade: 'Alta' };
  const create = () => TestBed.runInInjectionContext(() => new Kanban());
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [{ provide: AuthService, useValue: { user: () => ({ id: 'test' }) } }] });
    localStorage.setItem('devprado-tarefas:test', JSON.stringify([task]));
  });
  afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); });
  it('places existing tasks in pending and restores moves', () => {
    const page = create();
    expect(page.columns()[0].tasks).toEqual([task]);
    page.move(1, 'progress');
    expect(create().columns()[1].tasks).toEqual([task]);
    expect(JSON.parse(localStorage.getItem('devprado-tarefas:test')!)).toEqual([task]);
  });
  it('persists custom columns and their cards', () => {
    const page = create(); page.newColumn = 'Review'; page.addColumn();
    page.move(1, page.board().columns[3].id);
    const reopened = create();
    expect(reopened.columns()[3].name).toBe('Review');
    expect(reopened.columns()[3].tasks).toEqual([task]);
  });
  it('rejects blank and duplicate columns', () => {
    const page = create(); page.newColumn = ' '; page.addColumn();
    page.newColumn = ' pendente '; page.addColumn();
    expect(page.board().columns).toHaveLength(3);
  });
  it('keeps the board unchanged when saving fails', () => {
    const page = create();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error(); });
    page.move(1, 'done');
    expect(page.columnFor(1)).toBe('pending'); expect(page.error()).toBeTruthy();
  });
  it('does not overwrite malformed saved data', () => {
    localStorage.setItem('devprado-kanban:test', '{broken');
    const page = create(); page.newColumn = 'Review'; page.addColumn();
    expect(page.ready()).toBe(false);
    expect(localStorage.getItem('devprado-kanban:test')).toBe('{broken');
  });
});
