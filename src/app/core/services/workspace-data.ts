import { Injectable, inject } from '@angular/core';
import { AuthService } from './auth';
import { SupabaseService } from './supabase';
import { databaseError } from './database-error';

@Injectable({ providedIn: 'root' })
export class WorkspaceDataService {
  private readonly auth = inject(AuthService);
  private readonly supabase = inject(SupabaseService).client;

  async load<T>(key: string, fallback: T, legacyLocalStorageKey?: string): Promise<T> {
    await this.auth.ready;
    const generation = this.auth.generation;
    const userId = this.auth.user()?.id;
    if (!userId) throw new Error('Sua sessão expirou. Entre novamente.');
    const authorization = this.authorization(generation);

    const { data, error } = await this.supabase
      .from('user_workspace_data')
      .select('data')
      .eq('user_id', userId)
      .eq('data_key', key)
      .maybeSingle()
      .setHeader('Authorization', authorization);
    this.authorization(generation);
    if (error) throw databaseError(error);
    if (data) return data.data as T;

    // Migra os dados antigos deste navegador uma única vez, sem apagar a cópia local.
    if (legacyLocalStorageKey?.endsWith(`:${userId}`) && typeof localStorage !== 'undefined') {
      const legacy = localStorage.getItem(legacyLocalStorageKey);
      if (legacy !== null) {
        const parsed = JSON.parse(legacy) as T;
        await this.saveForSession(key, parsed, generation, true);
        const saved = await this.load(key, fallback);
        this.authorization(generation);
        return saved;
      }
    }
    return fallback;
  }

  async save<T>(key: string, value: T): Promise<void> {
    await this.auth.ready;
    await this.saveForSession(key, value, this.auth.generation);
  }

  private authorization(generation: number): string {
    const token = this.auth.session()?.access_token;
    if (!this.auth.isCurrent(generation) || !token) throw new Error('A sessão foi alterada. Entre novamente.');
    return `Bearer ${token}`;
  }

  private async saveForSession<T>(key: string, value: T, generation: number, ifMissing = false): Promise<void> {
    const userId = this.auth.user()?.id;
    if (!userId) throw new Error('Sua sessão expirou. Entre novamente.');
    const authorization = this.authorization(generation);

    const { error } = await this.supabase
      .from('user_workspace_data')
      .upsert(
        { user_id: userId, data_key: key, data: value, updated_at: new Date().toISOString() },
        { onConflict: 'user_id,data_key', ignoreDuplicates: ifMissing },
      )
      .setHeader('Authorization', authorization);
    this.authorization(generation);
    if (error) throw databaseError(error);
  }
}
