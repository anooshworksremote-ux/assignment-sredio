import axios, { type AxiosInstance } from 'axios';
import { env } from '../config/env.js';
import { createLogger } from '../config/logger.js';
import { getValidAccessToken } from './airtableOAuth.service.js';

const log = createLogger('airtable-api');

function client(accessToken: string): AxiosInstance {
  return axios.create({
    baseURL: env.airtable.apiBaseUrl,
    headers: { Authorization: `Bearer ${accessToken}` },
    timeout: 30_000,
  });
}

/** Airtable rate limit is 5 req/sec per token; keep a small floor between calls. */
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface AirtableBase {
  id: string;
  name: string;
  permissionLevel?: string;
}

export interface AirtableField {
  id: string;
  name: string;
  type: string;
  options?: unknown;
}

export interface AirtableTable {
  id: string;
  name: string;
  primaryFieldId?: string;
  description?: string;
  fields: AirtableField[];
  views?: unknown[];
}

export interface AirtableRecord {
  id: string;
  createdTime?: string;
  fields: Record<string, unknown>;
}

/**
 * GET /meta/bases — paginated with an `offset` cursor.
 * Loops until Airtable stops returning an offset.
 */
export async function listBases(): Promise<AirtableBase[]> {
  const token = await getValidAccessToken();
  const api = client(token);
  const bases: AirtableBase[] = [];
  let offset: string | undefined;

  do {
    const { data } = await api.get('/meta/bases', {
      params: offset ? { offset } : {},
    });
    bases.push(...(data.bases ?? []));
    offset = data.offset;
    if (offset) await sleep(220);
  } while (offset);

  log.info(`Fetched ${bases.length} base(s).`);
  return bases;
}

/** GET /meta/bases/{baseId}/tables — returns the full schema for a base. */
export async function listTables(baseId: string): Promise<AirtableTable[]> {
  const token = await getValidAccessToken();
  const api = client(token);
  const { data } = await api.get(`/meta/bases/${baseId}/tables`);
  log.info(`Fetched ${data.tables?.length ?? 0} table(s) for base ${baseId}.`);
  return data.tables ?? [];
}

/**
 * GET /{baseId}/{tableIdOrName} — list records with Airtable pagination.
 * Airtable returns up to 100 records per page plus an `offset` cursor;
 * we follow the cursor until it is absent. `onPage` lets callers stream
 * pages straight into the DB instead of buffering everything.
 */
export async function listRecords(
  baseId: string,
  tableIdOrName: string,
  onPage?: (records: AirtableRecord[]) => Promise<void> | void,
): Promise<AirtableRecord[]> {
  const token = await getValidAccessToken();
  const api = client(token);
  const all: AirtableRecord[] = [];
  let offset: string | undefined;
  let pageCount = 0;

  do {
    const { data } = await api.get(
      `/${baseId}/${encodeURIComponent(tableIdOrName)}`,
      { params: { pageSize: 100, ...(offset ? { offset } : {}) } },
    );
    const records: AirtableRecord[] = data.records ?? [];
    pageCount += 1;
    if (onPage) await onPage(records);
    else all.push(...records);
    offset = data.offset;
    if (offset) await sleep(220);
  } while (offset);

  log.info(
    `Fetched records for ${baseId}/${tableIdOrName} across ${pageCount} page(s).`,
  );
  return all;
}

/** GET /meta/whoami — identifies the connected user (if scope allows). */
export async function whoami(): Promise<{ id?: string; email?: string } | null> {
  try {
    const token = await getValidAccessToken();
    const api = client(token);
    const { data } = await api.get('/meta/whoami');
    return { id: data.id, email: data.email };
  } catch (err) {
    log.warn('whoami failed (scope may not include user.email:read).');
    return null;
  }
}
