import { DeadlineData, overdueNotices } from './overdue-notice';

const task = { id: 1, titulo: 'Revisar acesso', dataTermino: '2026-12-15' };
const appointment = { id: 'a', titulo: 'Reunião', data: '2026-12-15', hora: '13:30', feito: false };
const ticket = { id: 'c', titulo: 'Impressora', status: 'Aberto', prazo: '2026-12-15T13:30:00' };
const empty: DeadlineData = { agenda: [], tasks: [], board: null, tickets: [] };
const at = (value: string) => new Date(value).getTime();

it('shows agenda and ticket alerts only after the scheduled time', () => {
  const data = { ...empty, agenda: [appointment], tickets: [ticket] };
  expect(overdueNotices(data, at('2026-12-15T13:30:00'))).toEqual([]);
  expect(overdueNotices(data, at('2026-12-15T13:31:00')).map(item => item.id)).toEqual(['agenda:a', 'chamados:c']);
});

it('keeps date-only deadlines open until the end of the day and supports previously scheduled tickets', () => {
  const data = { ...empty, tasks: [task], tickets: [{ ...ticket, prazo: undefined, agendadoPara: '2026-12-15' }] };
  expect(overdueNotices(data, at('2026-12-15T23:59:59'))).toEqual([]);
  expect(overdueNotices(data, at('2026-12-16T00:00:00')).map(item => item.id)).toEqual(['kanban:1', 'chamados:c']);
});

it('excludes completed tasks, completed activities, and resolved or cancelled tickets', () => {
  const data: DeadlineData = {
    agenda: [{ ...appointment, feito: true }],
    tasks: [task, { ...task, id: 2, concluidaEm: '2026-12-15T16:00:00Z' }],
    board: { columns: [{ id: 'custom', name: 'Concluídas' }], positions: { 1: 'custom' } },
    tickets: [
      { ...ticket, status: 'Resolvido' },
      { ...ticket, id: 'cancelled', phase: 'cancelled' },
      { ...ticket, id: 'without-due-date', prazo: undefined },
    ],
  };
  expect(overdueNotices(data, at('2026-12-16T12:00:00'))).toEqual([]);
});
