import { Router } from 'express';
import { asyncHandler } from '../middleware/asyncHandler.js';
import * as auth from '../controllers/auth.controller.js';
import * as sync from '../controllers/sync.controller.js';
import * as scrape from '../controllers/scrape.controller.js';
import * as data from '../controllers/data.controller.js';

export const router = Router();

// --- Part A: OAuth ---
router.get('/auth/airtable/login', asyncHandler(auth.login));
router.get('/auth/airtable/url', asyncHandler(auth.authUrl));
router.get('/auth/airtable/callback', asyncHandler(auth.callback));
router.get('/auth/airtable/status', asyncHandler(auth.status));
router.post('/auth/airtable/disconnect', asyncHandler(auth.disconnectHandler));

// --- Part A: Sync (bases/tables/pages/users with pagination) ---
router.post('/sync', asyncHandler(sync.startSync));
router.get('/sync/:jobId', asyncHandler(sync.getJob));

// --- Part B: Custom scraping (cookies + MFA + revision history) ---
router.get('/scrape/session', asyncHandler(scrape.sessionStatus));
router.post('/scrape/session', asyncHandler(scrape.harvest));
router.post('/scrape/session/validate', asyncHandler(scrape.validate));
router.post('/scrape', asyncHandler(scrape.startScrape));
router.get('/scrape/:jobId', asyncHandler(scrape.getJob));

// --- Part C: Data for the grid ---
router.get('/integrations', asyncHandler(data.integrations));
router.get('/collections', asyncHandler(data.collections));
router.get('/collections/:entity/data', asyncHandler(data.collectionData));
