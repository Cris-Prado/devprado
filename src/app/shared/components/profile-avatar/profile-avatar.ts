import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-profile-avatar',
  template: `
    @if (visiblePhoto(); as source) {
      <img [src]="source" alt="" referrerpolicy="no-referrer" (error)="failedSource.set(source)">
    } @else {
      {{ initials() }}
    }
  `,
  styles: [`
    :host { overflow: hidden; flex-shrink: 0; }
    img { display: block; width: 100%; height: 100%; object-fit: cover; min-width: 0; min-height: 0; }
  `],
  host: { 'aria-hidden': 'true' },
})
export class ProfileAvatar {
  readonly photo = input('');
  readonly initials = input('');
  protected readonly failedSource = signal('');
  protected readonly visiblePhoto = computed(() => this.photo() !== this.failedSource() ? this.photo() : '');
}
