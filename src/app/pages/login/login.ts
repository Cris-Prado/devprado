import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { isAuthError } from '@supabase/supabase-js';
import { AuthService } from '../../core/services/auth';
import { LoginForms } from '../../layouts/login-forms/login-forms';
import { InputLabel } from '../../compoents/input-label/input-label';
import { Icon } from '../../compoents/icon/icon';

@Component({
  selector: 'app-login',
  imports: [LoginForms, InputLabel, Icon],
  templateUrl: './login.html',
  styleUrl: './login.css',
})
export class Login {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly busy = signal(false);
  readonly error = signal('');

  async signIn(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (this.busy()) return;

    const fields = new FormData(event.currentTarget as HTMLFormElement);
    const email = String(fields.get('email') ?? '').trim();
    const password = String(fields.get('password') ?? '');

    this.error.set('');
    this.busy.set(true);
    try {
      await this.auth.login(email, password);
      await this.router.navigateByUrl('/dashboard', { replaceUrl: true });
    } catch (error) {
      const code = isAuthError(error) ? error.code : undefined;
      if (code === 'invalid_credentials') {
        this.error.set('E-mail ou senha incorretos.');
      } else if (code === 'email_not_confirmed') {
        this.error.set('Confirme seu e-mail antes de entrar.');
      } else {
        this.error.set('Não foi possível entrar. Tente novamente.');
      }
    } finally {
      this.busy.set(false);
    }
  }

  async signInWithGoogle(): Promise<void> {
    if (this.busy()) return;

    this.error.set('');
    this.busy.set(true);
    try {
      await this.auth.loginWithGoogle();
    } catch {
      this.error.set('Não foi possível abrir o login com Google. Tente novamente.');
      this.busy.set(false);
    }
  }
}
