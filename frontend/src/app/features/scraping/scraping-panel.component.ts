import { Component, EventEmitter, OnInit, Output, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription, interval, switchMap } from 'rxjs';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ApiService } from '../../core/api.service';
import { JobRun, SessionStatus } from '../../core/models';

@Component({
  selector: 'app-scraping-panel',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    MatChipsModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressBarModule,
    MatTooltipModule,
  ],
  templateUrl: './scraping-panel.component.html',
  styleUrl: './scraping-panel.component.scss',
})
export class ScrapingPanelComponent implements OnInit {
  private api = inject(ApiService);

  @Output() scraped = new EventEmitter<void>();

  session = signal<SessionStatus | null>(null);
  scrapeJob = signal<JobRun | null>(null);
  mfaCode = '';
  limit = 250;
  busy = signal(false);
  private poll?: Subscription;

  ngOnInit(): void {
    this.refreshSession();
  }

  refreshSession(): void {
    this.api.getSessionStatus().subscribe((s) => this.session.set(s));
  }

  validate(): void {
    this.busy.set(true);
    this.api.validateSession(this.mfaCode || undefined).subscribe({
      next: () => {
        this.busy.set(false);
        this.refreshSession();
      },
      error: (e) => {
        this.busy.set(false);
        alert(e?.error?.error ?? 'Validation failed');
      },
    });
  }

  runScrape(): void {
    this.busy.set(true);
    this.api.startScrape(this.mfaCode, this.limit).subscribe({
      next: ({ jobId }) => this.pollJob(jobId),
      error: (e) => {
        this.busy.set(false);
        alert(e?.error?.error ?? 'Scrape failed to start');
      },
    });
  }

  private pollJob(jobId: string): void {
    this.poll?.unsubscribe();
    this.poll = interval(1500)
      .pipe(switchMap(() => this.api.getScrapeJob(jobId)))
      .subscribe((job) => {
        this.scrapeJob.set(job);
        if (job.status !== 'running') {
          this.busy.set(false);
          this.poll?.unsubscribe();
          this.refreshSession();
          if (job.status === 'completed') this.scraped.emit();
        }
      });
  }

  get progressPct(): number {
    const j = this.scrapeJob();
    if (!j || !j.total) return 0;
    return Math.round((j.progress / j.total) * 100);
  }
}
