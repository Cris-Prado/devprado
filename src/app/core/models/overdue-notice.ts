import { isDoneColumn, KanbanBoard } from './kanban-board';
import { isOpenTicket, SupportTicket } from './support-ticket';

export const deadlineSources = {
  agenda: 'devprado-agenda',
  tasks: 'devprado-tarefas',
  board: 'devprado-kanban',
  tickets: 'devprado-chamados',
} as const;

export const deadlineModules = [
  { key: 'agenda', label: 'Agenda', route: '/agenda' },
  { key: 'kanban', label: 'Kanban', route: '/kanban' },
  { key: 'chamados', label: 'Chamados', route: '/chamados' },
] as const;
export type DeadlineModule = typeof deadlineModules[number]['key'];
export type DeadlinePreferences = Partial<Record<DeadlineModule, boolean>>;

export interface DeadlineData {
  agenda: { id: string; titulo: string; data: string; hora: string; feito: boolean }[];
  tasks: { id: number; titulo: string; dataTermino?: string; concluidaEm?: string }[];
  board: KanbanBoard | null;
  tickets: Pick<SupportTicket, 'id' | 'titulo' | 'status' | 'phase' | 'prazo' | 'agendadoPara'>[];
}

export interface OverdueNotice {
  id: string;
  module: DeadlineModule;
  title: string;
  deadline: number;
  dateOnly: boolean;
}

function deadline(value?: string): { deadline: number; dateOnly: boolean } {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value ?? '');
  return { deadline: value ? Date.parse(dateOnly ? value + 'T23:59:59.999' : value) : NaN, dateOnly };
}

export function overdueNotices(data: DeadlineData, now: number): OverdueNotice[] {
  const notices: OverdueNotice[] = [];
  const add = (module: DeadlineModule, id: string | number, title: string, value?: string) => {
    const due = deadline(value);
    if (due.deadline < now) notices.push({ id: module + ':' + id, module, title, ...due });
  };

  for (const activity of data.agenda) {
    if (!activity.feito && activity.data) {
      add('agenda', activity.id, activity.titulo, activity.hora ? activity.data + 'T' + activity.hora : activity.data);
    }
  }

  const completeColumns = new Set(data.board?.columns?.filter(isDoneColumn).map(column => column.id));
  for (const task of data.tasks) {
    const column = data.board?.positions?.[task.id] ?? data.board?.columns?.[0]?.id;
    if (!task.concluidaEm && (!column || !completeColumns.has(column))) {
      add('kanban', task.id, task.titulo, task.dataTermino);
    }
  }

  for (const ticket of data.tickets) {
    if (isOpenTicket(ticket)) add('chamados', ticket.id, ticket.titulo, ticket.prazo || ticket.agendadoPara);
  }

  return notices.sort((a, b) => a.deadline - b.deadline);
}
