import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { WorkspaceStorageService } from '../../core/services/workspace-storage';

interface Task { id: number; titulo: string; descricao: string; prioridade: string; dataTermino?: string; concluidaEm?: string; }
interface Column { id: string; name: string; }
interface Board { columns: Column[]; positions: Record<string, string>; }
const defaults = (): Board => ({ columns: [
  { id: 'pending', name: 'Pendente' }, { id: 'progress', name: 'Em andamento' }, { id: 'done', name: 'Concluído' },
], positions: {} });

const defaultIds = new Set(defaults().columns.map(c => c.id));

@Component({ changeDetection: ChangeDetectionStrategy.Eager, selector: 'app-kanban', imports: [FormsModule, RouterLink], templateUrl: './kanban.html', styleUrl: './kanban.css' })
export class Kanban {
  private readonly storage = inject(WorkspaceStorageService);
  private tasksKey = '';
  private boardKey = '';
  readonly tasks = signal<Task[]>([]); readonly board = signal<Board>(defaults());
  readonly error = signal(''); readonly notice = signal(''); readonly dragging = signal<number | null>(null);
  readonly hovered = signal<string | null>(null); readonly ready = signal(false);
  readonly saving = signal(false);
  newColumn = '';
  readonly columns = computed(() => this.board().columns.map(c => ({ ...c,
    tasks: this.tasks().filter(t => this.columnFor(t.id) === c.id) })));
  constructor() { void this.load(); }

  async load(): Promise<void> {
    this.ready.set(false);
    try {
      this.tasksKey = await this.storage.organizationKey('devprado-tarefas');
      this.boardKey = await this.storage.organizationKey('devprado-kanban');
      const [tasks, board] = await Promise.all([
        this.storage.load<Task[]>(this.tasksKey, []), this.storage.load<Board>(this.boardKey, defaults()),
      ]);
      if (!Array.isArray(tasks) || !board || !Array.isArray(board.columns) || !board.columns.length ||
        !board.columns.every(c => c && typeof c.id === 'string' && typeof c.name === 'string') ||
        new Set(board.columns.map(c => c.id)).size !== board.columns.length ||
        !board.positions || typeof board.positions !== 'object' || Array.isArray(board.positions) ||
        !Object.values(board.positions).every(id => typeof id === 'string' && board.columns.some(c => c.id === id)))
        throw new Error('Os dados do quadro possuem formato inválido.');
      this.tasks.set(tasks); this.board.set(board); this.ready.set(true); this.error.set('');
    } catch (e) { this.error.set(e instanceof Error ? e.message : 'Não foi possível carregar o Kanban do banco de dados.'); }
  }
  columnFor(id: number): string { return this.board().positions[String(id)] ?? this.board().columns[0].id; }
  private async save(board: Board): Promise<boolean> {
    if (!this.ready() || this.saving()) return false;
    this.saving.set(true);
    try { await this.storage.save(this.boardKey, board); this.board.set(board); this.error.set(''); return true; }
    catch (e) { this.error.set(e instanceof Error ? e.message : 'Não foi possível salvar o quadro no banco de dados.'); return false; }
    finally { this.saving.set(false); }
  }
  async addColumn(): Promise<void> {
    const name = this.newColumn.trim(); if (!name || name.length > 40) return;
    if (this.board().columns.some(c => c.name.toLowerCase() === name.toLowerCase())) { this.error.set('Já existe uma coluna com esse nome.'); return; }
    if (await this.save({ ...this.board(), columns: [...this.board().columns, { id: crypto.randomUUID(), name }] })) {
      this.newColumn = ''; this.notice.set('Coluna ' + name + ' criada.');
    }
  }
  canDelete(id: string): boolean {
    return !defaultIds.has(id) && this.board().columns.some(c => c.id === id);
  }

  async deleteColumn(id: string): Promise<void> {
    if (!this.ready() || this.saving() || !this.canDelete(id)) return;
    const board = this.board();
    const column = this.columns().find(c => c.id === id);
    if (!column) return;
    const columns = board.columns.filter(c => c.id !== id);
    if (!columns.some(c => c.id === 'pending') || !columns.some(c => c.id === 'done')) {
      this.error.set('Restaure as colunas Pendente e Concluído antes de excluir.');
      return;
    }
    const message = column.tasks.length
      ? 'As tarefas concluídas irão para “Concluído” e as demais para “Pendente”.'
      : 'Esta coluna está vazia.';
    if (!window.confirm('Excluir a coluna “' + column.name + '”?\n' + message)) return;

    const positions = Object.fromEntries(Object.entries(board.positions).filter(([, target]) => target !== id));
    for (const task of column.tasks) {
      positions[String(task.id)] = task.concluidaEm ? 'done' : 'pending';
    }
    if (await this.save({ columns, positions })) {
      this.notice.set('Coluna ' + column.name + ' excluída.');
    }
  }

  async move(id: number, column: string): Promise<void> {
    if (!this.tasks().some(t => t.id === id) || !this.board().columns.some(c => c.id === column)) return;
    if (await this.save({ ...this.board(), positions: { ...this.board().positions, [String(id)]: column } })) {
      this.saving.set(true);
      try {
        const task = this.tasks().find(t => t.id === id);
        if (task) {
          const isDone = this.board().columns.find(c => c.id === column)?.id === 'done' ||
            /^concluid[oa]s?$/i.test(this.board().columns.find(c => c.id === column)?.name ?? '');
          const updated = this.tasks().map(t => t.id === id ? { ...t, concluidaEm: isDone ? (t.concluidaEm ?? new Date().toISOString()) : undefined } : t);
          try { await this.storage.save(this.tasksKey, updated); this.tasks.set(updated); }
          catch (e) { this.error.set(e instanceof Error ? e.message : 'O status foi alterado, mas não foi possível atualizar a conclusão da tarefa.'); }
        }
        this.notice.set('Tarefa movida para ' + this.board().columns.find(c => c.id === column)!.name + '.');
      } finally { this.saving.set(false); }
    }
  }
  startDrag(event: DragEvent, id: number): void {
    this.dragging.set(id); if (event.dataTransfer) { event.dataTransfer.setData('text/plain', String(id)); event.dataTransfer.effectAllowed = 'move'; }
  }
  dragOver(event: DragEvent, column: string): void {
    if (this.dragging() === null) return; event.preventDefault(); this.hovered.set(column);
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
  }
  drop(event: DragEvent, column: string): void {
    event.preventDefault(); const id = this.dragging(); if (id !== null) void this.move(id, column); this.endDrag();
  }
  endDrag(): void { this.dragging.set(null); this.hovered.set(null); }
}
