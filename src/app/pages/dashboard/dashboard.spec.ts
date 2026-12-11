import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { WorkspaceStorageService } from '../../core/services/workspace-storage';
import { Dashboard } from './dashboard';

describe('Dashboard cloud data', () => {
  const values = new Map<string, unknown>();
  const storage = {
    userKey: vi.fn(async (key: string) => key + ':test-user'),
    organizationKey: vi.fn(async (key: string) => 'org:test-org:' + key),
    organizationKey: vi.fn(async (key: string) => 'org:test-org:' + key),
    load: vi.fn(async <T>(key: string, fallback: T) => (values.has(key) ? values.get(key) : fallback) as T),
  };
  beforeEach(() => { values.clear(); vi.clearAllMocks(); TestBed.configureTestingModule({ imports: [Dashboard], providers: [{ provide: WorkspaceStorageService, useValue: storage }] }); });
  it('counts tasks using their Kanban columns', async () => {
    values.set('org:test-org:devprado-tarefas', [{ id: 1 }, { id: 2 }]);
    values.set('org:test-org:devprado-kanban', {
      columns: [{ id: 'pending', name: 'Pendente' }, { id: 'done', name: 'Concluído' }],
      positions: { '2': 'done' },
    });
    const component = TestBed.createComponent(Dashboard).componentInstance;
    await component.load();
    expect(component.counts().pending).toBe(1);
    expect(component.counts().done).toBe(1);
  });
});
