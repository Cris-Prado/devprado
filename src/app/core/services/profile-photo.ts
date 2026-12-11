import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import type { User } from '@supabase/supabase-js';
import { AuthService } from './auth';
import { WorkspaceStorageService } from './workspace-storage';

const maxFileSize = 5 * 1024 * 1024;
const avatarSize = 256;

export function googleProfilePhoto(user: User | null): string {
  const identity = user?.identities?.find(item => item.provider === 'google');
  if (!identity && user?.app_metadata?.provider !== 'google' && !user?.app_metadata?.providers?.includes('google')) return '';
  for (const candidate of [
    identity?.identity_data?.['picture'], identity?.identity_data?.['avatar_url'],
    user?.user_metadata?.['picture'], user?.user_metadata?.['avatar_url'],
  ]) {
    if (typeof candidate !== 'string') continue;
    try {
      const url = new URL(candidate);
      if (url.protocol === 'https:' && url.hostname.endsWith('.googleusercontent.com') && !url.username && !url.password && !url.port) {
        return url.href;
      }
    } catch {
      // Provider metadata can contain an absent or malformed image URL.
    }
  }
  return '';
}

function isCustomPhoto(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 160_000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
}

@Injectable()
export class ProfilePhotoService {
  private readonly auth = inject(AuthService);
  private readonly storage = inject(WorkspaceStorageService);
  private readonly document = inject(DOCUMENT);
  private readonly generation = this.auth.generation;
  private readonly customPhoto = signal('');
  readonly uploadedPhoto = this.customPhoto.asReadonly();
  readonly googlePhoto = computed(() => googleProfilePhoto(this.auth.user()));
  readonly photo = computed(() => this.uploadedPhoto() || this.googlePhoto());
  readonly loading = signal(true);
  readonly error = signal('');
  private readonly ready = this.load();

  constructor() {
    const unsubscribe = this.auth.onSessionChange(() => this.customPhoto.set(''));
    inject(DestroyRef).onDestroy(unsubscribe);
  }

  private async load(): Promise<void> {
    try {
      const key = await this.storage.userKey('devprado-profile-photo');
      const saved = await this.storage.load<{ photo?: unknown } | null>(key, null);
      if (this.auth.isCurrent(this.generation) && isCustomPhoto(saved?.photo)) this.customPhoto.set(saved.photo);
    } catch {
      if (this.auth.isCurrent(this.generation)) this.error.set('Não foi possível carregar a foto do perfil.');
    } finally {
      this.loading.set(false);
    }
  }

  async prepare(file: File): Promise<string> {
    const view = this.document.defaultView;
    if (!view || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > maxFileSize || file.size === 0) {
      throw new Error('Selecione uma imagem JPG, PNG ou WebP de até 5 MB.');
    }

    const bitmap = await view.createImageBitmap(file).catch(() => {
      throw new Error('Não foi possível abrir a imagem selecionada.');
    });
    try {
      const canvas = this.document.createElement('canvas');
      canvas.width = canvas.height = avatarSize;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Não foi possível preparar a imagem neste navegador.');
      const size = Math.min(bitmap.width, bitmap.height);
      context.fillStyle = '#fff';
      context.fillRect(0, 0, avatarSize, avatarSize);
      context.drawImage(bitmap, (bitmap.width - size) / 2, (bitmap.height - size) / 2, size, size, 0, 0, avatarSize, avatarSize);
      const photo = canvas.toDataURL('image/jpeg', 0.85);
      if (!isCustomPhoto(photo)) throw new Error('Não foi possível preparar a imagem selecionada.');
      return photo;
    } finally {
      bitmap.close();
    }
  }

  async save(photo: string | null): Promise<void> {
    await this.ready;
    if (photo !== null && !isCustomPhoto(photo)) throw new Error('Foto inválida.');
    const key = await this.storage.userKey('devprado-profile-photo');
    if (!this.auth.isCurrent(this.generation)) throw new Error('A sessão foi alterada. Entre novamente.');
    await this.storage.save(key, { photo });
    if (!this.auth.isCurrent(this.generation)) throw new Error('A sessão foi alterada. Entre novamente.');
    this.customPhoto.set(photo ?? '');
    this.error.set('');
  }
}
