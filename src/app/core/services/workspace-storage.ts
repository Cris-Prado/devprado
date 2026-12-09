import { Injectable, inject } from '@angular/core';
import { AuthService } from './auth';
import { SupabaseService } from './supabase';

@Injectable({ providedIn: 'root' })
export class WorkspaceStorageService {
  private readonly auth = inject(AuthService);
  private readonly supabase = inject(SupabaseService).client;

  async userKey(prefix: string): Promise<string> { return prefix + ':' + await this.userId(); }

  private async userId(): Promise<string> {
    await this.auth.ready;
    const id = this.auth.user()?.id;
    if (!id) throw new Error('Sessão expirada. Entre novamente para acessar seus dados.');
    return id;
  }

  async load<T>(key: string, fallback: T): Promise<T> {
    const userId = await this.userId();
    const { data, error } = await this.supabase
      .from('workspace_data')
      .select('data')
      .eq('user_id', userId)
      .eq('data_key', key)
      .maybeSingle();
    if (error) throw error;
    if (data) return data.data as T;

    // Migração única: importa dados antigos deste navegador quando ainda não existem na nuvem.
    let legacy: T | null = null;
    try {
      const raw = globalThis.localStorage?.getItem(key);
      if (raw !== null && raw !== undefined) legacy = JSON.parse(raw) as T;
    } catch {
      throw new Error('Os dados locais antigos não puderam ser lidos. Eles foram preservados.');
    }
    if (legacy !== null) {
      await this.saveWithUser(userId, key, legacy);
      return legacy;
    }
    return fallback;
  }

  async save<T>(key: string, value: T): Promise<void> {
    const userId = await this.userId();
    await this.saveWithUser(userId, key, value);
  }

  async remove(key: string): Promise<void> {
    const userId = await this.userId();
    const { error } = await this.supabase.from('workspace_data')
      .delete().eq('user_id', userId).eq('data_key', key);
    if (error) throw error;
  }

  private async saveWithUser(userId: string, key: string, value: unknown): Promise<void> {
    const { error } = await this.supabase.from('workspace_data').upsert({
      user_id: userId,
      data_key: key,
      data: value,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id,data_key' });
    if (error) throw error;
  }
}
