import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NgForm } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { vi } from 'vitest';
import { WorkspaceSettingsService } from '../../core/services/workspace-settings';
import { WorkspaceStorageService } from '../../core/services/workspace-storage';
import { Chamados } from './chamados';

it('saves a typed category and allows it to be edited', async () => {
  const storage = {
    organizationKey: vi.fn(async (key: string) => key.endsWith('-config') ? 'config' : 'tickets'),
    load: vi.fn(async (_key: string, fallback: unknown) => fallback),
    save: vi.fn(async () => {}),
  };
  TestBed.configureTestingModule({
    imports: [Chamados],
    providers: [
      { provide: WorkspaceStorageService, useValue: storage },
      {
        provide: WorkspaceSettingsService,
        useValue: { load: async () => {}, organizationName: signal('Workspace'), companies: signal([]) },
      },
    ],
  });
  const fixture = TestBed.createComponent(Chamados);
  await fixture.componentInstance.load();
  fixture.detectChanges();
  await fixture.whenStable();
  const element: HTMLElement = fixture.nativeElement;
  const category = element.querySelector<HTMLInputElement>('input[name="categoria"]')!;
  const form = element.querySelector('form')!;
  const controls = fixture.debugElement.query(By.directive(NgForm)).injector.get(NgForm);
  const submit = () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  const setField = (name: string, value: string) => {
    const field = form.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
    field.value = value;
    field.dispatchEvent(new Event(field.tagName === 'SELECT' ? 'change' : 'input'));
  };

  setField('solicitante', 'Teste');
  setField('empresa', 'Workspace');
  setField('setor', 'TI');
  setField('titulo', 'Rádio');
  setField('descricao', 'Troca de rádio');
  setField('categoria', '   ');
  expect(controls.invalid).toBe(true);
  submit();
  expect(storage.save).not.toHaveBeenCalled();

  setField('categoria', '  Troca de equipamento  ');
  submit();
  await fixture.whenStable();
  fixture.detectChanges();
  expect(storage.save).toHaveBeenLastCalledWith('tickets', [expect.objectContaining({ categoria: 'Troca de equipamento' })]);

  element.querySelector<HTMLButtonElement>('.ticket-actions button')!.click();
  await fixture.whenStable();
  expect(category.value).toBe('Troca de equipamento');

  setField('categoria', 'Radiocomunicação');
  submit();
  await fixture.whenStable();
  expect(storage.save).toHaveBeenLastCalledWith('tickets', [expect.objectContaining({ categoria: 'Radiocomunicação' })]);

  const page = fixture.componentInstance;
  page.newOption.categorias = 'Infraestrutura';
  await page.addOption('categorias');
  expect(storage.save).toHaveBeenLastCalledWith('config', expect.objectContaining({ categorias: ['Infraestrutura'] }));
  page.newStatus = 'Finalizado';
  page.newPhase = 'resolved';
  await page.addStatus();
  expect(page.catalog().status).toContainEqual({ label: 'Finalizado', phase: 'resolved' });

  element.querySelector<HTMLButtonElement>('.ticket-actions button')!.click();
  await fixture.whenStable();
  fixture.detectChanges();
  setField('status', 'Finalizado');
  submit();
  await fixture.whenStable();
  expect(page.openCount()).toBe(0);
  expect(page.filtered()).toEqual([]);
  expect(page.tickets()[0]).toMatchObject({ status: 'Finalizado', phase: 'resolved', resolucao: expect.any(String) });

  page.scope.set('all');
  page.search.set('radiocomunicacao');
  expect(page.filtered()).toHaveLength(1);
  page.to.set('2000-01-01');
  expect(page.filtered()).toEqual([]);
});
