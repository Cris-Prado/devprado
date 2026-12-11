import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject, signal } from '@angular/core';
import { AuthService } from './auth';
import { SupabaseService } from './supabase';
import { WorkspaceStorageService } from './workspace-storage';

export type ThemeMode = 'light' | 'dark';
export type AccentColor = 'purple' | 'blue' | 'green' | 'rose';
export interface ModulePreference { visible: boolean; label: string; }
export interface UserPreferences {
  theme: ThemeMode;
  accent: AccentColor;
  modules: Record<string, ModulePreference>;
}
export interface Organization { id: string; name: string; role: string; }
export interface ClientCompany { id: string; name: string; document: string; contact: string; email: string; created_at?: string; }

const defaults: UserPreferences = {
  theme: 'light', accent: 'purple',
  modules: {
    dashboard: { visible: true, label: 'Dashboard' },
    tarefas: { visible: true, label: 'Tarefas' },
    kanban: { visible: true, label: 'Kanban' },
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
  readonly organization = signal<Organization | null>(null);
  readonly companies = signal<ClientCompany[]>([]);
  readonly preferences = signal<UserPreferences>(defaults);
  readonly organizationName = computed(() => this.organization()?.name || 'DevPrado');
  readonly isAdmin = computed(() => ['owner', 'admin'].includes(this.organization()?.role ?? ''));
  readonly ready = signal(false);
  readonly error = signal('');
  private loading: Promise<void> | null = null;

  load(): Promise<void> {
    if (this.ready()) return Promise.resolve();
    if (this.loading) return this.loading;
    this.loading = this.loadInternal();
    return this.loading;
  }

  private async loadInternal(): Promise<void> {
    try {
      await this.auth.ready;
      const { data, error } = await this.supabase.rpc('get_or_create_default_organization');
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      if (row?.id) this.organization.set({ id: row.id, name: row.name, role: row.role ?? 'owner' });
      const key = await this.storage.userKey('devprado-preferences');
      const saved = await this.storage.load<UserPreferences>(key, defaults);
      this.preferences.set(this.normalizePreferences(saved));
      this.applyAppearance();
      await this.loadCompanies();
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Não foi possível carregar as configurações.');
    } finally {
      this.ready.set(true);
    }
  }

  private normalizePreferences(value: Partial<UserPreferences> | null): UserPreferences {
    const modules = { ...defaults.modules, ...(value?.modules ?? {}) };
    return { theme: value?.theme === 'dark' ? 'dark' : 'light',
      accent: value?.accent && value.accent in accents ? value.accent : 'purple', modules };
  }

  async savePreferences(next: UserPreferences): Promise<void> {
    const normalized = this.normalizePreferences(next);
    const key = await this.storage.userKey('devprado-preferences');
    await this.storage.save(key, normalized);
    this.preferences.set(normalized);
    this.applyAppearance();
  }

  applyAppearance(): void {
    const prefs = this.preferences();
    this.document.documentElement.setAttribute('data-theme', prefs.theme);
    const [accent, background] = accents[prefs.accent];
    this.document.documentElement.style.setProperty('--accent', accent);
    this.document.documentElement.style.setProperty('--accent-bg', background);
  }

  async renameOrganization(name: string): Promise<void> {
    const current = this.organization();
    const clean = name.trim();
    if (!current || !clean) throw new Error('Informe um nome válido para a organização.');
    const { data, error } = await this.supabase.from('organizations').update({ name: clean })
      .eq('id', current.id).select('id,name').single();
    if (error) throw error;
    this.organization.set({ ...current, name: data.name });
  }

  async loadCompanies(): Promise<void> {
    const org = this.organization();
    if (!org) return;
    const { data, error } = await this.supabase.from('organization_companies')
      .select('id,name,document,contact,email,created_at').eq('organization_id', org.id).order('name');
    if (error) throw error;
    this.companies.set((data ?? []) as ClientCompany[]);
  }

  async saveCompany(company: Partial<ClientCompany>): Promise<void> {
    const org = this.organization();
    if (!org) throw new Error('Organização não encontrada.');
    const payload = { name: company.name?.trim() ?? '', document: company.document?.trim() ?? '',
      contact: company.contact?.trim() ?? '', email: company.email?.trim().toLowerCase() ?? '' };
    if (!payload.name) throw new Error('Informe o nome da empresa.');
    if (company.id) {
      const { error } = await this.supabase.from('organization_companies').update(payload)
        .eq('id', company.id).eq('organization_id', org.id);
      if (error) throw error;
    } else {
      const { error } = await this.supabase.from('organization_companies')
        .insert({ ...payload, organization_id: org.id });
      if (error) throw error;
    }
    await this.loadCompanies();
  }

  async removeCompany(id: string): Promise<void> {
    const org = this.organization();
    if (!org) return;
    const { error } = await this.supabase.from('organization_companies').delete()
      .eq('id', id).eq('organization_id', org.id);
    if (error) throw error;
    this.companies.update(items => items.filter(item => item.id !== id));
  }

  moduleVisible(key: string): boolean { return this.preferences().modules[key]?.visible ?? true; }
  moduleLabel(key: string, fallback: string): string { return this.preferences().modules[key]?.label?.trim() || fallback; }
}
