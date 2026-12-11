import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../../core/services/auth';
import { Router } from '@angular/router';
import { WorkspaceSettingsService } from '../../core/services/workspace-settings';

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-sidebar',
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.css',
})
export class Sidebar {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly settings = inject(WorkspaceSettingsService);
  readonly logoutError = signal('');
  @Input() open = false;

  @Output() navigate = new EventEmitter<void>();
  @Output() closeMenu = new EventEmitter<void>();

  async logout(): Promise<void> {
    this.logoutError.set('');
    try {
      await this.auth.logout();
      if (!this.auth.isAuthenticated()) await this.router.navigateByUrl('/login');
    } catch {
      this.logoutError.set('Não foi possível sair. Tente novamente.');
    }
  }
}
