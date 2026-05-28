import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  CollectionInfo,
  ConnectionStatus,
  GridResult,
  Integration,
  JobRun,
  SessionStatus,
} from './models';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private http = inject(HttpClient);
  private base = environment.apiBaseUrl;

  // --- Part A: OAuth + sync ---
  getConnectionStatus(): Observable<ConnectionStatus> {
    return this.http.get<ConnectionStatus>(`${this.base}/auth/airtable/status`);
  }

  getAuthUrl(): Observable<{ url: string }> {
    return this.http.get<{ url: string }>(`${this.base}/auth/airtable/url`);
  }

  disconnect(): Observable<{ ok: boolean }> {
    return this.http.post<{ ok: boolean }>(`${this.base}/auth/airtable/disconnect`, {});
  }

  startSync(): Observable<{ jobId: string }> {
    return this.http.post<{ jobId: string }>(`${this.base}/sync`, {});
  }

  getSyncJob(jobId: string): Observable<JobRun> {
    return this.http.get<JobRun>(`${this.base}/sync/${jobId}`);
  }

  // --- Part B: scraping ---
  getSessionStatus(): Observable<SessionStatus> {
    return this.http.get<SessionStatus>(`${this.base}/scrape/session`);
  }

  harvestSession(mfaCode: string): Observable<{ ok: boolean; valid: boolean }> {
    return this.http.post<{ ok: boolean; valid: boolean }>(`${this.base}/scrape/session`, {
      mfaCode,
    });
  }

  validateSession(mfaCode?: string): Observable<{ ok: boolean; valid: boolean }> {
    return this.http.post<{ ok: boolean; valid: boolean }>(
      `${this.base}/scrape/session/validate`,
      { mfaCode },
    );
  }

  startScrape(mfaCode: string, limit?: number): Observable<{ jobId: string }> {
    return this.http.post<{ jobId: string }>(`${this.base}/scrape`, { mfaCode, limit });
  }

  getScrapeJob(jobId: string): Observable<JobRun> {
    return this.http.get<JobRun>(`${this.base}/scrape/${jobId}`);
  }

  // --- Part C: data ---
  getIntegrations(): Observable<Integration[]> {
    return this.http.get<Integration[]>(`${this.base}/integrations`);
  }

  getCollections(): Observable<CollectionInfo[]> {
    return this.http.get<CollectionInfo[]>(`${this.base}/collections`);
  }

  getCollectionData(
    entity: string,
    opts: { search?: string; page?: number; pageSize?: number } = {},
  ): Observable<GridResult> {
    let params = new HttpParams();
    if (opts.search) params = params.set('search', opts.search);
    if (opts.page) params = params.set('page', String(opts.page));
    if (opts.pageSize) params = params.set('pageSize', String(opts.pageSize));
    return this.http.get<GridResult>(`${this.base}/collections/${entity}/data`, { params });
  }
}
