import { isOpenTicket, searchText, SupportTicket, ticketPhase } from '../../core/models/support-ticket';

export type ReportTicket = Pick<SupportTicket, 'status' | 'phase'> & Partial<Pick<SupportTicket,
  'createdAt' | 'primeiroContato' | 'inicioAtendimento' | 'resolucao' | 'setor' | 'solicitante' | 'responsavel'
>>;
export type GroupField = 'setor' | 'solicitante' | 'responsavel';

interface Group {
  label: string;
  total: number;
  open: number;
  resolved: number;
}

function elapsed(start?: string, end?: string): number | null {
  if (!start || !end) return null;
  const milliseconds = Date.parse(end) - Date.parse(start);
  return Number.isFinite(milliseconds) && milliseconds >= 0 ? milliseconds : null;
}

function average(values: (number | null)[]): { count: number; value: number | null } {
  const valid = values.filter(value => value !== null);
  return { count: valid.length, value: valid.length ? valid.reduce((sum, value) => sum + value, 0) / valid.length : null };
}

export function groupTickets(tickets: ReportTicket[], field: GroupField): Group[] {
  const groups = new Map<string, Group>();
  for (const ticket of tickets) {
    const label = ticket[field]?.trim() || 'Não informado';
    const key = searchText(label);
    const group = groups.get(key) ?? { label, total: 0, open: 0, resolved: 0 };
    group.total++;
    if (isOpenTicket(ticket)) group.open++;
    if (ticketPhase(ticket) === 'resolved') group.resolved++;
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => b.total - a.total || a.label.localeCompare(b.label, 'pt-BR'));
}

export function ticketTimings(tickets: ReportTicket[]) {
  return {
    firstResponse: average(tickets.map(ticket => elapsed(ticket.createdAt, ticket.primeiroContato || ticket.inicioAtendimento))),
    service: average(tickets.filter(ticket => ticketPhase(ticket) === 'resolved')
      .map(ticket => elapsed(ticket.inicioAtendimento, ticket.resolucao))),
    waiting: tickets.filter(ticket => isOpenTicket(ticket) && !ticket.primeiroContato && !ticket.inicioAtendimento).length,
  };
}

export function formatDuration(milliseconds: number | null): string {
  if (milliseconds === null) return 'Sem dados';
  if (milliseconds < 60_000) return '< 1 min';
  const minutes = Math.floor(milliseconds / 60_000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor(minutes / 60) % 24;
  return [days ? days + ' d' : '', hours ? hours + ' h' : '', minutes % 60 + ' min'].filter(Boolean).join(' ');
}
