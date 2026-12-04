import { TestBed } from '@angular/core/testing';
import { NgForm } from '@angular/forms';
import { vi } from 'vitest';
import { AuthService } from '../../core/services/auth';
import { Tarefas } from './tarefas';

describe('Local task persistence', () => {
  const key = 'devprado-tarefas:test-user';
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [{ provide: AuthService, useValue: { user: () => ({ id: 'test-user' }) } }],
    });
  });
  afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); });
  const create = () => TestBed.runInInjectionContext(() => new Tarefas());
  const form = () => ({ invalid: false, resetForm: vi.fn() }) as unknown as NgForm;
  function fill(page: Tarefas) {
    page.titulo = 'Entrega'; page.descricao = 'Revisar'; page.dataInicio = '2026-11-18';
  }
  it('restores tasks after reopening and keeps IDs unique', () => {
    const page = create(); fill(page); page.adicionar(form());
    const reopened = create();
    expect(reopened.tarefas()).toEqual(page.tarefas());
    fill(reopened); reopened.adicionar(form());
    expect(new Set(reopened.tarefas().map(task => task.id)).size).toBe(2);
    expect(JSON.parse(localStorage.getItem(key)!)).toHaveLength(2);
  });
  it('handles malformed stored data without crashing', () => {
    localStorage.setItem(key, '{broken');
    const page = create();
    expect(page.tarefas()).toEqual([]);
    expect(page.storageError()).toBeTruthy();
  });
  it('keeps the form and list unchanged when storage fails', () => {
    const page = create(); fill(page); const taskForm = form();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Quota'); });
    page.adicionar(taskForm);
    expect(page.tarefas()).toEqual([]);
    expect(taskForm.resetForm).not.toHaveBeenCalled();
    expect(page.storageError()).toBeTruthy();
  });
  it('does not load tasks from another account', () => {
    localStorage.setItem('devprado-tarefas:other-user', '[]');
    expect(create().tarefas()).toEqual([]);
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('combines title, date and priority filters and clears them', () => {
    const page = create();
    page.tarefas.set([
      { id: 1, titulo: 'Revisão do site', descricao: 'A', dataInicio: '2026-11-18', prioridade: 'Alta' },
      { id: 2, titulo: 'Revisão do app', descricao: 'B', dataInicio: '2026-11-19', prioridade: 'Baixa' },
    ]);
    page.filtroTitulo.set(' REVISAO ');
    expect(page.tarefasFiltradas()).toHaveLength(2);
    page.filtroData.set('2026-11-18'); page.filtroPrioridade.set('Alta');
    expect(page.tarefasFiltradas().map(task => task.id)).toEqual([1]);
    page.filtroPrioridade.set('Baixa'); expect(page.tarefasFiltradas()).toEqual([]);
    page.limparFiltros(); expect(page.tarefasFiltradas()).toHaveLength(2);
  });
  it('persists deletion of only the selected task', () => {
    const page = create(); fill(page); page.adicionar(form()); fill(page); page.adicionar(form());
    const remaining = page.tarefas()[1];
    page.excluir(page.tarefas()[0].id);
    expect(create().tarefas()).toEqual([remaining]);
  });
  it('retains the task when deletion cannot be saved', () => {
    const page = create(); fill(page); page.adicionar(form());
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Quota'); });
    page.excluir(page.tarefas()[0].id);
    expect(page.tarefas()).toHaveLength(1); expect(page.storageError()).toBeTruthy();
  });

  it('edits a task in place and persists its original ID', () => {
    const page = create(); fill(page); page.adicionar(form());
    const original = page.tarefas()[0];
    page.editar(original, form()); page.titulo = 'Alterada'; page.prioridade = 'Alta';
    page.adicionar(form());
    expect(create().tarefas()).toEqual([{ ...original, titulo: 'Alterada', prioridade: 'Alta' }]);
    expect(page.editandoId()).toBeNull();
  });
  it('cancels editing without changing the saved task', () => {
    const page = create(); fill(page); page.adicionar(form()); const original = page.tarefas()[0];
    page.editar(original, form()); page.titulo = 'Rascunho'; page.cancelarEdicao(form());
    expect(create().tarefas()).toEqual([original]); expect(page.titulo).toBe('');
  });
  it('retains the edited draft when saving fails', () => {
    const page = create(); fill(page); page.adicionar(form()); const original = page.tarefas()[0];
    page.editar(original, form()); page.titulo = 'Rascunho';
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Quota'); });
    page.adicionar(form());
    expect(page.tarefas()).toEqual([original]); expect(page.titulo).toBe('Rascunho');
    expect(page.editandoId()).toBe(original.id);
  });
  it('exits editing when the edited task is deleted', () => {
    const page = create(); fill(page); page.adicionar(form()); const task = page.tarefas()[0];
    page.editar(task, form()); page.excluir(task.id, form());
    expect(page.editandoId()).toBeNull(); expect(page.tarefas()).toEqual([]);
  });
});
