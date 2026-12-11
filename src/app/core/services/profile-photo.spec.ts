import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { User } from '@supabase/supabase-js';
import { vi } from 'vitest';
import { AuthService } from './auth';
import { googleProfilePhoto, ProfilePhotoService } from './profile-photo';
import { WorkspaceStorageService } from './workspace-storage';

const googleUrl = 'https://lh3.googleusercontent.com/example';
const googleUser: User = {
  id: 'user-1',
  aud: 'authenticated',
  created_at: '2026-12-11T00:00:00Z',
  app_metadata: { provider: 'google' },
  user_metadata: { picture: googleUrl },
};
const customPhoto = 'data:image/jpeg;base64,YQ==';

it('reads the Google identity photo and ignores non-Google image URLs', () => {
  const linkedUser: User = {
    ...googleUser,
    app_metadata: { provider: 'email', providers: ['email', 'google'] },
    identities: [{
      id: 'google-id', identity_id: 'identity-1', user_id: googleUser.id,
      provider: 'google', identity_data: { avatar_url: googleUrl },
    }],
    user_metadata: { picture: 'https://unrelated.test/bad.jpg' },
  };
  expect(googleProfilePhoto(linkedUser)).toBe(googleUrl);
  expect(googleProfilePhoto({ ...googleUser, user_metadata: { picture: 'https://lh3.googleusercontent.com.example.test/bad.jpg' } })).toBe('');
  expect(googleProfilePhoto(null)).toBe('');
});

it('uses the custom photo, resets to Google and clears the custom photo when the session changes', async () => {
  const user = signal<User | null>(googleUser);
  let current = true;
  let onChange = () => {};
  const storage = {
    userKey: vi.fn(async () => 'devprado-profile-photo:user-1'),
    load: vi.fn(async () => null),
    save: vi.fn(async () => {}),
  };
  TestBed.configureTestingModule({
    providers: [
      ProfilePhotoService,
      { provide: WorkspaceStorageService, useValue: storage },
      {
        provide: AuthService,
        useValue: {
          user, generation: 1, isCurrent: () => current,
          onSessionChange: (listener: () => void) => { onChange = listener; return () => {}; },
        },
      },
    ],
  });
  const service = TestBed.inject(ProfilePhotoService);
  expect(service.photo()).toBe(googleUrl);
  await service.save(customPhoto);
  expect(storage.save).toHaveBeenLastCalledWith('devprado-profile-photo:user-1', { photo: customPhoto });
  expect(service.photo()).toBe(customPhoto);
  await service.save(null);
  expect(storage.save).toHaveBeenLastCalledWith('devprado-profile-photo:user-1', { photo: null });
  expect(service.photo()).toBe(googleUrl);
  await service.save(customPhoto);
  current = false;
  user.set(null);
  onChange();
  expect(service.photo()).toBe('');
});
