import { TestBed } from '@angular/core/testing';
import { NgForm } from '@angular/forms';
import { vi } from 'vitest';
import { WorkspaceStorageService } from '../../core/services/workspace-storage';
import { Tarefas } from './tarefas';

describe('Tarefas cloud persistence', () => {
  const values = new Map<string, unknown>();
  const storage = {
    userKey: vi.fn(async (key: string) => key + ':test-user'),
    organizationKey: vi.fn(async (key: string) => 'org:test-org:' + key),
    organizationKey: vi.fn(async (key: string) => 'org:test-org:' + key),
    load: vi.fn(async <T>(key: string, fallback: T) => (values.has(key) ? values.get(key) : fallback) as T),
    save: vi.fn(async (key: string, value: unknown) => { values.set(key, value); }),
  };
  beforeEach(() => {
    values.clear(); vi.clearAllMocks();
    TestBed.configureTestingModule({ providers: [{ provide: WorkspaceStorageService, useValue: storage }] });
  });
  const create = () => TestBed.runInInjectionContext(() => new Tarefas());
  const form = () => ({ invalid: false, resetForm: vi.fn() }) as unknown as NgForm;

  it('loads tasks from cloud storage', async () => {
    values.set('org:test-org:devprado-tarefas', [{ id: 1, titulo: 'Entrega', descricao: 'Revisar', dataInicio: '2026-11-18', prioridade: 'Alta' }]);
    const page = create(); await page.load();
    expect(page.tarefas()).toHaveLength(1);
  });
  it('saves new tasks to cloud storage', async () => {
    const page = create(); await page.load();
    page.titulo = 'Entrega'; page.descricao = 'Revisar'; page.dataInicio = '2026-11-18';
    await page.adicionar(form());
    expect(storage.save).toHaveBeenCalledWith('org:test-org:devprado-tarefas', expect.arrayContaining([
      expect.objectContaining({ titulo: 'Entrega' }),
    ]));
  });
  it('keeps the task list unchanged when cloud save fails', async () => {
    const page = create(); await page.load();
    storage.save.mockRejectedValueOnce(new Error('offline'));
    page.titulo = 'Entrega'; page.descricao = 'Revisar'; page.dataInicio = '2026-11-18';
    await page.adicionar(form());
    expect(page.tarefas()).toEqual([]);
    expect(page.storageError()).toContain('offline');
  });
});
