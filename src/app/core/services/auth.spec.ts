import { TestBed } from '@angular/core/testing';
import { AuthService } from './auth';
import { SupabaseService } from './supabase';

describe('AuthService', () => {
  const session = { user: { id: 'test-user' } };
  let api: any;
  let database: any;
  beforeEach(() => {
    api = {
      onAuthStateChange: vi
        .fn()
        .mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } }),
      getSession: vi.fn().mockResolvedValue({ data: { session }, error: null }),
      signOut: vi.fn().mockResolvedValue({ error: null }),
      signUp: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
      verifyOtp: vi.fn(),
      signInWithOAuth: vi.fn().mockResolvedValue({ error: null }),
    };
    database = { client: { auth: api }, updateProfileForSession: vi.fn() };
    TestBed.configureTestingModule({ providers: [{ provide: SupabaseService, useValue: database }] });
  });
  it('restores a session and clears it on logout', async () => {
    const auth = TestBed.inject(AuthService);
    await auth.ready;
    expect(auth.isAuthenticated()).toBe(true);
    await auth.logout();
    expect(auth.isAuthenticated()).toBe(false);
    expect(auth.user()).toBeNull();
  });
  it('normalizes signup data and supports confirmation without a session', async () => {
    const auth = TestBed.inject(AuthService);
    await auth.ready;
    await auth.register(' Cristiano ', ' TEST@example.com ', 'password123');
    expect(api.signUp).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'test@example.com',
        options: expect.objectContaining({ data: { full_name: 'Cristiano' } }),
      }),
    );
    expect(auth.isAuthenticated()).toBe(false);
  });
  it('rejects malformed OTP without a request', async () => {
    const auth = TestBed.inject(AuthService);
    await auth.ready;
    await expect(auth.verifyEmail('test@example.com', '123')).rejects.toThrow();
    expect(api.verifyOtp).not.toHaveBeenCalled();
  });
  it('starts Google OAuth with a callback on the current application origin', async () => {
    const auth = TestBed.inject(AuthService);
    await auth.ready;
    await auth.loginWithGoogle();
    expect(api.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
  });
  it('propagates Google provider errors to the login page', async () => {
    const auth = TestBed.inject(AuthService);
    await auth.ready;
    api.signInWithOAuth.mockResolvedValueOnce({ error: new Error('Provider unavailable') });
    await expect(auth.loginWithGoogle()).rejects.toThrow('Provider unavailable');
  });
  it('does not restore an older session over an auth event', async () => {
    let resolve!: (value: any) => void;
    api.getSession.mockReturnValue(new Promise(r => resolve = r));
    const auth = TestBed.inject(AuthService);
    const callback = api.onAuthStateChange.mock.calls[0][0];
    const next = { user: { id: 'another-user' } };
    callback('SIGNED_IN', next);
    resolve({ data: { session }, error: null });
    await auth.ready;
    expect(auth.user()?.id).toBe('another-user');
  });
  it('does not restore a session after a sign-out event during initialization', async () => {
    let resolve!: (value: any) => void;
    api.getSession.mockReturnValue(new Promise(r => resolve = r));
    const auth = TestBed.inject(AuthService);
    api.onAuthStateChange.mock.calls[0][0]('SIGNED_OUT', null);
    resolve({ data: { session }, error: null });
    await auth.ready;
    expect(auth.user()).toBeNull();
  });
  it('invalidates the session before sign-out completes', async () => {
    let resolve!: (value: any) => void;
    api.signOut.mockReturnValue(new Promise(r => resolve = r));
    const auth = TestBed.inject(AuthService);
    await auth.ready;
    const generation = auth.generation;
    const logout = auth.logout();
    expect(auth.isCurrent(generation)).toBe(false);
    expect(auth.user()).toBeNull();
    resolve({ error: null });
    await logout;
  });
  it('does not apply an old profile response to another account', async () => {
    let resolve!: (value: any) => void;
    database.updateProfileForSession.mockReturnValue(new Promise(r => resolve = r));
    const auth = TestBed.inject(AuthService);
    await auth.ready;
    const pending = auth.updateProfile({ fullName: 'Old name' });
    await vi.waitFor(() => expect(database.updateProfileForSession).toHaveBeenCalled());
    api.onAuthStateChange.mock.calls[0][0]('SIGNED_IN', { user: { id: 'other' } });
    resolve({ data: { user: { id: 'test-user' } }, error: null });
    await expect(pending).rejects.toThrow('sessão foi alterada');
    expect(auth.user()?.id).toBe('other');
  });
});
