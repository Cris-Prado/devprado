import { Component, computed, inject, signal } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth';

interface Task { id: number; titulo: string; descricao: string; prioridade: string; }
interface Column { id: string; name: string; }
interface Board { columns: Column[]; positions: Record<string, string>; }
const defaults = (): Board => ({ columns: [
  { id: 'pending', name: 'Pendente' },
  { id: 'progress', name: 'Em andamento' },
  { id: 'done', name: 'Concluído' },
], positions: {} });

@Component({
  selector: 'app-kanban', imports: [FormsModule, RouterLink],
  templateUrl: './kanban.html', styleUrl: './kanban.css',
})
export class Kanban {
  private readonly document = inject(DOCUMENT);
  private readonly account = inject(AuthService).user()?.id ?? 'local';
  private readonly key = 'devprado-kanban:' + this.account;
  readonly tasks = signal<Task[]>([]);
  readonly board = signal<Board>(defaults());
  readonly error = signal('');
  readonly notice = signal('');
  readonly dragging = signal<number | null>(null);
  readonly hovered = signal<string | null>(null);
  readonly ready = signal(false);
  newColumn = '';
  readonly columns = computed(() => this.board().columns.map(column => ({
    ...column, tasks: this.tasks().filter(task => this.columnFor(task.id) === column.id),
  })));

  constructor() { this.load(); }

  load(): void {
    try {
      const storage = this.document.defaultView?.localStorage;
      if (!storage) throw new Error();
      const tasks: unknown = JSON.parse(storage.getItem('devprado-tarefas:' + this.account) ?? '[]');
      if (!Array.isArray(tasks) || !tasks.every(task => task && Number.isSafeInteger(task.id) &&
        typeof task.titulo === 'string' && typeof task.descricao === 'string' && typeof task.prioridade === 'string') ||
        new Set(tasks.map(task => task.id)).size !== tasks.length) throw new Error();
      const board: Board = JSON.parse(storage.getItem(this.key) ?? JSON.stringify(defaults()));
      if (!board || !Array.isArray(board.columns) || !board.columns.length ||
        !board.columns.every(column => column && typeof column.id === 'string' && column.id &&
          typeof column.name === 'string' && column.name.trim()) ||
        new Set(board.columns.map(column => column.id)).size !== board.columns.length ||
        !board.positions || typeof board.positions !== 'object' || Array.isArray(board.positions) ||
        !Object.values(board.positions).every(id => typeof id === 'string' && board.columns.some(c => c.id === id))) throw new Error();
      this.tasks.set(tasks); this.board.set(board); this.ready.set(true); this.error.set('');
    } catch {
      this.ready.set(false);
      this.error.set('Não foi possível carregar o quadro. Verifique os dados e as permissões do navegador.');
    }
  }

  columnFor(id: number): string {
    return this.board().positions[String(id)] ?? this.board().columns[0].id;
  }

  private save(board: Board): boolean {
    if (!this.ready()) return false;
    try {
      const storage = this.document.defaultView?.localStorage;
      if (!storage) throw new Error();
      storage.setItem(this.key, JSON.stringify(board));
      this.board.set(board); this.error.set(''); return true;
    } catch {
      this.error.set('Não foi possível salvar a alteração. Tente novamente.'); return false;
    }
  }

  addColumn(): void {
    const name = this.newColumn.trim();
    if (!name || name.length > 40) return;
    if (this.board().columns.some(c => c.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      this.error.set('Já existe uma coluna com esse nome.'); return;
    }
    const column = { id: crypto.randomUUID(), name };
    if (this.save({ ...this.board(), columns: [...this.board().columns, column] })) {
      this.newColumn = ''; this.notice.set('Coluna ' + name + ' criada.');
    }
  }

  move(id: number, column: string): void {
    if (!this.tasks().some(t => t.id === id) || !this.board().columns.some(c => c.id === column)) return;
    if (this.save({ ...this.board(), positions: { ...this.board().positions, [String(id)]: column } })) {
      this.notice.set('Tarefa movida para ' + this.board().columns.find(c => c.id === column)!.name + '.');
    }
  }

  startDrag(event: DragEvent, id: number): void {
    this.dragging.set(id);
    if (event.dataTransfer) { event.dataTransfer.setData('text/plain', String(id)); event.dataTransfer.effectAllowed = 'move'; }
  }
  dragOver(event: DragEvent, column: string): void {
    if (this.dragging() === null) return;
    event.preventDefault(); this.hovered.set(column);
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
  }
  drop(event: DragEvent, column: string): void {
    event.preventDefault();
    const id = this.dragging();
    if (id !== null) this.move(id, column);
    this.endDrag();
  }
  endDrag(): void { this.dragging.set(null); this.hovered.set(null); }
}
