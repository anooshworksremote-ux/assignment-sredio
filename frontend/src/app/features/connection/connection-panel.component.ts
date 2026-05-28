import { Component, EventEmitter, OnInit, Output, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subscription, interval, switchMap } from 'rxjs';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatChipsModule } from '@angular/material/chips';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ApiService } from '../../core/api.service';
import { ConnectionStatus, JobRun } from '../../core/models';

@Component({
  selector: 'app-connection-panel',
  standalone: true,
  imports: [
    CommonModule,
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    MatChipsModule,
    MatProgressBarModule,
    MatTooltipModule,
  ],
  templateUrl: './connection-panel.component.html',
  styleUrl: './connection-panel.component.scss',
})
export class ConnectionPanelComponent implements OnInit {
  private api = inject(ApiService);

  /** Emitted when a sync finishes so the data explorer can refresh. */
  @Output() synced = new EventEmitter<void>();

  status = signal<ConnectionStatus | null>(null);
  syncJob = signal<JobRun | null>(null);
  syncing = signal(false);
  private poll?: Subscription;

  ngOnInit(): void {
    this.refreshStatus();
  }

  refreshStatus(): void {
    this.api.getConnectionStatus().subscribe((s) => this.status.set(s));
  }

  connect(): void {
    this.api.getAuthUrl().subscribe({
      next: ({ url }) => (window.location.href = url),
      error: (e) => alert(e?.error?.error ?? 'Failed to start OAuth flow'),
    });
  }

  disconnect(): void {
    this.api.disconnect().subscribe(() => this.refreshStatus());
  }

  runSync(): void {
    this.syncing.set(true);
    this.api.startSync().subscribe({
      next: ({ jobId }) => this.pollJob(jobId),
      error: (e) => {
        this.syncing.set(false);
        alert(e?.error?.error ?? 'Sync failed to start');
      },
    });
  }

  private pollJob(jobId: string): void {
    this.poll?.unsubscribe();
    this.poll = interval(1200)
      .pipe(switchMap(() => this.api.getSyncJob(jobId)))
      .subscribe((job) => {
        this.syncJob.set(job);
        if (job.status !== 'running') {
          this.syncing.set(false);
          this.poll?.unsubscribe();
          if (job.status === 'completed') this.synced.emit();
        }
      });
  }

  get progressPct(): number {
    const j = this.syncJob();
    if (!j || !j.total) return 0;
    return Math.round((j.progress / j.total) * 100);
  }
}
