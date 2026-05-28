import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { ConnectionPanelComponent } from './features/connection/connection-panel.component';
import { ScrapingPanelComponent } from './features/scraping/scraping-panel.component';
import { DataExplorerComponent } from './features/data-explorer/data-explorer.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule,
    MatToolbarModule,
    MatIconModule,
    MatSnackBarModule,
    ConnectionPanelComponent,
    ScrapingPanelComponent,
    DataExplorerComponent,
  ],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
})
export class AppComponent implements OnInit {
  reloadTick = signal(0);

  constructor(private snack: MatSnackBar) {}

  ngOnInit(): void {
    // Surface the OAuth redirect outcome (?airtable=connected|error).
    const params = new URLSearchParams(window.location.search);
    const airtable = params.get('airtable');
    if (airtable === 'connected') {
      this.snack.open('Airtable connected successfully.', 'Dismiss', { duration: 4000 });
    } else if (airtable === 'error') {
      this.snack.open(
        `Airtable connection failed: ${params.get('reason') ?? 'unknown'}`,
        'Dismiss',
        { duration: 6000 },
      );
    }
    if (airtable) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }

  onDataChanged(): void {
    this.reloadTick.update((v) => v + 1);
  }
}
