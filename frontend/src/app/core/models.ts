export interface ConnectionStatus {
  configured: boolean;
  connected: boolean;
  expiresAt?: string;
  scope?: string;
}

export interface Integration {
  key: string;
  label: string;
}

export interface CollectionInfo {
  key: string;
  label: string;
  count: number;
}

export interface GridColumn {
  field: string;
  headerName: string;
}

export interface GridResult {
  columns: GridColumn[];
  rows: Record<string, unknown>[];
  total: number;
  page: number;
  pageSize: number;
}

export interface JobRun {
  _id: string;
  type: 'sync' | 'scrape';
  status: 'running' | 'completed' | 'failed';
  progress: number;
  total: number;
  message: string;
  logs: string[];
  error?: string;
  startedAt: string;
  finishedAt?: string;
}

export interface SessionStatus {
  hasSession: boolean;
  valid: boolean;
  harvestedAt?: string;
  lastValidatedAt?: string;
}
