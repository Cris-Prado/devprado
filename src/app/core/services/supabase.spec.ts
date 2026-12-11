import { TestBed } from '@angular/core/testing';
import { SUPABASE_CLIENT_FACTORY, SupabaseService } from './supabase';
import { environment } from '../../../environments/environment';
import { createClient } from '@supabase/supabase-js';

describe('SupabaseService', () => {
  it('configures a persistent PKCE client with explicit callback handling', () => {
    const client = { auth: {} };
    const createClient = vi.fn().mockReturnValue(client);
    TestBed.configureTestingModule({
      providers: [{ provide: SUPABASE_CLIENT_FACTORY, useValue: createClient }],
    });
    const service = TestBed.inject(SupabaseService);
    expect(createClient).toHaveBeenCalledWith(environment.supabaseUrl, environment.supabaseKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        flowType: 'pkce',
        detectSessionInUrl: false,
      },
    });
    expect(service.client).toBe(client);
  });
  it('updates the captured account in an isolated client and discards stale results', async () => {
    let finish!: (value: any) => void;
    let current = true;
    const isolated = { auth: {
      setSession: vi.fn().mockResolvedValue({ error: null }),
      updateUser: vi.fn().mockReturnValue(new Promise(resolve => finish = resolve)),
      dispose: vi.fn().mockResolvedValue(undefined),
    } };
    const primary = { auth: { updateUser: vi.fn() } };
    const factory = vi.fn().mockReturnValueOnce(primary).mockReturnValueOnce(isolated);
    TestBed.configureTestingModule({ providers: [{ provide: SUPABASE_CLIENT_FACTORY, useValue: factory }] });
    const service = TestBed.inject(SupabaseService);
    const session = { access_token: 'token-A', refresh_token: 'refresh-A' } as any;
    const pending = service.updateProfileForSession(session, { data: { full_name: 'A' } }, () => {
      if (!current) throw new Error('sessão alterada');
    });
    await vi.waitFor(() => expect(isolated.auth.updateUser).toHaveBeenCalled());
    expect(isolated.auth.setSession).toHaveBeenCalledWith({ access_token: 'token-A', refresh_token: 'refresh-A' });
    expect(primary.auth.updateUser).not.toHaveBeenCalled();
    current = false;
    finish({ data: { user: { id: 'A' } }, error: null });
    await expect(pending).rejects.toThrow('sessão alterada');
    expect(isolated.auth.dispose).toHaveBeenCalled();
  });
  it('shares only PKCE verifier storage with the callback client', async () => {
    let options: any;
    const stored = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
      removeItem: (key: string) => stored.delete(key),
    });
    const primaryKey = `sb-${new URL(environment.supabaseUrl).hostname.split('.')[0]}-auth-token`;
    const isolated = { auth: {
      setSession: vi.fn().mockResolvedValue({ error: null }),
      updateUser: vi.fn().mockImplementation(() => {
        options.auth.storage.setItem(options.auth.storageKey, 'temporary-session');
        options.auth.storage.setItem(`${options.auth.storageKey}-flow-test-code-verifier`, 'verifier');
        return Promise.resolve({ data: { user: null }, error: null });
      }),
      dispose: vi.fn().mockResolvedValue(undefined),
    } };
    const factory = vi.fn().mockReturnValueOnce({ auth: {} }).mockImplementation((_url, _key, value) => {
      options = value;
      return isolated;
    });
    TestBed.configureTestingModule({ providers: [{ provide: SUPABASE_CLIENT_FACTORY, useValue: factory }] });
    const service = TestBed.inject(SupabaseService);
    await service.updateProfileForSession({ access_token: 'A', refresh_token: 'R' } as any, { email: 'a@example.com' }, () => {});
    expect(localStorage.getItem(`${primaryKey}-flow-test-code-verifier`)).toBe('verifier');
    expect(localStorage.getItem(primaryKey)).toBeNull();
    expect(localStorage.getItem(options.auth.storageKey)).toBeNull();
    localStorage.removeItem(`${primaryKey}-flow-test-code-verifier`);
    vi.unstubAllGlobals();
  });
  it('lets the real auth client exchange the email confirmation PKCE code', async () => {
    const stored = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
      removeItem: (key: string) => stored.delete(key),
    });
    const user = { id: 'user-A', aud: 'authenticated', role: 'authenticated',
      email: 'a@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
    const base64url = (value: string) => btoa(value).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
    const token = `${base64url('{}')}.${base64url(JSON.stringify({
      sub: user.id, session_id: 'session-A', exp: Math.floor(Date.now() / 1000) + 3600,
    }))}.c2ln`;
    const session = { access_token: token, refresh_token: 'refresh-A', token_type: 'bearer' as const,
      expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user };
    let updateBody: any;
    let exchangedVerifier = '';
    const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/auth/v1/user') && init?.method === 'PUT') {
        updateBody = JSON.parse(String(init.body));
        return new Response(JSON.stringify(user), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (url.includes('/auth/v1/user')) {
        return new Response(JSON.stringify(user), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (url.includes('grant_type=pkce')) {
        exchangedVerifier = JSON.parse(String(init?.body)).code_verifier;
        return new Response(JSON.stringify(session), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    const factory: typeof createClient = (url, key, options) => createClient(url, key, {
      ...options, global: { ...options?.global, fetch },
    });
    TestBed.configureTestingModule({ providers: [{ provide: SUPABASE_CLIENT_FACTORY, useValue: factory }] });
    const service = TestBed.inject(SupabaseService);
    try {
      const result = await service.updateProfileForSession(session, { email: 'new@example.com' }, () => {});
      expect(result.error).toBeNull();
      expect(updateBody.code_challenge).toBeTruthy();
      const exchange = await service.client.auth.exchangeCodeForSession('confirmation-code');
      expect(exchange.error).toBeNull();
      expect(exchangedVerifier).toBeTruthy();
    } finally {
      await service.client.auth.dispose();
      vi.unstubAllGlobals();
    }
  });
});
