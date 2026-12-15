import { DatePipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { deadlineModules } from '../../core/models/overdue-notice';
import { DeadlineNotifications } from '../../core/services/deadline-notifications';

@Component({
  selector: 'app-deadline-bell',
  imports: [DatePipe, RouterLink],
  templateUrl: './deadline-bell.html',
  styleUrl: './deadline-bell.css',
  providers: [DeadlineNotifications],
})
export class DeadlineBell {
  readonly notifications = inject(DeadlineNotifications);
  readonly modules = deadlineModules;

  refreshOnOpen(panel: HTMLElement): void {
    if (panel.matches(':popover-open')) this.notifications.refresh();
  }
}
