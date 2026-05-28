import type { Request, Response } from 'express';
import { JobRun } from '../models/JobRun.js';
import {
  scrapeRevisionHistory,
  getSessionStatus,
  ensureValidSession,
  harvestSession,
} from '../services/scraping.service.js';
import { createLogger } from '../config/logger.js';

const log = createLogger('scrape-ctrl');

/** GET /api/scrape/session — cookie/session status (valid? when harvested?). */
export async function sessionStatus(_req: Request, res: Response) {
  res.json(await getSessionStatus());
}

/**
 * POST /api/scrape/session  { mfaCode }
 * Harvests fresh cookies (Playwright login + MFA), used to (re)authenticate.
 */
export async function harvest(req: Request, res: Response) {
  const { mfaCode } = req.body ?? {};
  const session = await harvestSession(mfaCode);
  res.json({ ok: true, valid: session.valid, harvestedAt: session.harvestedAt });
}

/** POST /api/scrape/session/validate — checks the stored cookies are still good. */
export async function validate(req: Request, res: Response) {
  const { mfaCode } = req.body ?? {};
  const session = await ensureValidSession(mfaCode);
  res.json({ ok: true, valid: session.valid });
}

/**
 * POST /api/scrape  { mfaCode, limit }
 * Runs the revision-history scrape in the background and returns a job id.
 */
export async function startScrape(req: Request, res: Response) {
  const { mfaCode, limit } = req.body ?? {};
  const job = await JobRun.create({ type: 'scrape', status: 'running' });

  void scrapeRevisionHistory({ mfaCode, limit }, String(job._id))
    .then(async (result) => {
      job.status = 'completed';
      job.message = `Stored ${result.revisionsStored} revisions across ${result.pagesProcessed} pages (${result.failures} failures).`;
      job.finishedAt = new Date();
      await job.save();
    })
    .catch(async (err) => {
      log.error('Scrape failed', err);
      job.status = 'failed';
      job.error = (err as Error).message;
      job.finishedAt = new Date();
      await job.save();
    });

  res.status(202).json({ jobId: String(job._id) });
}

/** GET /api/scrape/:jobId — poll scrape job status. */
export async function getJob(req: Request, res: Response) {
  const job = await JobRun.findById(req.params.jobId).lean();
  if (!job) return res.status(404).json({ error: 'Job not found' });
  res.json(job);
}
