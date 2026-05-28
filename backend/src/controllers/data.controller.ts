import type { Request, Response } from 'express';
import { listCollections, getCollectionData } from '../services/data.service.js';

/** GET /api/integrations — the "Active Integrations" dropdown source. */
export async function integrations(_req: Request, res: Response) {
  res.json([{ key: 'airtable', label: 'Airtable' }]);
}

/** GET /api/collections — the "Entity" dropdown source. */
export async function collections(_req: Request, res: Response) {
  res.json(await listCollections());
}

/**
 * GET /api/collections/:entity/data
 * Query: search, page, pageSize, sortField, sortDir
 * Returns dynamic columns + rows for the AG Grid.
 */
export async function collectionData(req: Request, res: Response) {
  const { entity } = req.params;
  const { search, page, pageSize, sortField, sortDir } = req.query as Record<string, string>;

  const result = await getCollectionData(entity, {
    search,
    page: page ? Number(page) : undefined,
    pageSize: pageSize ? Number(pageSize) : undefined,
    sortField,
    sortDir: sortDir === 'desc' ? 'desc' : sortDir === 'asc' ? 'asc' : undefined,
  });

  res.json(result);
}
