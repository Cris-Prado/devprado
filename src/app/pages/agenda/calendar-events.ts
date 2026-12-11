import { recordDay } from '../../core/models/local-date';
import { SupportTicket } from '../../core/models/support-ticket';

export interface AgendaItem {
  id: string;
  data: string;
  hora: string;
  titulo: string;
  descricao: string;
  feito: boolean;
  concluidoEm?: string;
}

export interface AgendaTask {
  id: number;
  titulo: string;
  dataInicio: string;
  dataTermino?: string;
  criadaEm?: string;
  concluidaEm?: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  label: string;
}

export function calendarEvents(
  activities: AgendaItem[],
  tasks: AgendaTask[],
  tickets: Pick<SupportTicket, 'id' | 'titulo' | 'createdAt' | 'resolucao' | 'encerradoEm' | 'agendadoPara'>[],
): Map<string, CalendarEvent[]> {
  const days = new Map<string, CalendarEvent[]>();
  const add = (date: string | undefined, event: CalendarEvent) => {
    const day = recordDay(date);
    if (!day) return;
    const events = days.get(day) ?? [];
    events.push(event);
    days.set(day, events);
  };

  for (const activity of activities) {
    const event = { title: activity.titulo };
    add(activity.data, { ...event, id: 'activity-' + activity.id, label: 'Agenda · ' + activity.hora });
    add(activity.concluidoEm, { ...event, id: 'activity-done-' + activity.id, label: 'Atividade concluída' });
  }

  for (const task of tasks) {
    const event = { title: task.titulo };
    add(recordDay(task.criadaEm) || task.dataInicio, { ...event, id: 'task-' + task.id, label: 'Tarefa aberta' });
    add(task.concluidaEm, { ...event, id: 'task-done-' + task.id, label: 'Tarefa concluída' });
  }

  for (const ticket of tickets) {
    const event = { title: ticket.titulo };
    add(ticket.createdAt, { ...event, id: 'ticket-' + ticket.id, label: 'Chamado aberto' });
    add(ticket.agendadoPara, { ...event, id: 'ticket-scheduled-' + ticket.id, label: 'Atendimento agendado' });
    add(ticket.encerradoEm || ticket.resolucao, { ...event, id: 'ticket-closed-' + ticket.id, label: 'Chamado encerrado' });
  }

  return days;
}
