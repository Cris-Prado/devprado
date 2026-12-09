import { Component, computed, inject, signal } from '@angular/core';
import { WorkspaceStorageService } from '../../core/services/workspace-storage';
interface Column { id: string; name: string; }
interface Board { columns: Column[]; positions: Record<string, string>; }
type Status = 'pending' | 'progress' | 'late' | 'done' | 'other';
@Component({ selector: 'app-dashboard', imports: [], templateUrl: './dashboard.html', styleUrl: './dashboard.css' })
export class Dashboard {
  private readonly storage = inject(WorkspaceStorageService);
  readonly counts = signal<Record<Status, number>>({ pending: 0, progress: 0, late: 0, done: 0, other: 0 });
  readonly error = signal(''); readonly total = computed(() => Object.values(this.counts()).reduce((a, b) => a + b, 0));
  readonly cards = computed(() => [
    { status: 'pending', label: 'Pendentes', count: this.counts().pending },
    { status: 'progress', label: 'Em andamento / Em análise', count: this.counts().progress },
    { status: 'late', label: 'Atrasadas', count: this.counts().late },
    { status: 'done', label: 'Concluídas', count: this.counts().done },
  ]);
  constructor() { void this.load(); }
  async load(): Promise<void> {
    try {
      const tasksKey = await this.storage.userKey('devprado-tarefas');
      const boardKey = await this.storage.userKey('devprado-kanban');
      const [tasks, board] = await Promise.all([
        this.storage.load<Array<{id:number}>>(tasksKey, []),
        this.storage.load<Board>(boardKey, { columns: [{id:'pending',name:'Pendente'}], positions:{} }),
      ]);
      if (!Array.isArray(tasks) || !board || !Array.isArray(board.columns) || !board.columns.length ||
        !board.positions || typeof board.positions !== 'object') throw new Error('Dados inválidos.');
      const counts: Record<Status, number> = { pending: 0, progress: 0, late: 0, done: 0, other: 0 };
      for (const task of tasks) {
        const column = board.columns.find(c => c.id === (board.positions[String(task.id)] ?? board.columns[0].id));
        if (column) counts[this.statusFor(column)]++;
      }
      this.counts.set(counts); this.error.set('');
    } catch (e) { this.error.set(e instanceof Error ? e.message : 'Não foi possível carregar o relatório do Supabase.'); }
  }
  private statusFor(column: Column): Status {
    if (['pending','progress','done'].includes(column.id)) return column.id as Status;
    const name = column.name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
    if (/^atrasad[oa]s?$/.test(name)) return 'late';
    if (/^concluid[oa]s?$/.test(name)) return 'done';
    if (/^pendentes?$/.test(name)) return 'pending';
    if (['em andamento','em analise'].includes(name)) return 'progress';
    return 'other';
  }
}
