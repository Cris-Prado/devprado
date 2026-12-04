import { Component, computed, inject, signal } from '@angular/core';
import { AuthService } from '../../core/services/auth';
import { DOCUMENT, DatePipe } from '@angular/common';
import { FormsModule, NgForm } from '@angular/forms';

type Prioridade = 'Baixa' | 'Média' | 'Alta';
interface Tarefa {
  id: number;
  titulo: string;
  descricao: string;
  dataInicio: string;
  prioridade: Prioridade;
}

@Component({
  selector: 'app-tarefas',
  imports: [FormsModule, DatePipe],
  templateUrl: './tarefas.html',
  styleUrl: './tarefas.css',
})
export class Tarefas {
  readonly tarefas = signal<Tarefa[]>([]);
  titulo = '';
  descricao = '';
  dataInicio = '';
  prioridade: Prioridade = 'Média';
  readonly filtroTitulo = signal('');
  readonly filtroData = signal('');
  readonly filtroPrioridade = signal('');
  readonly tarefasFiltradas = computed(() => {
    const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase();
    const titulo = normalize(this.filtroTitulo().trim());
    return this.tarefas().filter(tarefa =>
      normalize(tarefa.titulo).includes(titulo) &&
      (!this.filtroData() || tarefa.dataInicio === this.filtroData()) &&
      (!this.filtroPrioridade() || tarefa.prioridade === this.filtroPrioridade()));
  });
  readonly aviso = signal('');
  readonly editandoId = signal<number | null>(null);

  editar(tarefa: Tarefa, form: NgForm): void {
    this.editandoId.set(tarefa.id);
    this.titulo = tarefa.titulo;
    this.descricao = tarefa.descricao;
    this.dataInicio = tarefa.dataInicio;
    this.prioridade = tarefa.prioridade;
    form.resetForm({ titulo: this.titulo, descricao: this.descricao, dataInicio: this.dataInicio, prioridade: this.prioridade });
    this.document.getElementById('titulo')?.focus();
  }

  cancelarEdicao(form?: NgForm): void {
    this.editandoId.set(null);
    this.titulo = ''; this.descricao = ''; this.dataInicio = ''; this.prioridade = 'Média';
    form?.resetForm({ titulo: '', descricao: '', dataInicio: '', prioridade: 'Média' });
  }
  private proximoId = Date.now();

  limparFiltros(): void {
    this.filtroTitulo.set(''); this.filtroData.set(''); this.filtroPrioridade.set('');
  }

  excluir(id: number, form?: NgForm): void {
    const tarefa = this.tarefas().find(item => item.id === id);
    if (!tarefa) return;
    const restantes = this.tarefas().filter(item => item.id !== id);
    try {
      const storage = this.document.defaultView?.localStorage;
      if (!storage) throw new Error('Storage unavailable');
      storage.setItem(this.storageKey, JSON.stringify(restantes));
      this.tarefas.set(restantes);
      if (this.editandoId() === id) this.cancelarEdicao(form);
      this.storageError.set('');
      this.aviso.set('Tarefa ' + tarefa.titulo + ' excluída.');
    } catch {
      this.storageError.set('Não foi possível excluir a tarefa. Tente novamente.');
    }
  }
  private readonly document = inject(DOCUMENT);
  private readonly storageKey = 'devprado-tarefas:' + (inject(AuthService).user()?.id ?? 'local');
  readonly storageError = signal('');

  constructor() {
    try {
      const raw = this.document.defaultView?.localStorage.getItem(this.storageKey);
      if (!raw) return;
      const items: unknown = JSON.parse(raw);
      if (!Array.isArray(items) || !items.every((item) =>
        item && Number.isSafeInteger(item.id) && item.id > 0 &&
        typeof item.titulo === 'string' && typeof item.descricao === 'string' &&
        typeof item.dataInicio === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.dataInicio) &&
        !Number.isNaN(Date.parse(item.dataInicio)) &&
        ['Baixa', 'Média', 'Alta'].includes(item.prioridade)
      ) || new Set(items.map(item => item.id)).size !== items.length) {
        throw new Error('Invalid saved tasks');
      }
      this.tarefas.set(items);
      this.proximoId = Math.max(Date.now(), items.reduce((max, item) => Math.max(max, item.id), 0) + 1);
    } catch {
      this.storageError.set('Não foi possível carregar as tarefas salvas neste navegador.');
    }
  }

  adicionar(form: NgForm): void {
    if (form.invalid || !this.titulo.trim() || !this.descricao.trim()) return;

    const editando = this.editandoId();
    if (editando !== null && !this.tarefas().some(item => item.id === editando)) return;
    const tarefa: Tarefa = {
      id: editando ?? this.proximoId++, titulo: this.titulo.trim(), descricao: this.descricao.trim(),
      dataInicio: this.dataInicio, prioridade: this.prioridade,
    };
    const novasTarefas = editando === null
      ? [tarefa, ...this.tarefas()]
      : this.tarefas().map(item => item.id === editando ? tarefa : item);
    try {
      const storage = this.document.defaultView?.localStorage;
      if (!storage) throw new Error('Storage unavailable');
      storage.setItem(this.storageKey, JSON.stringify(novasTarefas));
      this.storageError.set('');
    } catch {
      this.storageError.set('Não foi possível salvar. Verifique o espaço e as permissões do navegador e tente novamente.');
      return;
    }
    this.tarefas.set(novasTarefas);
    this.aviso.set(editando === null ? 'Tarefa adicionada.' : 'Tarefa atualizada.');
    this.cancelarEdicao(form);
  }
}
