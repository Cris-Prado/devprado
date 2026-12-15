import { computed, inject, Injectable, signal } from '@angular/core';
import { SupabaseService } from './supabase';

@Injectable()
export class DeadlineDevice {
  private readonly supabase = inject(SupabaseService).client;
  private registration?: ServiceWorkerRegistration;
  private applicationKey?: Uint8Array<ArrayBuffer>;
  readonly state = signal<'loading' | 'unavailable' | 'off' | 'on'>('loading');
  readonly busy = signal(false);
  readonly error = signal('');
  readonly blocked = computed(() => this.state() === 'unavailable' || this.state() === 'loading' || this.busy());

  constructor() { void this.prepare(); }

  private async prepare(): Promise<void> {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      this.state.set('unavailable');
      this.error.set('Este navegador não oferece push aqui. No iPhone, abra o DevPrado pela Tela de Início.');
      return;
    }
    try {
      const { data: publicKey, error } = await this.supabase.rpc('deadline_push_public_key');
      if (error || typeof publicKey !== 'string' || !publicKey) throw new Error();
      const key = Uint8Array.from(atob(publicKey.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
      if (key.length !== 65) throw new Error();
      await navigator.serviceWorker.register('/deadline-push-worker.js');
      this.registration = await navigator.serviceWorker.ready;
      this.applicationKey = key;
      const subscription = await this.registration.pushManager.getSubscription();
      if (subscription) {
        const { data, error: statusError } = await this.supabase.rpc('deadline_device_enabled', { p_endpoint: subscription.endpoint });
        if (statusError) throw statusError;
        this.state.set(data === true ? 'on' : 'off');
      } else {
        this.state.set('off');
      }
    } catch {
      this.state.set('unavailable');
      this.error.set('Os avisos neste aparelho ainda não estão disponíveis neste ambiente.');
    }
  }

  async toggle(): Promise<void> {
    const manager = this.registration?.pushManager;
    if (this.blocked() || !manager || !this.applicationKey) return;
    this.busy.set(true);
    this.error.set('');
    try {
      if (this.state() === 'on') {
        const subscription = await manager.getSubscription();
        if (subscription) {
          const { error } = await this.supabase.rpc('disable_deadline_device', { p_endpoint: subscription.endpoint });
          if (error) throw error;
        }
        this.state.set('off');
      } else {
        const subscription = await manager.subscribe({ userVisibleOnly: true, applicationServerKey: this.applicationKey });
        const keys = subscription.toJSON().keys;
        const { error } = await this.supabase.rpc('enable_deadline_device', {
          p_endpoint: subscription.endpoint,
          p_p256dh: keys?.['p256dh'],
          p_auth_key: keys?.['auth'],
          p_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        });
        if (error) throw error;
        this.state.set('on');
      }
    } catch {
      this.error.set(Notification.permission === 'denied'
        ? 'As notificações estão bloqueadas. Libere o DevPrado nas permissões do navegador.'
        : 'Não foi possível alterar as notificações deste aparelho. Tente novamente.');
    } finally {
      this.busy.set(false);
    }
  }
}
