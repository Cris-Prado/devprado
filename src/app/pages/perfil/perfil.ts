import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/services/auth';

@Component({ selector: 'app-perfil', imports: [FormsModule], templateUrl: './perfil.html', styleUrl: './perfil.css' })
export class Perfil {
  private readonly auth = inject(AuthService);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  fullName = String(this.auth.user()?.user_metadata?.['full_name'] ?? '');
  email = String(this.auth.user()?.email ?? '');
  currentPassword = '';
  newPassword = '';
  confirmPassword = '';

  async save(): Promise<void> {
    this.error.set(''); this.notice.set('');
    const user = this.auth.user();
    if (!user) { this.error.set('Sessão expirada. Entre novamente.'); return; }
    if (!this.fullName.trim()) { this.error.set('Informe seu nome completo.'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.email.trim())) { this.error.set('Informe um e-mail válido.'); return; }
    const changingPassword = !!(this.currentPassword || this.newPassword || this.confirmPassword);
    if (changingPassword) {
      if (!this.currentPassword) { this.error.set('Informe a senha atual para alterá-la.'); return; }
      if (this.newPassword.length < 8) { this.error.set('A nova senha deve ter pelo menos 8 caracteres.'); return; }
      if (this.newPassword !== this.confirmPassword) { this.error.set('A confirmação da senha não corresponde.'); return; }
    }
    this.busy.set(true);
    try {
      if (changingPassword) await this.auth.verifyCurrentPassword(this.currentPassword);
      const emailChanged = await this.auth.updateProfile({
        fullName: this.fullName.trim(), email: this.email.trim(),
        ...(changingPassword ? { password: this.newPassword } : {}),
      });
      this.currentPassword = ''; this.newPassword = ''; this.confirmPassword = '';
      this.notice.set(emailChanged
        ? 'Perfil atualizado. Enviamos uma confirmação de alteração de e-mail conforme as regras da conta.'
        : 'Perfil atualizado com sucesso.');
    } catch (e) {
      this.error.set(e instanceof Error ? e.message.replace(/supabase/gi, 'banco de dados') : 'Não foi possível atualizar o perfil.');
    } finally { this.busy.set(false); }
  }
}
