import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { AuthService } from '../../core/services/auth';
import { SupabaseService } from '../../core/services/supabase';
import { WorkspaceSettingsService } from '../../core/services/workspace-settings';
import { WorkspaceStorageService } from '../../core/services/workspace-storage';
import { Configuracoes } from '../../pages/configuracoes/configuracoes';
import { Sidebar } from './sidebar';

it('hides modules when their settings are switched off and restores them when enabled', async () => {
  const storage = { userKey: vi.fn(async () => 'preferences'), save: vi.fn(async () => {}) };
  TestBed.configureTestingModule({
    imports: [Sidebar, Configuracoes],
    providers: [
      provideRouter([]),
      { provide: AuthService, useValue: { generation: 0, isCurrent: () => true, onSessionChange: () => () => {} } },
      { provide: SupabaseService, useValue: { client: {} } },
      { provide: WorkspaceStorageService, useValue: storage },
    ],
  });
  const settings = TestBed.inject(WorkspaceSettingsService);
  settings.ready.set(true);
  const sidebar = TestBed.createComponent(Sidebar);
  const config = TestBed.createComponent(Configuracoes);
  config.componentInstance.tab.set('modules');
  sidebar.detectChanges();
  config.detectChanges();

  const menu: HTMLElement = sidebar.nativeElement.querySelector('nav');
  const panel: HTMLElement = config.nativeElement;
  const checkboxes = [...panel.querySelectorAll<HTMLInputElement>('input[type=checkbox]')];
  const moduleCount = Object.keys(settings.preferences().modules).length;
  expect(checkboxes).toHaveLength(moduleCount);
  for (const checkbox of checkboxes) checkbox.click();
  await config.whenStable();
  sidebar.detectChanges();

  expect([...menu.querySelectorAll('a')].map(link => link.textContent?.trim())).toEqual(['Configurações']);
  expect(storage.save).toHaveBeenCalledTimes(moduleCount);

  checkboxes[0].click();
  await config.whenStable();
  sidebar.detectChanges();
  expect(menu.querySelector('a[href="/dashboard"]')).not.toBeNull();
});
