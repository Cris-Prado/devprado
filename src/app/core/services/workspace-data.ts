import { Injectable, inject } from '@angular/core';
import { AuthService } from './auth';
import { SupabaseService } from './supabase';

@Injectable({ providedIn: 'root' })
export class WorkspaceDataService {
  private readonly auth = inject(AuthService);
  private readonly supabase = inject(SupabaseService).client;

  async load<T>(key: string, fallback: T, legacyLocalStorageKey?: string): Promise<T> {
    await this.auth.ready;
    const userId = this.auth.user()?.id;
    if (!userId) throw new Error('Sua sessão expirou. Entre novamente.');

    const { data, error } = await this.supabase
      .from('user_workspace_data')
      .select('data')
      .eq('user_id', userId)
      .eq('data_key', key)
      .maybeSingle();
    if (error) throw error;
    if (data) return data.data as T;

    // Migra os dados antigos deste navegador uma única vez, sem apagar a cópia local.
    if (legacyLocalStorageKey && typeof localStorage !== 'undefined') {
      const legacy = localStorage.getItem(legacyLocalStorageKey);
      if (legacy !== null) {
        const parsed = JSON.parse(legacy) as T;
        await this.save(key, parsed);
        return parsed;
      }
    }
    return fallback;
  }

  async save<T>(key: string, value: T): Promise<void> {
    await this.auth.ready;
    const userId = this.auth.user()?.id;
    if (!userId) throw new Error('Sua sessão expirou. Entre novamente.');

    const { error } = await this.supabase
      .from('user_workspace_data')
      .upsert(
        { user_id: userId, data_key: key, data: value, updated_at: new Date().toISOString() },
        { onConflict: 'user_id,data_key' },
      );
    if (error) throw error;
  }
}
