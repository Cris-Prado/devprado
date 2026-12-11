import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import type { Session, User } from '@supabase/supabase-js';
import { SupabaseService } from './supabase';
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly database = inject(SupabaseService);
  private readonly supabase = this.database.client;
  private readonly _user = signal<User | null>(null);
  private readonly _session = signal<Session | null>(null);
  private readonly _loading = signal(true);
  private readonly _generation = signal(0);
  private authEventVersion = 0;
  private signingOutUser: string | null = null;
  readonly logoutError = signal('');
  private readonly listeners = new Set<() => void>();
  readonly user = this._user.asReadonly();
  readonly session = this._session.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly isAuthenticated = computed(() => !!this._user() && !!this._session());
  readonly ready: Promise<void>;
  get generation(): number { return this._generation(); }
  isCurrent(generation: number): boolean { return this._generation() === generation && this.isAuthenticated(); }
  onSessionChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  constructor() {
    const { data } = this.supabase.auth.onAuthStateChange((_event, session) => {
      this.authEventVersion++;
      if (session && session.user.id === this.signingOutUser) return;
      this.applySession(session);
    });
    inject(DestroyRef).onDestroy(() => data.subscription.unsubscribe());
    this.ready = this.initializeSession();
    void this.ready.catch(() => {
      /* Guards and auth pages handle initialization failures. */
    });
  }
  private applySession(session: Session | null): void {
    const previous = this._session();
    const changed = previous?.user.id !== session?.user.id ||
      (!!previous && !!session && this.sessionId(previous) !== this.sessionId(session));
    if (changed) this._generation.update(value => value + 1);
    this._session.set(session);
    this._user.set(session?.user ?? null);
    if (changed) this.listeners.forEach(listener => listener());
  }
  private sessionId(session: Session): string | null {
    try {
      const payload = session.access_token?.split('.')[1];
      return payload ? JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))).session_id ?? null : null;
    } catch {
      return null;
    }
  }
  private async initializeSession(): Promise<void> {
    const version = this.authEventVersion;
    const generation = this.generation;
    try {
      const { data, error } = await this.supabase.auth.getSession();
      if (error) throw error;
      if (this.authEventVersion === version && this.generation === generation) this.applySession(data.session);
    } finally {
      this._loading.set(false);
    }
  }
  async register(name: string, email: string, password: string): Promise<void> {
    const generation = this.generation;
    const { data, error } = await this.supabase.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: {
        data: { full_name: name.trim() },
        emailRedirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    if (error) throw error;
    if (this.generation === generation) this.applySession(data.session);
  }
  async login(email: string, password: string): Promise<void> {
    const generation = this.generation;
    const { data, error } = await this.supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (error) throw error;
    if (this.generation === generation) this.applySession(data.session);
  }
  async verifyEmail(email: string, token: string): Promise<Session | null> {
    if (!/^\d{6}$/.test(token.trim())) {
      throw new Error('O código deve conter seis dígitos.');
    }
    const generation = this.generation;
    const { data, error } = await this.supabase.auth.verifyOtp({
      email: email.trim().toLowerCase(),
      token: token.trim(),
      type: 'email',
    });
    if (error) throw error;
    if (this.generation === generation) this.applySession(data.session);
    return data.session;
  }
  async resendConfirmation(email: string): Promise<void> {
    const { error } = await this.supabase.auth.resend({
      type: 'signup',
      email: email.trim().toLowerCase(),
    });
    if (error) throw error;
  }
  async loginWithGoogle(): Promise<void> {
    const { error } = await this.supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) throw error;
  }
  async completeOAuth(code: string): Promise<void> {
    const generation = this.generation;
    const { data, error } = await this.supabase.auth.exchangeCodeForSession(code);
    if (error) throw error;
    if (this.generation === generation) this.applySession(data.session);
  }
  async updateProfile(input: { fullName?: string; email?: string; password?: string }): Promise<boolean> {
    await this.ready;
    const current = this._user();
    if (!current) throw new Error('Sua sessão expirou. Entre novamente.');
    const generation = this.generation;
    const attributes: { data?: Record<string, string>; email?: string; password?: string } = {};
    if (input.fullName !== undefined) attributes.data = { full_name: input.fullName.trim() };
    if (input.email && input.email.trim().toLowerCase() !== current.email?.toLowerCase()) {
      attributes.email = input.email.trim().toLowerCase();
    }
    if (input.password) attributes.password = input.password;
    if (!Object.keys(attributes).length) return false;
    const assertCurrent = () => {
      if (!this.isCurrent(generation)) throw new Error('A sessão foi alterada. Tente novamente.');
    };
    const { data: currentSession, error: sessionError } = await this.supabase.auth.getSession();
    assertCurrent();
    if (sessionError) throw sessionError;
    if (!currentSession.session || currentSession.session.user.id !== current.id ||
      this.sessionId(currentSession.session) !== this.sessionId(this._session()!)) {
      throw new Error('Sua sessão expirou. Entre novamente.');
    }
    const { data, error } = await this.database.updateProfileForSession(currentSession.session, attributes, assertCurrent);
    if (error) throw error;
    if (!this.isCurrent(generation)) throw new Error('A sessão foi alterada. Tente novamente.');
    if (data.user) this._user.set(data.user);
    return !!attributes.email;
  }
  async verifyCurrentPassword(password: string): Promise<void> {
    const current = this._user();
    if (!current?.email) throw new Error('Não foi possível validar a conta atual.');
    const generation = this.generation;
    const { error } = await this.database.verifyPassword(current.email, password);
    if (error?.code === 'invalid_credentials') throw new Error('A senha atual está incorreta.');
    if (error) throw new Error('Não foi possível validar a senha. Verifique sua conexão.', { cause: error });
    if (!this.isCurrent(generation)) throw new Error('A sessão foi alterada. Tente novamente.');
  }
  async logout(): Promise<void> {
    this.logoutError.set('');
    this.signingOutUser = this._user()?.id ?? null;
    this.applySession(null);
    try {
      const { error } = await this.supabase.auth.signOut({ scope: 'local' });
      if (error) throw error;
    } catch (error) {
      this.logoutError.set('Não foi possível concluir o encerramento da sessão. Verifique sua conexão e tente novamente.');
      throw error;
    } finally {
      this.signingOutUser = null;
    }
  }
}
