import type { Request, Response } from 'express';
import { JobRun } from '../models/JobRun.js';
import { runFullSync } from '../services/sync.service.js';
import { createLogger } from '../config/logger.js';

const log = createLogger('sync-ctrl');

/**
 * POST /api/sync — kicks off a full Airtable → MongoDB sync in the background
 * and returns a job id the frontend can poll.
 */
export async function startSync(_req: Request, res: Response) {
  const job = await JobRun.create({ type: 'sync', status: 'running' });

  // Fire-and-forget; progress is tracked on the JobRun document.
  void runFullSync(String(job._id))
    .then(async (counts) => {
      job.status = 'completed';
      job.message = `Synced ${counts.pages} pages, ${counts.users} users.`;
      job.finishedAt = new Date();
      await job.save();
    })
    .catch(async (err) => {
      log.error('Sync failed', err);
      job.status = 'failed';
      job.error = (err as Error).message;
      job.finishedAt = new Date();
      await job.save();
    });

  res.status(202).json({ jobId: String(job._id) });
}

/** GET /api/sync/:jobId — poll job status. */
export async function getJob(req: Request, res: Response) {
  const job = await JobRun.findById(req.params.jobId).lean();
  if (!job) return res.status(404).json({ error: 'Job not found' });
  res.json(job);
}
