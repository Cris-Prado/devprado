export type TicketPhase = 'open' | 'contact' | 'service' | 'waiting' | 'resolved' | 'cancelled';
export type TicketPriority = 'Crítica' | 'Alta' | 'Média' | 'Baixa';

export interface TicketStatusOption {
  label: string;
  phase: TicketPhase;
}

export interface SupportTicket {
  id: string;
  createdAt: string;
  solicitante: string;
  empresa: string;
  setor: string;
  canal: string;
  tipo: string;
  categoria: string;
  titulo: string;
  descricao: string;
  prioridade: TicketPriority;
  responsavel: string;
  status: string;
  phase?: TicketPhase;
  primeiroContato: string;
  inicioAtendimento: string;
  resolucao: string;
  encerradoEm?: string;
  agendadoPara?: string;
  prazo?: string;
  solucao: string;
  observacoes: string;
}

export const defaultTicketStatuses: readonly TicketStatusOption[] = [
  { label: 'Aberto', phase: 'open' },
  { label: 'Em contato', phase: 'contact' },
  { label: 'Em atendimento', phase: 'service' },
  { label: 'Aguardando usuário', phase: 'waiting' },
  { label: 'Aguardando terceiro', phase: 'waiting' },
  { label: 'Resolvido', phase: 'resolved' },
  { label: 'Fechado', phase: 'resolved' },
  { label: 'Cancelado', phase: 'cancelled' },
];

export function ticketPhase(ticket: Pick<SupportTicket, 'status' | 'phase'>): TicketPhase {
  return ticket.phase ?? defaultTicketStatuses.find(option => option.label === ticket.status)?.phase ?? 'open';
}

export function isOpenTicket(ticket: Pick<SupportTicket, 'status' | 'phase'>): boolean {
  const phase = ticketPhase(ticket);
  return phase !== 'resolved' && phase !== 'cancelled';
}

export function searchText(value: string): string {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLocaleLowerCase('pt-BR');
}
