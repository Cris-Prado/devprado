import { DOCUMENT } from '@angular/common';
import { AuthService } from '../../core/services/auth';
import { ChangeDetectionStrategy, Component, DestroyRef, HostListener, inject, computed, signal } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { Sidebar } from '../../components/sidebar/sidebar';
import { Navbar } from '../../components/navbar/navbar';
import { WorkspaceSettingsService } from '../../core/services/workspace-settings';
import { WorkspaceStorageService } from '../../core/services/workspace-storage';
import { ProfilePhotoService } from '../../core/services/profile-photo';

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-main-layout',
  imports: [RouterOutlet, Sidebar, Navbar],
  templateUrl: './main-layout.html',
  styleUrl: './main-layout.css',
  providers: [WorkspaceSettingsService, WorkspaceStorageService, ProfilePhotoService],
})
export class MainLayout {
  readonly auth = inject(AuthService);
  private readonly workspaceSettings = inject(WorkspaceSettingsService);
  private readonly router = inject(Router);
  private readonly generation = this.auth.generation;
  readonly sessionActive = computed(() => this.auth.isCurrent(this.generation));
  readonly logoutError = signal('');
  readonly userName = computed(
    () =>
      this.auth.user()?.user_metadata?.['full_name'] || this.auth.user()?.email || 'Minha conta',
  );
  readonly initials = computed(() => this.userName().slice(0, 2).toUpperCase());

  constructor() {
    const unsubscribe = this.auth.onSessionChange(() => {
      if (this.auth.isCurrent(this.generation)) return;
      const next = this.auth.generation;
      queueMicrotask(() => {
        if (this.auth.generation !== next) return;
        void this.router.navigateByUrl('/login').then(() => {
          if (this.auth.isCurrent(next)) return this.router.navigateByUrl('/dashboard');
          return false;
        });
      });
    });
    inject(DestroyRef).onDestroy(unsubscribe);
    void this.workspaceSettings.load();
  }
 
  private readonly document = inject(DOCUMENT);
  private mobile = (this.document.defaultView?.innerWidth ?? 1024) <= 768;
  sidebarOpen = !this.mobile;

  @HostListener('window:resize')
  onResize(): void {
    const mobile = (this.document.defaultView?.innerWidth ?? 1024) <= 768;
    if (mobile !== this.mobile) {
      this.mobile = mobile;
      this.sidebarOpen = !mobile;
    }
  }

  onNavigate(): void {
    if (this.mobile) this.closeSidebar();
  }

  toggleSidebar(): void {
    this.sidebarOpen = !this.sidebarOpen;
  }

  closeSidebar(): void {
    this.sidebarOpen = false;
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closeSidebar();
  }
}
