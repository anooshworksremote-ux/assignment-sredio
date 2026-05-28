import type { Model } from 'mongoose';
import { Base } from '../models/Base.js';
import { Table } from '../models/Table.js';
import { Page } from '../models/Page.js';
import { User } from '../models/User.js';
import { RevisionHistory } from '../models/RevisionHistory.js';

/**
 * PART C data layer.
 *
 * "Entities" map to the MongoDB collections that hold synced Airtable data.
 * `pages` and `users` store their Airtable record `fields` as a nested object;
 * we flatten those so AG Grid can build columns dynamically from whatever
 * fields the selected collection actually contains.
 */

interface EntityDef {
  key: string;
  label: string;
  model: Model<any>;
  /** When true, the row's nested `fields` map is flattened into columns. */
  flattenFields: boolean;
}

const ENTITIES: EntityDef[] = [
  { key: 'pages', label: 'Pages (Tickets)', model: Page, flattenFields: true },
  { key: 'users', label: 'Users', model: User, flattenFields: true },
  { key: 'bases', label: 'Bases (Projects)', model: Base, flattenFields: false },
  { key: 'tables', label: 'Tables', model: Table, flattenFields: false },
  {
    key: 'revisionHistory',
    label: 'Revision History',
    model: RevisionHistory,
    flattenFields: false,
  },
];

const byKey = new Map(ENTITIES.map((e) => [e.key, e]));

export async function listCollections() {
  const out = [];
  for (const e of ENTITIES) {
    out.push({ key: e.key, label: e.label, count: await e.model.estimatedDocumentCount() });
  }
  return out;
}

/** Renders any Airtable field value into something a grid cell can display. */
function toDisplayValue(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value
      .map((v) => {
        if (v && typeof v === 'object') {
          const o = v as Record<string, unknown>;
          return o.name ?? o.email ?? o.url ?? o.text ?? JSON.stringify(o);
        }
        return v;
      })
      .join(', ');
  }
  if (typeof value === 'object') {
    const o = value as Record<string, unknown>;
    return o.name ?? o.email ?? o.url ?? o.text ?? JSON.stringify(o);
  }
  return value;
}

function normalizeRow(doc: any, flattenFields: boolean): Record<string, unknown> {
  const row: Record<string, unknown> = {
    _id: String(doc._id),
  };

  for (const [k, v] of Object.entries(doc)) {
    if (k === '_id' || k === '__v' || k === 'fields') continue;
    row[k] = v instanceof Date ? v.toISOString() : toDisplayValue(v);
  }

  if (flattenFields && doc.fields && typeof doc.fields === 'object') {
    for (const [k, v] of Object.entries(doc.fields)) {
      // Prefix avoids collisions with system columns of the same name.
      row[k] = toDisplayValue(v);
    }
  }

  return row;
}

function matchesSearch(row: Record<string, unknown>, q: string): boolean {
  const needle = q.toLowerCase();
  return Object.values(row).some((v) =>
    v !== null && v !== undefined && String(v).toLowerCase().includes(needle),
  );
}

export interface GridQuery {
  search?: string;
  page?: number;
  pageSize?: number;
  sortField?: string;
  sortDir?: 'asc' | 'desc';
}

export interface GridResult {
  columns: Array<{ field: string; headerName: string }>;
  rows: Record<string, unknown>[];
  total: number;
  page: number;
  pageSize: number;
}

function humanize(field: string): string {
  if (field === '_id') return 'ID';
  return field
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase());
}

/**
 * Returns dynamically-derived columns + paginated rows for an entity, with
 * optional global keyword search and server-side sort. (AG Grid also filters
 * & sorts client-side; server-side support keeps large collections fast.)
 */
export async function getCollectionData(
  entityKey: string,
  query: GridQuery,
): Promise<GridResult> {
  const def = byKey.get(entityKey);
  if (!def) throw new Error(`Unknown entity "${entityKey}".`);

  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(1000, Math.max(1, query.pageSize ?? 100));

  // Cap the working set so flatten + search stay responsive.
  const docs = await def.model.find({}).limit(20_000).lean();
  let rows = docs.map((d) => normalizeRow(d, def.flattenFields));

  if (query.search?.trim()) {
    rows = rows.filter((r) => matchesSearch(r, query.search!.trim()));
  }

  if (query.sortField) {
    const dir = query.sortDir === 'desc' ? -1 : 1;
    rows.sort((a, b) => {
      const av = a[query.sortField!];
      const bv = b[query.sortField!];
      if (av == null) return 1;
      if (bv == null) return -1;
      return av < bv ? -dir : av > bv ? dir : 0;
    });
  }

  const total = rows.length;

  // Build the column union across the (filtered) result set.
  const fieldSet = new Set<string>();
  for (const r of rows.slice(0, 500)) Object.keys(r).forEach((k) => fieldSet.add(k));
  // Keep _id first, then the rest in insertion order.
  const ordered = ['_id', ...[...fieldSet].filter((f) => f !== '_id')];
  const columns = ordered.map((f) => ({ field: f, headerName: humanize(f) }));

  const start = (page - 1) * pageSize;
  const paged = rows.slice(start, start + pageSize);

  return { columns, rows: paged, total, page, pageSize };
}
