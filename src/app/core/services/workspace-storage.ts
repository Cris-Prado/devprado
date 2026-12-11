import { Injectable, inject } from '@angular/core';
import { AuthService } from './auth';
import { SupabaseService } from './supabase';

interface OrganizationScope { organizationId: string; dataKey: string; }

@Injectable({ providedIn: 'root' })
export class WorkspaceStorageService {
  private readonly auth = inject(AuthService);
  private readonly supabase = inject(SupabaseService).client;
  private cachedOrganization: { userId: string; organizationId: string } | null = null;
  private organizationRequest: Promise<string> | null = null;

  async userKey(prefix: string): Promise<string> { return prefix + ':' + await this.userId(); }

  async organizationKey(prefix: string): Promise<string> {
    const organizationId = await this.organizationId();
    return 'org:' + organizationId + ':' + prefix;
  }

  private async userId(): Promise<string> {
    await this.auth.ready;
    const id = this.auth.user()?.id;
    if (!id) throw new Error('Sessão expirada. Entre novamente para acessar seus dados.');
    return id;
  }

  private async organizationId(): Promise<string> {
    const userId = await this.userId();
    if (this.cachedOrganization?.userId === userId) return this.cachedOrganization.organizationId;
    if (this.organizationRequest) return this.organizationRequest;
    this.organizationRequest = (async () => {
      const { data, error } = await this.supabase.rpc('get_or_create_default_organization');
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      if (!row?.id) throw new Error('Não foi possível identificar a organização ativa.');
      this.cachedOrganization = { userId, organizationId: row.id };
      return row.id as string;
    })();
    try { return await this.organizationRequest; }
    finally { this.organizationRequest = null; }
  }

  private organizationScope(key: string): OrganizationScope | null {
    if (!key.startsWith('org:')) return null;
    const [, organizationId, ...parts] = key.split(':');
    if (!organizationId || !parts.length) return null;
    return { organizationId, dataKey: parts.join(':') };
  }

  async load<T>(key: string, fallback: T): Promise<T> {
    const userId = await this.userId();
    const scope = this.organizationScope(key);
    if (scope) {
      const { data, error } = await this.supabase.from('workspace_data').select('data')
        .eq('organization_id', scope.organizationId).eq('data_key', scope.dataKey).maybeSingle();
      if (error) throw error;
      if (data) return data.data as T;

      // Bring forward the signed-in user's previous private record without deleting it.
      const legacyKey = scope.dataKey + ':' + userId;
      const { data: legacyRecord, error: legacyError } = await this.supabase.from('workspace_data')
        .select('data').eq('user_id', userId).eq('data_key', legacyKey).is('organization_id', null).maybeSingle();
      if (legacyError) throw legacyError;
      if (legacyRecord) {
        await this.saveOrganization(userId, scope, legacyRecord.data);
        return legacyRecord.data as T;
      }

      const local = this.readLegacyLocal<T>(legacyKey);
      if (local !== null) {
        await this.saveOrganization(userId, scope, local);
        return local;
      }
      return fallback;
    }

    const { data, error } = await this.supabase.from('workspace_data').select('data')
      .eq('user_id', userId).eq('data_key', key).is('organization_id', null).maybeSingle();
    if (error) throw error;
    if (data) return data.data as T;

    const legacy = this.readLegacyLocal<T>(key);
    if (legacy !== null) {
      await this.saveWithUser(userId, key, legacy);
      return legacy;
    }
    return fallback;
  }

  async save<T>(key: string, value: T): Promise<void> {
    const userId = await this.userId();
    const scope = this.organizationScope(key);
    if (scope) return this.saveOrganization(userId, scope, value);
    await this.saveWithUser(userId, key, value);
  }

  async remove(key: string): Promise<void> {
    const userId = await this.userId();
    const scope = this.organizationScope(key);
    const query = this.supabase.from('workspace_data').delete();
    const { error } = scope
      ? await query.eq('organization_id', scope.organizationId).eq('data_key', scope.dataKey)
      : await query.eq('user_id', userId).eq('data_key', key).is('organization_id', null);
    if (error) throw error;
  }

  private readLegacyLocal<T>(key: string): T | null {
    try {
      const raw = globalThis.localStorage?.getItem(key);
      return raw === null || raw === undefined ? null : JSON.parse(raw) as T;
    } catch {
      throw new Error('Os dados locais antigos não puderam ser lidos. Eles foram preservados.');
    }
  }

  private async saveOrganization(userId: string, scope: OrganizationScope, value: unknown): Promise<void> {
    const { error } = await this.supabase.from('workspace_data').upsert({
      user_id: userId,
      organization_id: scope.organizationId,
      data_key: scope.dataKey,
      data: value,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'organization_id,data_key' });
    if (error) throw error;
  }

  private async saveWithUser(userId: string, key: string, value: unknown): Promise<void> {
    const { error } = await this.supabase.from('workspace_data').upsert({
      user_id: userId,
      organization_id: null,
      data_key: key,
      data: value,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id,data_key' });
    if (error) throw error;
  }
}
