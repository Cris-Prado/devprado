import { DOCUMENT } from '@angular/common';
import { Component, EventEmitter, HostListener, Input, Output, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { WorkspaceSettingsService } from '../../core/services/workspace-settings';
import { WorkspaceStorageService } from '../../core/services/workspace-storage';

interface SearchResult { title: string; detail: string; path: string; kind: string; }
interface TicketSearch { id?: string; titulo?: string; solicitante?: string; empresa?: string; status?: string; }\ninterface RecordSearch { titulo?: string; descricao?: string; data?: string; hora?: string; }

@Component({
  selector: 'app-navbar',
  imports: [RouterLink],
  templateUrl: './navbar.html',
  styleUrl: './navbar.css',
})
export class Navbar {
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly settings = inject(WorkspaceSettingsService);
  private readonly storage = inject(WorkspaceStorageService);
  readonly query = signal('');
  readonly profileOpen = signal(false);
  readonly searchReady = signal(false);
  readonly tickets = signal<TicketSearch[]>([]);\n  readonly records = signal<{ title: string; detail: string; path: string; kind: string; }[]>([]);
  readonly results = computed<SearchResult[]>(() => {
    const q = this.query().trim().toLocaleLowerCase();
    if (q.length < 2) return [];
    const matches: SearchResult[] = [];
    const menu = [
      { title: 'Dashboard', path: '/dashboard', detail: 'Visão geral' },
      { title: 'Tarefas', path: '/tarefas', detail: 'Planejamento e prazos' },
      { title: 'Kanban', path: '/kanban', detail: 'Quadro de atividades' },
      { title: 'Agenda', path: '/agenda', detail: 'Compromissos e histórico' },
      { title: this.settings.moduleLabel('chamados', 'Chamados'), path: '/chamados', detail: 'Central de atendimento' },
      { title: 'Configurações', path: '/configuracoes', detail: 'Organização e preferências' },
      { title: 'Editar perfil', path: '/perfil', detail: 'Conta e segurança' },
    ];
    for (const item of menu) if ((item.title+' '+item.detail).toLocaleLowerCase().includes(q)) matches.push({ ...item, kind: 'Menu' });
    for (const company of this.settings.companies()) {
      if ((company.name+' '+company.document+' '+company.email).toLocaleLowerCase().includes(q))
        matches.push({ title: company.name, detail: company.document || company.email || 'Empresa / cliente', path: '/configuracoes', kind: 'Empresa' });
    }
    for (const record of this.records()) {\n      if ((record.title+' '+record.detail).toLocaleLowerCase().includes(q)) matches.push({ title: record.title, detail: record.detail, path: record.path, kind: record.kind });\n    }\n    for (const ticket of this.tickets()) {
      if ((ticket.id+' '+ticket.titulo+' '+ticket.solicitante+' '+ticket.empresa).toLocaleLowerCase().includes(q))
        matches.push({ title: ticket.titulo || ticket.id || 'Chamado', detail: (ticket.id || '')+' · '+(ticket.status || 'Chamado'), path: '/chamados', kind: 'Chamado' });
    }
    return matches.slice(0, 9);
  });

  readonly darkMode = computed(() => this.settings.preferences().theme === 'dark');

  async toggleTheme(): Promise<void> {
    const current = this.settings.preferences();
    const theme = current.theme === 'dark' ? 'light' : 'dark';
    try { await this.settings.savePreferences({ ...current, theme }); }
    catch { /* Keep the current appearance if persistence fails. */ }
  }

  private async loadSearchIndex(): Promise<void> {
    if (this.searchReady()) return;
    this.searchReady.set(true);
    try {
      await this.settings.load();
      const key = await this.storage.userKey('devprado-chamados');
      this.tickets.set(await this.storage.load<TicketSearch[]>(key, []));\n      const taskKey = await this.storage.userKey('devprado-tarefas');\n      const agendaKey = await this.storage.userKey('devprado-agenda');\n      const [tasks, agenda] = await Promise.all([\n        this.storage.load<RecordSearch[]>(taskKey, []),\n        this.storage.load<RecordSearch[]>(agendaKey, []),\n      ]);\n      this.records.set([\n        ...tasks.map(item => ({ title: item.titulo || 'Tarefa', detail: item.descricao || 'Tarefa cadastrada', path: '/tarefas', kind: 'Tarefa' })),\n        ...agenda.map(item => ({ title: item.titulo || 'Atividade', detail: [item.data, item.hora].filter(Boolean).join(' · '), path: '/agenda', kind: 'Agenda' })),\n      ]);
    } catch { this.tickets.set([]); }
  }

  async onSearch(event: Event): Promise<void> {
    const value = (event.target as HTMLInputElement).value;
    this.query.set(value);
    if (value.trim().length >= 2) await this.loadSearchIndex();
  }
  openResult(result: SearchResult): void {
    this.query.set('');
    this.router.navigateByUrl(result.path);
  }
  clearSearch(): void { this.query.set(''); }
  toggleProfile(): void { this.profileOpen.update(value => !value); }

  @HostListener('document:keydown', ['$event'])
  onShortcut(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      const input = this.document.querySelector<HTMLInputElement>('#global-search');
      input?.focus();
    }
    if (event.key === 'Escape') {
      this.query.set('');
      this.profileOpen.set(false);
    }
  }

  @Input() userName = 'Minha conta';
  @Input() initials = 'CP';
  @Input() menuOpen = false;
  @Output() toggleMenu = new EventEmitter<void>();
}
