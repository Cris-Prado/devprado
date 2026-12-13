import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { WorkspaceStorageService } from '../../core/services/workspace-storage';
import { Kanban } from './kanban';

describe('Kanban cloud persistence', () => {
  const values = new Map<string, unknown>();
  const storage = {
    userKey: vi.fn(async (key: string) => key + ':test-user'),
    organizationKey: vi.fn(async (key: string) => 'org:test-org:' + key),
    load: vi.fn(async <T>(key: string, fallback: T) => (values.has(key) ? values.get(key) : fallback) as T),
    save: vi.fn(async (key: string, value: unknown) => { values.set(key, value); }),
  };
  beforeEach(() => { values.clear(); vi.clearAllMocks(); TestBed.configureTestingModule({ providers: [{ provide: WorkspaceStorageService, useValue: storage }] }); });
  const create = () => TestBed.runInInjectionContext(() => new Kanban());

  it('loads tasks and board from cloud storage', async () => {
    values.set('org:test-org:devprado-tarefas', [{ id: 1, titulo: 'Entrega', descricao: 'Revisar', prioridade: 'Alta' }]);
    const page = create(); await page.load();
    expect(page.columns()[0].tasks).toHaveLength(1);
  });
  it('persists board changes to cloud storage', async () => {
    const page = create(); await page.load(); page.newColumn = 'Revisão';
    await page.addColumn();
    expect(storage.save).toHaveBeenCalledWith('org:test-org:devprado-kanban', expect.objectContaining({
      columns: expect.arrayContaining([expect.objectContaining({ name: 'Revisão' })]),
    }));
  });

  afterEach(() => { vi.restoreAllMocks(); });

  it('preserves tasks, other positions and completion after reload', async () => {
    values.set('org:test-org:devprado-tarefas', [{ id: 1 }, { id: 2, concluidaEm: '2026-01-01' }, { id: 3 }]);
    const page = create(); await page.load();
    page.newColumn = 'Revisão'; await page.addColumn();
    const id = page.board().columns[3].id;
    page.board.set({ ...page.board(), positions: { 1: id, 2: id, 3: 'progress', 4: id } });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await page.deleteColumn(id);
    await page.load();
    expect(page.board().positions).toEqual({ 1: 'pending', 2: 'done', 3: 'progress' });
    expect(page.columns()).toHaveLength(3);
    expect(page.tasks()).toHaveLength(3);
  });

  it('protects defaults and keeps the column on cancellation or save failure', async () => {
    const page = create(); await page.load();
    page.newColumn = 'Revisão'; await page.addColumn();
    const before = page.board();
    const id = before.columns[3].id;
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    for (const column of before.columns) await page.deleteColumn(column.id);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(storage.save).toHaveBeenCalledTimes(1);
    confirm.mockReturnValue(true);
    storage.save.mockRejectedValueOnce(new Error('Falha'));
    await page.deleteColumn(id);
    expect(page.board()).toBe(before);
    expect(page.error()).toBe('Falha');
    expect(page.saving()).toBe(false);
    await page.deleteColumn(id);
    expect(page.columns()).toHaveLength(3);
  });
});
