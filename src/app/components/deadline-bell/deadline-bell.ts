import { DatePipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { deadlineModules } from '../../core/models/overdue-notice';
import { DeadlineDevice } from '../../core/services/deadline-device';
import { DeadlineNotifications } from '../../core/services/deadline-notifications';

@Component({
  selector: 'app-deadline-bell',
  imports: [DatePipe, RouterLink],
  templateUrl: './deadline-bell.html',
  styleUrl: './deadline-bell.css',
  providers: [DeadlineNotifications, DeadlineDevice],
})
export class DeadlineBell {
  readonly device = inject(DeadlineDevice);
  readonly notifications = inject(DeadlineNotifications);
  readonly modules = deadlineModules;

  refreshOnOpen(panel: HTMLElement): void {
    if (panel.matches(':popover-open')) this.notifications.refresh();
  }
}
