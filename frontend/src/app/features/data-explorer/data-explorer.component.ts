import {
  Component,
  EventEmitter,
  Input,
  OnInit,
  Output,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { AgGridAngular } from 'ag-grid-angular';
import {
  type ColDef,
  type GridReadyEvent,
  type GridApi,
  themeQuartz,
} from 'ag-grid-community';
import { AgCharts } from 'ag-charts-angular';
import type { AgChartOptions } from 'ag-charts-community';
import { ApiService } from '../../core/api.service';
import { CollectionInfo, Integration } from '../../core/models';

@Component({
  selector: 'app-data-explorer',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatCardModule,
    MatFormFieldModule,
    MatSelectModule,
    MatInputModule,
    MatIconModule,
    MatButtonModule,
    MatProgressBarModule,
    MatTooltipModule,
    AgGridAngular,
    AgCharts,
  ],
  templateUrl: './data-explorer.component.html',
  styleUrl: './data-explorer.component.scss',
})
export class DataExplorerComponent implements OnInit {
  private api = inject(ApiService);

  /** Lets the parent trigger a reload after a sync/scrape completes. */
  @Input() set reloadSignal(_v: number) {
    if (this.selectedEntity()) this.loadData();
    this.loadCollections();
  }
  @Output() entityChanged = new EventEmitter<string>();

  theme = themeQuartz;

  integrations = signal<Integration[]>([]);
  collections = signal<CollectionInfo[]>([]);
  selectedIntegration = signal<string>('airtable');
  selectedEntity = signal<string>('');
  search = signal<string>('');
  loading = signal(false);
  total = signal(0);

  columnDefs = signal<ColDef[]>([]);
  rowData = signal<Record<string, unknown>[]>([]);
  chartOptions = signal<AgChartOptions | null>(null);

  defaultColDef: ColDef = {
    sortable: true,
    filter: true,
    floatingFilter: true,
    resizable: true,
    minWidth: 130,
    flex: 1,
  };

  private gridApi?: GridApi;

  ngOnInit(): void {
    this.api.getIntegrations().subscribe((list) => this.integrations.set(list));
    this.loadCollections();
  }

  loadCollections(): void {
    this.api.getCollections().subscribe((list) => {
      this.collections.set(list);
      if (!this.selectedEntity() && list.length) {
        const first = list.find((c) => c.count > 0) ?? list[0];
        this.onEntityChange(first.key);
      }
    });
  }

  onEntityChange(entity: string): void {
    this.selectedEntity.set(entity);
    this.entityChanged.emit(entity);
    this.loadData();
  }

  onSearch(value: string): void {
    this.search.set(value);
  }

  loadData(): void {
    const entity = this.selectedEntity();
    if (!entity) return;
    this.loading.set(true);
    // Server returns a generous page; AG Grid handles search/sort/filter client-side.
    this.api.getCollectionData(entity, { pageSize: 1000 }).subscribe({
      next: (res) => {
        this.columnDefs.set(
          res.columns.map((c) => ({
            field: c.field,
            headerName: c.headerName,
            hide: c.field === '__v',
          })),
        );
        this.rowData.set(res.rows);
        this.total.set(res.total);
        this.chartOptions.set(this.buildChart(res.rows));
        this.loading.set(false);
      },
      error: (e) => {
        this.loading.set(false);
        alert(e?.error?.error ?? 'Failed to load collection');
      },
    });
  }

  onGridReady(e: GridReadyEvent): void {
    this.gridApi = e.api;
  }

  exportCsv(): void {
    this.gridApi?.exportDataAsCsv({ fileName: `${this.selectedEntity()}.csv` });
  }

  /** Picks a sensible categorical column and renders a distribution bar chart. */
  private buildChart(rows: Record<string, unknown>[]): AgChartOptions | null {
    if (!rows.length) return null;
    const candidates = ['Status', 'columnName', 'newValue', 'Priority', 'Role'];
    const keys = Object.keys(rows[0]);
    const field = candidates.find((c) => keys.includes(c));
    if (!field) return null;

    const counts = new Map<string, number>();
    for (const r of rows) {
      const v = r[field];
      if (v === null || v === undefined || v === '') continue;
      const key = String(v);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const data = [...counts.entries()]
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    return {
      data,
      title: { text: `Distribution by ${field}`, fontSize: 14 },
      series: [
        { type: 'bar', xKey: 'category', yKey: 'count', yName: 'Records', cornerRadius: 4 },
      ],
      axes: [
        { type: 'category', position: 'bottom' },
        { type: 'number', position: 'left' },
      ],
      height: 240,
      // AgChartOptions is a top-level union that TS can't narrow from the
      // nested series discriminant, so we assert via unknown.
    } as unknown as AgChartOptions;
  }
}
