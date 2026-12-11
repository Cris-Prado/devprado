import { inject, Injectable, InjectionToken } from '@angular/core';
import { createClient, type Session, type UserAttributes } from '@supabase/supabase-js';
import { environment } from '../../../environments/environment';

export const SUPABASE_CLIENT_FACTORY = new InjectionToken<typeof createClient>(
  'Supabase client factory',
  { providedIn: 'root', factory: () => createClient },
);

@Injectable({ providedIn: 'root' })
export class SupabaseService {
  private readonly createClient = inject(SUPABASE_CLIENT_FACTORY);
  readonly client = this.createClient(
    environment.supabaseUrl,
    environment.supabaseKey,
    {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        flowType: 'pkce',
        detectSessionInUrl: false,
      },
    },
  );

  async verifyPassword(email: string, password: string) {
    const client = this.createClient(environment.supabaseUrl, environment.supabaseKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        storageKey: `password-check-${crypto.randomUUID()}`,
      },
    });
    try {
      const result = await client.auth.signInWithPassword({ email, password });
      if (!result.error && result.data.session) {
        const { error } = await client.auth.signOut({ scope: 'local' });
        if (error) throw new Error('Não foi possível encerrar a verificação de senha.', { cause: error });
      }
      return result;
    } finally {
      await client.auth.dispose();
    }
  }

  async updateProfileForSession(session: Session, attributes: UserAttributes, assertCurrent: () => void) {
    const temporaryKey = `profile-${crypto.randomUUID()}`;
    const primaryKey = `sb-${new URL(environment.supabaseUrl).hostname.split('.')[0]}-auth-token`;
    const memory = new Map<string, string>();
    // Keep only PKCE verifiers in the primary client's storage, so its callback
    // can finish email confirmation without sharing either client's session.
    const verifierKey = (key: string) =>
      key.startsWith(`${temporaryKey}-`) && key.endsWith('-code-verifier')
        ? primaryKey + key.slice(temporaryKey.length) : null;
    const storage = {
      getItem: (key: string) => {
        const shared = verifierKey(key);
        return shared ? globalThis.localStorage.getItem(shared) : memory.get(key) ?? null;
      },
      setItem: (key: string, value: string) => {
        const shared = verifierKey(key);
        if (shared) {
          assertCurrent();
          globalThis.localStorage.setItem(shared, value);
        } else memory.set(key, value);
      },
      removeItem: (key: string) => {
        const shared = verifierKey(key);
        if (shared) {
          assertCurrent();
          globalThis.localStorage.removeItem(shared);
        } else memory.delete(key);
      },
    };
    const client = this.createClient(environment.supabaseUrl, environment.supabaseKey, {
      auth: {
        persistSession: true, autoRefreshToken: false, detectSessionInUrl: false,
        flowType: 'pkce', storageKey: temporaryKey, storage,
      },
    });
    try {
      const { error } = await client.auth.setSession({
        access_token: session.access_token, refresh_token: session.refresh_token,
      });
      if (error) throw error;
      assertCurrent();
      const result = await client.auth.updateUser(attributes, attributes.email
        ? { emailRedirectTo: `${window.location.origin}/auth/callback` }
        : {});
      assertCurrent();
      return result;
    } finally {
      await client.auth.dispose();
      memory.clear();
    }
  }
}
