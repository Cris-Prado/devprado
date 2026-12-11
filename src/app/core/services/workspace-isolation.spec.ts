import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService } from './auth';
import { SupabaseService } from './supabase';
import { WorkspaceSettingsService } from './workspace-settings';
import { WorkspaceStorageService } from './workspace-storage';

describe('isolamento entre sessões', () => {
  let generation: number;
  let user: ReturnType<typeof signal<{ id: string } | null>>;
  let session: ReturnType<typeof signal<{ access_token: string } | null>>;
  let listeners: Set<() => void>;
  let requests: { authorization: string; abort: AbortSignal | undefined; resolve: (value: any) => void }[];
  let auth: any;
  let client: any;

  function changeAccount(id: string): void {
    generation++;
    user.set({ id });
    session.set({ access_token: `token-${id}` });
    listeners.forEach(listener => listener());
  }

  beforeEach(() => {
    generation = 1;
    user = signal<{ id: string } | null>({ id: 'A' });
    session = signal<{ access_token: string } | null>({ access_token: 'token-A' });
    listeners = new Set();
    requests = [];
    auth = {
      ready: Promise.resolve(), user, session,
      get generation() { return generation; },
      isCurrent: (value: number) => value === generation && !!user(),
      onSessionChange: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
    client = {
      rpc: vi.fn(() => {
        const request = { authorization: '', abort: undefined as AbortSignal | undefined, resolve: (_value: any) => {} };
        const promise = new Promise(resolve => request.resolve = resolve);
        requests.push(request);
        const builder = {
          setHeader: (_name: string, value: string) => { request.authorization = value; return builder; },
          abortSignal: (value: AbortSignal) => { request.abort = value; return builder; },
          then: promise.then.bind(promise),
        };
        return builder;
      }),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: auth },
        { provide: SupabaseService, useValue: { client } },
      ],
    });
  });

  it('descarta respostas antigas e não reutiliza organização entre contas', async () => {
    const oldStorage = TestBed.inject(WorkspaceStorageService);
    const old = oldStorage.organizationKey('tasks');
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0].authorization).toBe('Bearer token-A');
    changeAccount('B');
    expect(requests[0].abort?.aborted).toBe(true);
    const newStorage = TestBed.runInInjectionContext(() => new WorkspaceStorageService());
    const current = newStorage.organizationKey('tasks');
    await vi.waitFor(() => expect(requests).toHaveLength(2));
    expect(requests[1].authorization).toBe('Bearer token-B');
    requests[1].resolve({ data: [{ id: 'org-B' }], error: null });
    await expect(current).resolves.toBe('org:org-B:tasks');
    requests[0].resolve({ data: [{ id: 'org-A' }], error: null });
    await expect(old).rejects.toThrow('sessão foi alterada');
    await expect(oldStorage.save('org:org-B:tasks', ['dados antigos'])).rejects.toThrow('sessão foi alterada');
    expect(client.rpc).toHaveBeenCalledTimes(2);
  });

  it('limpa configurações e ignora carregamento pendente quando a conta muda', async () => {
    const settings = TestBed.inject(WorkspaceSettingsService);
    settings.organization.set({ id: 'org-A', name: 'Empresa A', role: 'owner' });
    settings.companies.set([{ id: '1', name: 'Cliente A', document: '123', contact: '', email: '' }]);
    settings.preferences.update(value => ({ ...value, theme: 'dark' }));
    settings.applyAppearance();
    const loading = settings.load();
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    changeAccount('B');
    expect(settings.organization()).toBeNull();
    expect(settings.companies()).toEqual([]);
    expect(settings.preferences().theme).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(settings.ready()).toBe(false);
    requests[0].resolve({ data: [{ id: 'org-A', name: 'Empresa A', role: 'owner' }], error: null });
    await loading;
    expect(settings.organization()).toBeNull();
    expect(settings.ready()).toBe(false);
  });
});
