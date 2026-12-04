import { DOCUMENT } from '@angular/common';
import { Component, EventEmitter, Input, Output, inject, signal } from '@angular/core';

@Component({
  selector: 'app-navbar',
  imports: [],
  templateUrl: './navbar.html',
  styleUrl: './navbar.css',
})
export class Navbar {
  private readonly document = inject(DOCUMENT);
  readonly darkMode = signal(false);

  constructor() {
    let dark = this.document.defaultView?.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    try {
      const saved = this.document.defaultView?.localStorage.getItem('devprado-theme');
      if (saved === 'dark' || saved === 'light') dark = saved === 'dark';
    } catch { /* Storage may be unavailable. */ }
    this.applyTheme(dark);
  }

  toggleTheme(): void {
    this.applyTheme(!this.darkMode());
    try {
      this.document.defaultView?.localStorage.setItem('devprado-theme', this.darkMode() ? 'dark' : 'light');
    } catch { /* Switching still works without storage. */ }
  }

  private applyTheme(dark: boolean): void {
    this.darkMode.set(dark);
    this.document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  }

  @Input() userName = 'Cristiano Prado';
  @Input() initials = 'CP';
  @Input() menuOpen = false;

  @Output() toggleMenu = new EventEmitter<void>();
}
