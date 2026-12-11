import { calendarEvents } from './calendar-events';

it('places tasks only on opening and completion and includes scheduled support and agenda activities', () => {
  const events = calendarEvents(
    [{ id: 'a', titulo: 'Visita', data: '2026-12-10', hora: '09:00', descricao: '', feito: false }],
    [
      { id: 1, titulo: 'Inventário', criadaEm: '2026-12-08T15:00:00Z', dataInicio: '2026-12-09', dataTermino: '2026-12-11', concluidaEm: '2026-12-12T15:00:00Z' },
      { id: 2, titulo: 'Tarefa antiga', dataInicio: '2026-12-14' },
    ],
    [{ id: 'ch', titulo: 'Impressora', createdAt: '2026-12-08T15:00:00Z', resolucao: '2026-12-13T15:00:00Z', agendadoPara: '2026-12-10' }],
  );
  expect(events.get('2026-12-08')?.map(event => event.label)).toEqual(['Tarefa aberta', 'Chamado aberto']);
  expect(events.has('2026-12-09')).toBe(false);
  expect(events.get('2026-12-10')?.map(event => event.label)).toEqual(['Agenda · 09:00', 'Atendimento agendado']);
  expect(events.has('2026-12-11')).toBe(false);
  expect(events.get('2026-12-12')?.[0].label).toBe('Tarefa concluída');
  expect(events.get('2026-12-13')?.[0].label).toBe('Chamado encerrado');
  expect(events.get('2026-12-14')?.[0].title).toBe('Tarefa antiga');
});
