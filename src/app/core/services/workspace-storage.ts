import { DestroyRef, Injectable, inject } from '@angular/core';
import { Subject } from 'rxjs';
import { AuthService } from './auth';
import { SupabaseService } from './supabase';
import { databaseError } from './database-error';

interface OrganizationScope { organizationId: string; dataKey: string; }

@Injectable({ providedIn: 'root' })
export class WorkspaceStorageService {
  private readonly auth = inject(AuthService);
  private readonly supabase = inject(SupabaseService).client;
  private readonly generation = this.auth.generation;
  private readonly abort = new AbortController();
  private readonly savedKeys = new Subject<string>();
  readonly changes = this.savedKeys.asObservable();
  private cachedOrganization: { userId: string; organizationId: string } | null = null;
  private organizationRequest: Promise<string> | null = null;

  constructor() {
    const unsubscribe = this.auth.onSessionChange(() => {
      this.abort.abort();
      this.cachedOrganization = null;
      this.organizationRequest = null;
    });
    inject(DestroyRef).onDestroy(unsubscribe);
  }

  private assertSession(): void {
    if (!this.auth.isCurrent(this.generation)) throw new Error('A sessão foi alterada. Entre novamente.');
  }
  private authorization(): string {
    this.assertSession();
    const token = this.auth.session()?.access_token;
    if (!token) throw new Error('Sessão expirada. Entre novamente.');
    return `Bearer ${token}`;
  }

  async userKey(prefix: string): Promise<string> {
    const id = await this.userId();
    this.assertSession();
    return prefix + ':' + id;
  }

  async organizationKey(prefix: string): Promise<string> {
    const organizationId = await this.organizationId();
    this.assertSession();
    return 'org:' + organizationId + ':' + prefix;
  }

  private async userId(): Promise<string> {
    await this.auth.ready;
    this.assertSession();
    const id = this.auth.user()?.id;
    if (!id) throw new Error('Sessão expirada. Entre novamente para acessar seus dados.');
    return id;
  }

  private async organizationId(): Promise<string> {
    const userId = await this.userId();
    this.assertSession();
    if (this.cachedOrganization?.userId === userId) return this.cachedOrganization.organizationId;
    if (this.organizationRequest) return this.organizationRequest;
    this.organizationRequest = (async () => {
      const { data, error } = await this.supabase.rpc('get_or_create_default_organization')
        .setHeader('Authorization', this.authorization()).abortSignal(this.abort.signal);
      this.assertSession();
      if (error) throw databaseError(error);
      const row = Array.isArray(data) ? data[0] : data;
      if (!row?.id) throw new Error('Não foi possível identificar a organização ativa.');
      this.cachedOrganization = { userId, organizationId: row.id };
      return row.id as string;
    })();
    const request = this.organizationRequest;
    try { return await request; }
    finally { if (this.organizationRequest === request) this.organizationRequest = null; }
  }

  private organizationScope(key: string): OrganizationScope | null {
    if (!key.startsWith('org:')) return null;
    const [, organizationId, ...parts] = key.split(':');
    if (!organizationId || !parts.length) return null;
    return { organizationId, dataKey: parts.join(':') };
  }

  async load<T>(key: string, fallback: T): Promise<T> {
    const userId = await this.userId();
    this.assertSession();
    const scope = this.organizationScope(key);
    if (scope) {
      const { data, error } = await this.supabase.from('workspace_data').select('data')
        .eq('organization_id', scope.organizationId).eq('data_key', scope.dataKey)
        .abortSignal(this.abort.signal).maybeSingle().setHeader('Authorization', this.authorization());
      this.assertSession();
      if (error) throw databaseError(error);
      if (data) return data.data as T;

      // Bring forward the signed-in user's previous private record without deleting it.
      const legacyKey = scope.dataKey + ':' + userId;
      const { data: legacyRecord, error: legacyError } = await this.supabase.from('workspace_data')
        .select('data').eq('user_id', userId).eq('data_key', legacyKey).is('organization_id', null)
        .abortSignal(this.abort.signal).maybeSingle().setHeader('Authorization', this.authorization());
      this.assertSession();
      if (legacyError) throw databaseError(legacyError);
      if (legacyRecord) {
        await this.saveOrganization(scope, legacyRecord.data, true);
        this.assertSession();
        return this.load(key, fallback);
      }

      const local = this.readLegacyLocal<T>(legacyKey);
      if (local !== null) {
        await this.saveOrganization(scope, local, true);
        this.assertSession();
        return this.load(key, fallback);
      }
      return fallback;
    }

    const { data, error } = await this.supabase.from('workspace_data').select('data')
      .eq('user_id', userId).eq('data_key', key).is('organization_id', null)
      .abortSignal(this.abort.signal).maybeSingle().setHeader('Authorization', this.authorization());
    this.assertSession();
    if (error) throw databaseError(error);
    if (data) return data.data as T;

    const legacy = this.readLegacyLocal<T>(key);
    if (legacy !== null) {
      await this.saveWithUser(key, legacy, true);
      this.assertSession();
      return this.load(key, fallback);
    }
    return fallback;
  }

  async save<T>(key: string, value: T): Promise<void> {
    await this.userId();
    this.assertSession();
    const scope = this.organizationScope(key);
    if (scope) await this.saveOrganization(scope, value);
    else await this.saveWithUser(key, value);
    this.savedKeys.next(key);
  }

  async remove(key: string): Promise<void> {
    const userId = await this.userId();
    this.assertSession();
    const scope = this.organizationScope(key);
    const query = this.supabase.from('workspace_data').delete();
    const filtered = scope
      ? query.eq('organization_id', scope.organizationId).eq('data_key', scope.dataKey)
      : query.eq('user_id', userId).eq('data_key', key).is('organization_id', null);
    const { error } = await filtered.setHeader('Authorization', this.authorization()).abortSignal(this.abort.signal);
    this.assertSession();
    if (error) throw databaseError(error);
    this.savedKeys.next(key);
  }

  private readLegacyLocal<T>(key: string): T | null {
    try {
      const raw = globalThis.localStorage?.getItem(key);
      return raw === null || raw === undefined ? null : JSON.parse(raw) as T;
    } catch {
      throw new Error('Os dados locais antigos não puderam ser lidos. Eles foram preservados.');
    }
  }

  private async saveOrganization(scope: OrganizationScope, value: unknown, ifMissing = false): Promise<void> {
    this.assertSession();
    const { error } = await this.supabase.rpc('save_workspace_data', {
      p_organization_id: scope.organizationId, p_data_key: scope.dataKey, p_data: value, p_if_missing: ifMissing,
    }).setHeader('Authorization', this.authorization()).abortSignal(this.abort.signal);
    this.assertSession();
    if (error) throw databaseError(error);
  }

  private async saveWithUser(key: string, value: unknown, ifMissing = false): Promise<void> {
    this.assertSession();
    const { error } = await this.supabase.rpc('save_workspace_data', {
      p_organization_id: null, p_data_key: key, p_data: value, p_if_missing: ifMissing,
    }).setHeader('Authorization', this.authorization()).abortSignal(this.abort.signal);
    this.assertSession();
    if (error) throw databaseError(error);
  }
}
