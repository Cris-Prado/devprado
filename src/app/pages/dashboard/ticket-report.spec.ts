import { GroupField, groupTickets, ReportTicket, ticketTimings } from './ticket-report';

const tickets: ReportTicket[] = [
  { status: 'Finalizado', phase: 'resolved', setor: 'Operação', solicitante: 'Ana', responsavel: 'José',
    createdAt: '2026-12-11T10:00:00Z', primeiroContato: '2026-12-11T10:30:00Z',
    inicioAtendimento: '2026-12-11T11:00:00Z', resolucao: '2026-12-11T12:00:00Z' },
  { status: 'Em atendimento', setor: ' operacao ', solicitante: 'Ana',
    createdAt: '2026-12-11T10:00:00Z', inicioAtendimento: '2026-12-11T11:30:00Z' },
  { status: 'Aberto', setor: 'TI', solicitante: 'Paulo', responsavel: 'José' },
  { status: 'Cancelado' },
];

it('averages the available milestones and counts open tickets awaiting first contact', () => {
  expect(ticketTimings(tickets)).toEqual({
    firstResponse: { count: 2, value: 3_600_000 },
    service: { count: 1, value: 3_600_000 },
    waiting: 1,
  });
  expect(ticketTimings([]).service).toEqual({ count: 0, value: null });
});

it.each<[GroupField, string, number]>([
  ['setor', 'Operação', 1], ['solicitante', 'Ana', 1], ['responsavel', 'José', 1],
])('groups by %s', (field, label, open) => {
  expect(groupTickets(tickets, field)).toContainEqual({ label, total: 2, open, resolved: 1 });
});
