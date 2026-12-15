import { computed, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { auditTime, catchError, EMPTY, filter, from, merge, Subject, switchMap, timer } from 'rxjs';
import { DeadlineData, DeadlineModule, deadlineSources, overdueNotices } from '../models/overdue-notice';
import { WorkspaceSettingsService } from './workspace-settings';
import { WorkspaceStorageService } from './workspace-storage';

const sources = new Set<string>(Object.values(deadlineSources));

@Injectable()
export class DeadlineNotifications {
  private readonly storage = inject(WorkspaceStorageService);
  private readonly settings = inject(WorkspaceSettingsService);
  private readonly refreshRequests = new Subject<void>();
  private readonly data = signal<DeadlineData | null>(null);
  private readonly clock = signal(Date.now());
  readonly ready = computed(() => this.data() !== null);
  readonly preferencesReady = this.settings.ready;
  readonly error = signal('');
  readonly preferenceError = signal('');
  readonly saving = signal(false);
  readonly enabled = computed(() => this.settings.preferences().notifications ?? {});
  readonly notices = computed(() => {
    const data = this.data();
    return data ? overdueNotices(data, this.clock()).filter(notice => this.enabled()[notice.module] !== false) : [];
  });

  constructor() {
    timer(0, 15_000).pipe(takeUntilDestroyed()).subscribe(() => this.clock.set(Date.now()));
    merge(
      timer(0, 120_000),
      this.refreshRequests,
      this.storage.changes.pipe(filter(key => key.startsWith('org:') && sources.has(key.split(':')[2]))),
    ).pipe(
      auditTime(150),
      switchMap(() => from(this.load()).pipe(catchError(() => {
        this.error.set('Não foi possível atualizar as notificações.');
        return EMPTY;
      }))),
      takeUntilDestroyed(),
    ).subscribe(data => {
      this.clock.set(Date.now());
      this.data.set(data);
      this.error.set('');
    });
  }

  refresh(): void {
    this.clock.set(Date.now());
    this.refreshRequests.next();
  }

  async setEnabled(module: DeadlineModule, event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    if (!this.preferencesReady() || this.saving()) return;
    const enabled = input.checked;
    this.saving.set(true);
    this.preferenceError.set('');
    try {
      await this.settings.savePreferences(current => ({
        ...current, notifications: { ...current.notifications, [module]: enabled },
      }));
    } catch {
      input.checked = this.enabled()[module] !== false;
      this.preferenceError.set('Não foi possível salvar a preferência de notificações.');
    } finally {
      this.saving.set(false);
    }
  }

  private async load(): Promise<DeadlineData> {
    const orgKey = (prefix: string) => this.storage.organizationKey(prefix);
    const [agendaKey, tasksKey, boardKey, ticketsKey] = await Promise.all([
      orgKey(deadlineSources.agenda), orgKey(deadlineSources.tasks), orgKey(deadlineSources.board), orgKey(deadlineSources.tickets),
    ]);
    const [agenda, tasks, board, tickets] = await Promise.all([
      this.storage.load<DeadlineData['agenda']>(agendaKey, []),
      this.storage.load<DeadlineData['tasks']>(tasksKey, []),
      this.storage.load<DeadlineData['board']>(boardKey, null),
      this.storage.load<DeadlineData['tickets']>(ticketsKey, []),
    ]);
    if (![agenda, tasks, tickets].every(Array.isArray)) throw new Error('Dados de prazo inválidos.');
    return { agenda, tasks, board, tickets };
  }
}
