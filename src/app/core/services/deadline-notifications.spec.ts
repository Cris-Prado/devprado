import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { vi } from 'vitest';
import { DeadlineNotifications } from './deadline-notifications';
import { UserPreferences, WorkspaceSettingsService } from './workspace-settings';
import { WorkspaceStorageService } from './workspace-storage';

it('refreshes a completed item after saving and persists switches per account', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-15T14:00:00'));
  try {
    const changes = new Subject<string>();
    const preferences = signal<UserPreferences>({ theme: 'light', accent: 'purple', modules: {} });
    const key = 'org:example:devprado-agenda';
    let agenda = [{ id: 'meeting', titulo: 'Reunião', data: '2026-12-15', hora: '13:00', feito: false }];
    const savePreferences = vi.fn(async (update: (current: UserPreferences) => UserPreferences) => preferences.update(update));
    TestBed.configureTestingModule({ providers: [
      DeadlineNotifications,
      { provide: WorkspaceStorageService, useValue: {
        changes,
        organizationKey: async (name: string) => 'org:example:' + name,
        load: async (name: string, fallback: unknown) => name === key ? agenda : fallback,
      } },
      { provide: WorkspaceSettingsService, useValue: { ready: signal(true), preferences, savePreferences } },
    ] });

    const service = TestBed.inject(DeadlineNotifications);
    await vi.advanceTimersByTimeAsync(200);
    expect(service.notices()).toHaveLength(1);

    const input = document.createElement('input');
    input.type = 'checkbox';
    const event = new Event('change');
    input.addEventListener('change', change => void service.setEnabled('agenda', change));
    input.dispatchEvent(event);
    await vi.advanceTimersByTimeAsync(0);
    expect(preferences().notifications).toEqual({ agenda: false });
    expect(service.notices()).toEqual([]);

    input.checked = true;
    input.dispatchEvent(new Event('change'));
    await vi.advanceTimersByTimeAsync(0);
    expect(service.notices()).toHaveLength(1);

    agenda = agenda.map(item => ({ ...item, feito: true }));
    changes.next(key);
    await vi.advanceTimersByTimeAsync(200);
    expect(service.notices()).toEqual([]);
  } finally {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  }
});
