import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ClientCompany, ModulePreference, UserPreferences, WorkspaceSettingsService } from '../../core/services/workspace-settings';

@Component({ changeDetection: ChangeDetectionStrategy.Eager, selector: 'app-configuracoes', imports: [FormsModule], templateUrl: './configuracoes.html', styleUrl: './configuracoes.css' })
export class Configuracoes {
  readonly settings = inject(WorkspaceSettingsService);
  readonly tab = signal<'organization'|'companies'|'modules'|'appearance'>('organization');
  readonly busy = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  organizationName = '';
  readonly logoDraft = signal<string | null | undefined>(undefined);
  readonly logo = computed(() => this.logoDraft() === undefined
    ? this.settings.organization()?.logo : this.logoDraft());

  async chooseLogo(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file || !this.settings.isAdmin() || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 5242880) {
        this.error.set('Escolha uma imagem PNG, JPG ou WebP de até 5 MB.');
        return;
      }
      const image = await createImageBitmap(file);
      try {
        const size = 128;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        const ctx = canvas.getContext('2d')!;
        const scale = size / Math.max(image.width, image.height);
        const w = image.width * scale, h = image.height * scale;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(image, (size - w) / 2, (size - h) / 2, w, h);
        const encoded = canvas.toDataURL('image/webp', 0.9);
        if (!encoded.startsWith('data:image/webp;') || encoded.length > 65536) throw Error();
        this.logoDraft.set(encoded);
      } finally { image.close(); }
    } catch {
      this.error.set('Não foi possível preparar o ícone. Tente outra imagem ou navegador.');
    } finally { this.busy.set(false); }
  }

  removeLogo() {
    this.logoDraft.set(null);
    this.error.set('');
    this.notice.set('');
  }
  companyForm: Partial<ClientCompany> = this.emptyCompany();
  readonly editingCompany = signal<string|null>(null);
  readonly modules = computed(() => Object.entries(this.settings.preferences().modules)
    .map(([key, value]) => ({ key, ...value })));

  constructor() {
    void this.initialize();
  }
  async initialize(): Promise<void> {
    await this.settings.load();
    this.organizationName = this.settings.organizationName();
  }
  private emptyCompany(): Partial<ClientCompany> { return { name:'', document:'', contact:'', email:'' }; }
  async saveOrganization(): Promise<void> {
    this.error.set(''); this.notice.set(''); this.busy.set(true);
    try { await this.settings.saveIdentity(this.organizationName, this.logoDraft()); this.logoDraft.set(undefined); this.notice.set('Identidade da organização atualizada.'); }
    catch(e) { this.error.set(e instanceof Error ? e.message : 'Falha ao salvar organização.'); }
    finally { this.busy.set(false); }
  }
  editCompany(company: ClientCompany): void {
    this.companyForm = { ...company }; this.editingCompany.set(company.id);
  }
  cancelCompany(): void { this.companyForm = this.emptyCompany(); this.editingCompany.set(null); }
  async saveCompany(): Promise<void> {
    this.error.set(''); this.notice.set('');
    try {
      await this.settings.saveCompany({ ...this.companyForm, id: this.editingCompany() ?? undefined });
      this.notice.set(this.editingCompany() ? 'Empresa atualizada.' : 'Empresa cadastrada.');
      this.cancelCompany();
    } catch(e) { this.error.set(e instanceof Error ? e.message : 'Não foi possível salvar a empresa.'); }
  }
  async removeCompany(company: ClientCompany): Promise<void> {
    if (!globalThis.confirm('Remover '+company.name+' da organização?')) return;
    try { await this.settings.removeCompany(company.id); this.notice.set('Empresa removida.'); }
    catch(e) { this.error.set(e instanceof Error ? e.message : 'Não foi possível remover.'); }
  }
  async updateAppearance(theme: 'light'|'dark'|null, accent: 'purple'|'blue'|'green'|'rose'|null): Promise<void> {
    await this.persist(current => ({ ...current, theme: theme ?? current.theme, accent: accent ?? current.accent }));
  }
  async updateModule(key: string, patch: Partial<ModulePreference>): Promise<void> {
    await this.persist(current => ({
      ...current,
      modules: { ...current.modules, [key]: { ...current.modules[key], ...patch } },
    }));
  }
  private async persist(update: (current: UserPreferences) => UserPreferences): Promise<void> {
    this.error.set(''); this.notice.set('');
    try { await this.settings.savePreferences(update); this.notice.set('Preferências salvas na sua conta.'); }
    catch(e) { this.error.set(e instanceof Error ? e.message : 'Não foi possível salvar as preferências.'); }
  }
}
