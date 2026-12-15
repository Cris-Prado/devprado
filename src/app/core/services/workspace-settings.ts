import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { AuthService } from './auth';
import { SupabaseService } from './supabase';
import { WorkspaceStorageService } from './workspace-storage';
import type { DeadlinePreferences } from '../models/overdue-notice';
import { databaseError } from './database-error';

export type ThemeMode = 'light' | 'dark';
export type AccentColor = 'purple' | 'blue' | 'green' | 'rose';
export interface ModulePreference { visible: boolean; label: string; }
export interface UserPreferences {
  theme: ThemeMode;
  accent: AccentColor;
  modules: Record<string, ModulePreference>;
  notifications?: DeadlinePreferences;
}
export interface Organization { id: string; name: string; role: string; logo?: string | null; }
export interface ClientCompany { id: string; name: string; document: string; contact: string; email: string; created_at?: string; }

const defaults: UserPreferences = {
  theme: 'light', accent: 'purple',
  modules: {
    dashboard: { visible: true, label: 'Dashboard' },
    tarefas: { visible: true, label: 'Tarefas' },
    kanban: { visible: true, label: 'Kanban' },
    anotacoes: { visible: true, label: 'Anotações' },
    agenda: { visible: true, label: 'Agenda' },
    chamados: { visible: true, label: 'Chamados' },
  },
};
const accents: Record<AccentColor, [string, string]> = {
  purple: ['#7357e8', '#eee9ff'], blue: ['#2563eb', '#dbeafe'],
  green: ['#0f9f78', '#d1fae5'], rose: ['#e04f83', '#ffe4ed'],
};

@Injectable({ providedIn: 'root' })
export class WorkspaceSettingsService {
  private readonly auth = inject(AuthService);
  private readonly supabase = inject(SupabaseService).client;
  private readonly storage = inject(WorkspaceStorageService);
  private readonly document = inject(DOCUMENT);
  private readonly generation = this.auth.generation;
  private readonly abort = new AbortController();
  readonly organization = signal<Organization | null>(null);
  readonly companies = signal<ClientCompany[]>([]);
  readonly preferences = signal<UserPreferences>(defaults);
  readonly organizationName = computed(() => this.organization()?.name || 'DevPrado');
  readonly isAdmin = computed(() => ['owner', 'admin'].includes(this.organization()?.role ?? ''));
  readonly ready = signal(false);
  readonly error = signal('');
  private loading: Promise<void> | null = null;
  private preferenceWrites = Promise.resolve();

  constructor() {
    const unsubscribe = this.auth.onSessionChange(() => {
      this.abort.abort();
      this.organization.set(null);
      this.companies.set([]);
      this.preferences.set(defaults);
      this.ready.set(false);
      this.error.set('');
      this.loading = null;
      this.applyAppearance();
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

  load(): Promise<void> {
    try { this.assertSession(); } catch (error) { return Promise.reject(error); }
    if (this.ready()) return Promise.resolve();
    if (this.loading) return this.loading;
    const request = this.loadInternal();
    this.loading = request;
    void request.finally(() => { if (this.loading === request) this.loading = null; });
    return request;
  }

  private async loadInternal(): Promise<void> {
    try {
      this.error.set('');
      await this.auth.ready;
      this.assertSession();
      const { data, error } = await this.supabase.rpc('get_or_create_default_organization')
        .setHeader('Authorization', this.authorization()).abortSignal(this.abort.signal);
      this.assertSession();
      if (error) throw databaseError(error);
      const row = Array.isArray(data) ? data[0] : data;
      if (!row?.id || !row.role) throw new Error('Não foi possível identificar a organização ativa.');
      const { data: identity, error: logoError } = await this.supabase.from('organizations')
        .select('logo_data').eq('id', row.id).abortSignal(this.abort.signal).single()
        .setHeader('Authorization', this.authorization());
      this.assertSession();
      this.organization.set({ id: row.id, name: row.name, role: row.role,
        logo: logoError ? undefined : identity?.logo_data });

      const key = await this.storage.userKey('devprado-preferences');
      const saved = await this.storage.load<UserPreferences>(key, defaults);
      this.assertSession();
      this.preferences.set(this.normalizePreferences(saved));
      this.applyAppearance();
      await this.loadCompanies();
      this.assertSession();
      this.ready.set(true);
    } catch (e) {
      if (!this.auth.isCurrent(this.generation)) return;
      this.organization.set(null);
      this.companies.set([]);
      this.error.set(e instanceof Error ? e.message : 'Não foi possível carregar as configurações do banco de dados.');
    }
  }

  private normalizePreferences(value: Partial<UserPreferences> | null): UserPreferences {
    const modules = { ...defaults.modules, ...(value?.modules ?? {}) };
    return { theme: value?.theme === 'dark' ? 'dark' : 'light',
      accent: value?.accent && value.accent in accents ? value.accent : 'purple', modules, notifications: value?.notifications };
  }

  savePreferences(update: (current: UserPreferences) => UserPreferences): Promise<void> {
    const write = this.preferenceWrites.then(async () => {
      const key = await this.storage.userKey('devprado-preferences');
      this.assertSession();
      const normalized = this.normalizePreferences(update(this.preferences()));
      await this.storage.save(key, normalized);
      this.assertSession();
      this.preferences.set(normalized);
      this.applyAppearance();
    });
    this.preferenceWrites = write.catch(() => {});
    return write;
  }

  applyAppearance(): void {
    const prefs = this.preferences();
    this.document.documentElement.setAttribute('data-theme', prefs.theme);
    const [accent, background] = accents[prefs.accent];
    this.document.documentElement.style.setProperty('--accent', accent);
    this.document.documentElement.style.setProperty('--accent-bg', background);
  }

  async saveIdentity(name: string, logo?: string | null): Promise<void> {
    this.assertSession();
    const current = this.organization();
    const clean = name.trim();
    if (!current || !clean) throw new Error('Informe um nome válido para a organização.');
    if (!this.isAdmin()) throw new Error('Sem permissão para alterar a identidade.');
    const fields = logo === undefined ? { name: clean } : { name: clean, logo_data: logo };
    const { data, error } = await this.supabase.from('organizations').update(fields)
      .eq('id', current.id).select('id,name,logo_data').abortSignal(this.abort.signal).single()
      .setHeader('Authorization', this.authorization());
    this.assertSession();
    if (error) throw databaseError(error);
    this.organization.set({ ...current, name: data.name, logo: data.logo_data });
  }

  async loadCompanies(): Promise<void> {
    this.assertSession();
    const org = this.organization();
    if (!org) return;
    const { data, error } = await this.supabase.from('organization_companies')
      .select('id,name,document,contact,email,created_at').eq('organization_id', org.id).order('name')
      .setHeader('Authorization', this.authorization()).abortSignal(this.abort.signal);
    this.assertSession();
    if (error) throw databaseError(error);
    this.companies.set((data ?? []) as ClientCompany[]);
  }

  async saveCompany(company: Partial<ClientCompany>): Promise<void> {
    this.assertSession();
    const org = this.organization();
    if (!org) throw new Error('Organização não encontrada.');
    const payload = { name: company.name?.trim() ?? '', document: company.document?.trim() ?? '',
      contact: company.contact?.trim() ?? '', email: company.email?.trim().toLowerCase() ?? '' };
    if (!payload.name) throw new Error('Informe o nome da empresa.');
    if (company.id) {
      const { error } = await this.supabase.from('organization_companies').update(payload)
        .eq('id', company.id).eq('organization_id', org.id)
        .setHeader('Authorization', this.authorization()).abortSignal(this.abort.signal);
      this.assertSession();
      if (error) throw databaseError(error);
    } else {
      const { error } = await this.supabase.from('organization_companies')
        .insert({ ...payload, organization_id: org.id })
        .setHeader('Authorization', this.authorization()).abortSignal(this.abort.signal);
      this.assertSession();
      if (error) throw databaseError(error);
    }
    await this.loadCompanies();
  }

  async removeCompany(id: string): Promise<void> {
    this.assertSession();
    const org = this.organization();
    if (!org) return;
    const { error } = await this.supabase.from('organization_companies').delete()
      .eq('id', id).eq('organization_id', org.id)
      .setHeader('Authorization', this.authorization()).abortSignal(this.abort.signal);
    this.assertSession();
    if (error) throw databaseError(error);
    this.companies.update(items => items.filter(item => item.id !== id));
  }

  moduleVisible(key: string): boolean { return this.preferences().modules[key]?.visible ?? true; }
  moduleLabel(key: string, fallback: string): string { return this.preferences().modules[key]?.label?.trim() || fallback; }
}

