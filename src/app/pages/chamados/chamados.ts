import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { localDateKey, recordDay } from '../../core/models/local-date';
import {
  defaultTicketStatuses, isOpenTicket, searchText, SupportTicket, TicketPhase, ticketPhase, TicketStatusOption,
} from '../../core/models/support-ticket';
import { WorkspaceSettingsService } from '../../core/services/workspace-settings';
import { WorkspaceStorageService } from '../../core/services/workspace-storage';

type CatalogField = 'categorias' | 'tipos' | 'responsaveis';
type TicketCatalog = Record<CatalogField, string[]> & { status: TicketStatusOption[] };
type TicketForm = Omit<SupportTicket, 'id' | 'createdAt' | 'phase' | 'primeiroContato' | 'inicioAtendimento' | 'resolucao' | 'encerradoEm'>;

const catalogDefaults = (): TicketCatalog => ({
  categorias: [],
  tipos: ['Incidente', 'Requisição de serviço', 'Dúvida/Orientação', 'Melhoria', 'Instalação/Configuração'],
  responsaveis: [],
  status: [...defaultTicketStatuses],
});

const emptyForm = (): TicketForm => ({
  solicitante: '', empresa: '', setor: '', canal: 'Presencial', tipo: '', categoria: '',
  titulo: '', descricao: '', prioridade: 'Média', responsavel: '', status: 'Aberto',
  agendadoPara: '', prazo: '', solucao: '', observacoes: '',
});

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-chamados',
  imports: [FormsModule, DatePipe],
  templateUrl: './chamados.html',
  styleUrl: './chamados.css',
})
export class Chamados {
  private readonly storage = inject(WorkspaceStorageService);
  readonly settings = inject(WorkspaceSettingsService);
  private key = '';
  private catalogKey = '';
  readonly tickets = signal<SupportTicket[]>([]);
  readonly catalog = signal(catalogDefaults());
  readonly catalogFields: { key: CatalogField; label: string }[] = [
    { key: 'categorias', label: 'Categorias' },
    { key: 'tipos', label: 'Tipos de chamado' },
    { key: 'responsaveis', label: 'Responsáveis técnicos' },
  ];
  readonly phases: { value: TicketPhase; label: string }[] = [
    { value: 'open', label: 'Em aberto' },
    { value: 'contact', label: 'Primeiro contato' },
    { value: 'service', label: 'Em atendimento' },
    { value: 'waiting', label: 'Aguardando' },
    { value: 'resolved', label: 'Resolvido ou fechado' },
    { value: 'cancelled', label: 'Cancelado' },
  ];
  readonly loading = signal(true);
  readonly ready = signal(false);
  readonly busy = signal(false);
  readonly showSettings = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly editing = signal<string | null>(null);
  form = emptyForm();
  newOption: Record<CatalogField, string> = { categorias: '', tipos: '', responsaveis: '' };
  newStatus = '';
  newPhase: TicketPhase = 'open';

  readonly search = signal('');
  readonly statusFilter = signal('');
  readonly scope = signal('open');
  readonly from = signal('');
  readonly to = signal('');
  readonly invalidPeriod = computed(() => !!this.from() && !!this.to() && this.from() > this.to());
  readonly openCount = computed(() => this.tickets().filter(isOpenTicket).length);
  readonly statusLabels = computed(() => [...new Set([
    ...this.catalog().status.map(option => option.label), ...this.tickets().map(ticket => ticket.status),
  ])]);
  readonly filtered = computed(() => {
    if (this.invalidPeriod()) return [];
    const query = searchText(this.search());
    return this.tickets().filter(ticket => {
      const day = recordDay(ticket.createdAt);
      return (this.scope() !== 'open' || isOpenTicket(ticket))
        && (!this.statusFilter() || ticket.status === this.statusFilter())
        && (!this.from() || day >= this.from())
        && (!this.to() || (!!day && day <= this.to()))
        && searchText([
          ticket.id, ticket.titulo, ticket.solicitante, ticket.setor, ticket.empresa,
          ticket.categoria, ticket.tipo, ticket.responsavel, ticket.descricao,
        ].join(' ')).includes(query);
    });
  });

  constructor() { void this.load(); }

  async load(): Promise<void> {
    this.loading.set(true);
    this.ready.set(false);
    try {
      await this.settings.load();
      [this.key, this.catalogKey] = await Promise.all([
        this.storage.organizationKey('devprado-chamados'),
        this.storage.organizationKey('devprado-chamados-config'),
      ]);
      const [tickets, catalog] = await Promise.all([
        this.storage.load<SupportTicket[]>(this.key, []),
        this.storage.load<TicketCatalog>(this.catalogKey, catalogDefaults()),
      ]);
      if (!Array.isArray(tickets)) throw new Error('Formato de chamados inválido.');
      this.tickets.set(tickets);
      this.catalog.set(catalog);
      if (!this.editing()) this.form.tipo = catalog.tipos[0] ?? '';
      this.ready.set(true);
      this.error.set('');
    } catch (error) {
      this.showError(error, 'Falha ao carregar chamados.');
    } finally {
      this.loading.set(false);
    }
  }

  isKnownCompany(name: string): boolean {
    return name === this.settings.organizationName() || this.settings.companies().some(company => company.name === name);
  }

  configuredStatus(label: string): boolean {
    return this.catalog().status.some(option => option.label === label);
  }

  reset(form?: NgForm): void {
    this.form = { ...emptyForm(), tipo: this.catalog().tipos[0] ?? '' };
    this.editing.set(null);
    form?.resetForm(this.form);
  }

  edit(ticket: SupportTicket, form: NgForm, heading?: HTMLElement): void {
    this.editing.set(ticket.id);
    const date = new Date(ticket.prazo ?? '');
    const prazo = Number.isFinite(date.getTime())
      ? localDateKey(date) + 'T' + date.toTimeString().slice(0, 5) : '';
    this.form = { ...ticket, prazo };
    form.resetForm(this.form);
    heading?.focus();
  }

  clearFilters(): void {
    this.search.set('');
    this.scope.set('open');
    this.statusFilter.set('');
    this.from.set('');
    this.to.set('');
  }

  async addOption(field: CatalogField): Promise<void> {
    const label = this.newOption[field].trim();
    const values = this.catalog()[field];
    if (!label) return;
    if (values.some(value => searchText(value) === searchText(label))) {
      this.showError(null, 'Esse item já está cadastrado.');
      return;
    }
    if (await this.saveCatalog({ ...this.catalog(), [field]: [...values, label] })) this.newOption[field] = '';
  }

  async removeOption(field: CatalogField, label: string): Promise<void> {
    await this.saveCatalog({ ...this.catalog(), [field]: this.catalog()[field].filter(value => value !== label) });
  }

  async addStatus(): Promise<void> {
    const label = this.newStatus.trim();
    if (!label) return;
    if (this.statusLabels().some(value => searchText(value) === searchText(label))) {
      this.showError(null, 'Esse nome de status já está cadastrado ou em uso nos chamados.');
      return;
    }
    const status = [...this.catalog().status, { label, phase: this.newPhase }];
    if (await this.saveCatalog({ ...this.catalog(), status })) this.newStatus = '';
  }

  async removeStatus(label: string): Promise<void> {
    if (label === 'Aberto') return;
    await this.saveCatalog({ ...this.catalog(), status: this.catalog().status.filter(option => option.label !== label) });
  }

  phaseLabel(phase: TicketPhase): string {
    return this.phases.find(option => option.value === phase)?.label ?? phase;
  }

  private async saveCatalog(catalog: TicketCatalog): Promise<boolean> {
    if (!this.ready() || this.busy()) return false;
    this.busy.set(true);
    try {
      await this.storage.save(this.catalogKey, catalog);
      this.catalog.set(catalog);
      this.error.set('');
      this.notice.set('Configurações de chamados salvas.');
      return true;
    } catch (error) {
      this.showError(error, 'Não foi possível salvar as configurações.');
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  async save(form: NgForm): Promise<void> {
    if (form.invalid || !this.ready() || this.busy()) return;
    const previous = this.tickets().find(ticket => ticket.id === this.editing());
    if (this.editing() && !previous) return;
    const prazo = this.form.prazo ? new Date(this.form.prazo) : null;
    if (prazo && !Number.isFinite(prazo.getTime())) {
      this.showError(null, 'Informe um prazo válido para o chamado.');
      return;
    }
    const now = new Date().toISOString();
    const phase = previous?.status === this.form.status
      ? ticketPhase(previous)
      : this.catalog().status.find(option => option.label === this.form.status)?.phase ?? 'open';
    const ticket: SupportTicket = {
      ...this.form,
      id: previous?.id ?? `CH-${new Date(now).getFullYear()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      createdAt: previous?.createdAt ?? now,
      prazo: prazo?.toISOString(),
      categoria: this.form.categoria.trim(),
      tipo: this.form.tipo.trim(),
      responsavel: this.form.responsavel.trim(),
      phase,
      primeiroContato: previous?.primeiroContato || (phase === 'contact' || phase === 'service' ? now : ''),
      inicioAtendimento: previous?.inicioAtendimento || (phase === 'service' ? now : ''),
      resolucao: previous?.resolucao || (phase === 'resolved' ? now : ''),
      encerradoEm: previous?.encerradoEm || previous?.resolucao || (phase === 'resolved' || phase === 'cancelled' ? now : ''),
    };
    if (isOpenTicket(ticket)) {
      ticket.resolucao = '';
      ticket.encerradoEm = '';
    }
    const next = previous ? this.tickets().map(item => item.id === ticket.id ? ticket : item) : [ticket, ...this.tickets()];
    if (await this.saveTickets(next, previous ? 'Chamado atualizado.' : 'Chamado aberto e salvo.')) this.reset(form);
  }

  async remove(ticket: SupportTicket, form: NgForm): Promise<void> {
    if (await this.saveTickets(this.tickets().filter(item => item.id !== ticket.id), 'Chamado removido.')) {
      if (this.editing() === ticket.id) this.reset(form);
    }
  }

  private async saveTickets(next: SupportTicket[], notice: string): Promise<boolean> {
    if (!this.ready() || this.busy()) return false;
    this.busy.set(true);
    try {
      await this.storage.save(this.key, next);
      this.tickets.set(next);
      this.error.set('');
      this.notice.set(notice);
      return true;
    } catch (error) {
      this.showError(error, 'Não foi possível salvar o chamado.');
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  private showError(error: unknown, fallback: string): void {
    this.notice.set('');
    this.error.set(error instanceof Error ? error.message : fallback);
  }
}
