import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { WorkspaceStorageService } from '../../core/services/workspace-storage';
import { Kanban } from './kanban';

describe('Kanban cloud persistence', () => {
  const values = new Map<string, unknown>();
  const storage = {
    userKey: vi.fn(async (key: string) => key + ':test-user'),
    organizationKey: vi.fn(async (key: string) => 'org:test-org:' + key),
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
});
