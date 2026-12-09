import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule, NgForm } from '@angular/forms';
import { WorkspaceStorageService } from '../../core/services/workspace-storage';

type Prioridade = 'Baixa' | 'Média' | 'Alta';
interface Tarefa { id: number; titulo: string; descricao: string; dataInicio: string; prioridade: Prioridade; }

@Component({ selector: 'app-tarefas', imports: [FormsModule, DatePipe], templateUrl: './tarefas.html', styleUrl: './tarefas.css' })
export class Tarefas {
  private readonly storage = inject(WorkspaceStorageService);
  private storageKey = '';
  readonly tarefas = signal<Tarefa[]>([]);
  readonly aviso = signal('');
  readonly storageError = signal('');
  readonly carregando = signal(true);
  readonly editandoId = signal<number | null>(null);
  titulo = ''; descricao = ''; dataInicio = ''; prioridade: Prioridade = 'Média';
  readonly filtroTitulo = signal(''); readonly filtroData = signal(''); readonly filtroPrioridade = signal('');
  private proximoId = Date.now();

  readonly tarefasFiltradas = computed(() => {
    const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase();
    const titulo = normalize(this.filtroTitulo().trim());
    return this.tarefas().filter(t => normalize(t.titulo).includes(titulo) &&
      (!this.filtroData() || t.dataInicio === this.filtroData()) &&
      (!this.filtroPrioridade() || t.prioridade === this.filtroPrioridade()));
  });

  constructor() { void this.load(); }

  async load(): Promise<void> {
    this.carregando.set(true);
    try {
      this.storageKey = await this.storage.userKey('devprado-tarefas');
      const items = await this.storage.load<Tarefa[]>(this.storageKey, []);
      if (!Array.isArray(items) || !items.every(t => t && Number.isSafeInteger(t.id) && t.id > 0 &&
        typeof t.titulo === 'string' && typeof t.descricao === 'string' &&
        typeof t.dataInicio === 'string' && ['Baixa', 'Média', 'Alta'].includes(t.prioridade)) ||
        new Set(items.map(t => t.id)).size !== items.length) throw new Error('Formato de tarefas inválido.');
      this.tarefas.set(items);
      this.proximoId = Math.max(Date.now(), ...items.map(t => t.id + 1));
      this.storageError.set('');
    } catch (e) { this.storageError.set(e instanceof Error ? e.message : 'Não foi possível carregar as tarefas do Supabase.'); }
    finally { this.carregando.set(false); }
  }

  editar(t: Tarefa, form: NgForm): void {
    this.editandoId.set(t.id); this.titulo = t.titulo; this.descricao = t.descricao;
    this.dataInicio = t.dataInicio; this.prioridade = t.prioridade;
    form.resetForm({ titulo: this.titulo, descricao: this.descricao, dataInicio: this.dataInicio, prioridade: this.prioridade });
  }
  cancelarEdicao(form?: NgForm): void {
    this.editandoId.set(null); this.titulo = ''; this.descricao = ''; this.dataInicio = ''; this.prioridade = 'Média';
    form?.resetForm({ titulo: '', descricao: '', dataInicio: '', prioridade: 'Média' });
  }
  limparFiltros(): void { this.filtroTitulo.set(''); this.filtroData.set(''); this.filtroPrioridade.set(''); }

  async excluir(id: number, form?: NgForm): Promise<void> {
    const item = this.tarefas().find(t => t.id === id); if (!item) return;
    const next = this.tarefas().filter(t => t.id !== id);
    try {
      await this.storage.save(this.storageKey, next); this.tarefas.set(next);
      if (this.editandoId() === id) this.cancelarEdicao(form);
      this.storageError.set(''); this.aviso.set('Tarefa ' + item.titulo + ' excluída.');
    } catch (e) { this.storageError.set(e instanceof Error ? e.message : 'Não foi possível excluir a tarefa.'); }
  }

  async adicionar(form: NgForm): Promise<void> {
    if (form.invalid || !this.titulo.trim() || !this.descricao.trim() || this.carregando()) return;
    const editing = this.editandoId();
    if (editing !== null && !this.tarefas().some(t => t.id === editing)) return;
    const task: Tarefa = { id: editing ?? this.proximoId++, titulo: this.titulo.trim(),
      descricao: this.descricao.trim(), dataInicio: this.dataInicio, prioridade: this.prioridade };
    const next = editing === null ? [task, ...this.tarefas()] : this.tarefas().map(t => t.id === editing ? task : t);
    try {
      await this.storage.save(this.storageKey, next); this.tarefas.set(next); this.storageError.set('');
      this.aviso.set(editing === null ? 'Tarefa adicionada e sincronizada.' : 'Tarefa atualizada e sincronizada.');
      this.cancelarEdicao(form);
    } catch (e) { this.storageError.set(e instanceof Error ? e.message : 'Não foi possível salvar no Supabase.'); }
  }
}
