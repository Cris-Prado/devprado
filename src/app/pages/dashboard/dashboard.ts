import { DOCUMENT } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { AuthService } from '../../core/services/auth';
interface Column { id: string; name: string; }
interface Board { columns: Column[]; positions: Record<string, string>; }
type Status = 'pending' | 'progress' | 'late' | 'done' | 'other';
@Component({ selector: 'app-dashboard', imports: [], templateUrl: './dashboard.html', styleUrl: './dashboard.css' })
export class Dashboard {
  private readonly document = inject(DOCUMENT);
  private readonly account = inject(AuthService).user()?.id ?? 'local';
  readonly error = signal('');
  readonly counts = signal<Record<Status, number>>({ pending: 0, progress: 0, late: 0, done: 0, other: 0 });
  readonly total = computed(() => Object.values(this.counts()).reduce((sum, count) => sum + count, 0));
  readonly cards = computed(() => [
    { status: 'pending', label: 'Pendentes', count: this.counts().pending },
    { status: 'progress', label: 'Em andamento / Em análise', count: this.counts().progress },
    { status: 'late', label: 'Atrasadas', count: this.counts().late },
    { status: 'done', label: 'Concluídas', count: this.counts().done },
  ]);
  constructor() { this.load(); }
  load(): void {
    try {
      const storage = this.document.defaultView?.localStorage;
      if (!storage) throw new Error();
      const tasks: unknown = JSON.parse(storage.getItem('devprado-tarefas:' + this.account) ?? '[]');
      const board: Board = JSON.parse(storage.getItem('devprado-kanban:' + this.account) ??
        JSON.stringify({ columns: [{ id: 'pending', name: 'Pendente' }], positions: {} }));
      if (!Array.isArray(tasks) || !tasks.every(task => task && Number.isSafeInteger(task.id)) ||
        new Set(tasks.map(task => task.id)).size !== tasks.length ||
        !board || !Array.isArray(board.columns) || !board.columns.length ||
        !board.columns.every(c => c && typeof c.id === 'string' && c.id && typeof c.name === 'string' && c.name.trim()) ||
        new Set(board.columns.map(c => c.id)).size !== board.columns.length ||
        !board.positions || typeof board.positions !== 'object' || Array.isArray(board.positions) ||
        !Object.values(board.positions).every(id => board.columns.some(c => c.id === id))) throw new Error();
      const counts: Record<Status, number> = { pending: 0, progress: 0, late: 0, done: 0, other: 0 };
      for (const task of tasks) {
        const column = board.columns.find(c => c.id === (board.positions[String(task.id)] ?? board.columns[0].id))!;
        counts[this.statusFor(column)]++;
      }
      this.counts.set(counts); this.error.set('');
    } catch { this.error.set('Não foi possível carregar o relatório. Tente atualizar novamente.'); }
  }
  private statusFor(column: Column): Status {
    if (['pending', 'progress', 'done'].includes(column.id)) return column.id as Status;
    const name = column.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
    if (/^atrasad[oa]s?$/.test(name)) return 'late';
    if (/^concluid[oa]s?$/.test(name)) return 'done';
    if (/^pendentes?$/.test(name)) return 'pending';
    if (['em andamento', 'em analise'].includes(name)) return 'progress';
    return 'other';
  }
}
