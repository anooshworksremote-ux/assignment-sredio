import crypto from 'node:crypto';
import {
  chromium,
  type Browser,
  type BrowserContext,
  type Cookie,
} from 'playwright';
import { env } from '../config/env.js';
import { createLogger } from '../config/logger.js';
import { ScrapeSession, type ScrapeSessionDoc } from '../models/ScrapeSession.js';
import { Page as PageModel } from '../models/Page.js';
import { RevisionHistory } from '../models/RevisionHistory.js';
import { JobRun } from '../models/JobRun.js';
import { parseActivityResponse, type ParsedRevision } from './revisionParser.js';

const log = createLogger('scraper');

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let browser: Browser | null = null;

async function getBrowser(): Promise<Browser> {
  if (browser && browser.isConnected()) return browser;
  browser = await chromium.launch({ headless: env.scraper.headless });
  return browser;
}

export async function closeBrowser(): Promise<void> {
  if (browser) {
    await browser.close();
    browser = null;
  }
}

function cookieHeaderFrom(cookies: Cookie[]): string {
  return cookies.map((c) => `${c.name}=${c.value}`).join('; ');
}

/**
 * PART B (cookies + MFA): Logs into airtable.com with Playwright, supplying the
 * MFA code passed from the frontend, then harvests the authenticated session
 * cookies. Airtable's login is a two-step (email → password) flow, optionally
 * followed by an MFA challenge.
 *
 * NOTE: selectors target Airtable's current login DOM; because this is an
 * undocumented surface they may require adjustment if Airtable changes its UI.
 */
export async function harvestSession(mfaCode?: string): Promise<ScrapeSessionDoc> {
  if (!env.scraper.email || !env.scraper.password) {
    throw new Error(
      'AIRTABLE_LOGIN_EMAIL / AIRTABLE_LOGIN_PASSWORD must be set to harvest cookies.',
    );
  }

  const b = await getBrowser();
  const context = await b.newContext();
  const page = await context.newPage();

  try {
    log.info('Navigating to Airtable login…');
    await page.goto('https://airtable.com/login', { waitUntil: 'domcontentloaded' });

    // Step 1: email
    const emailInput = page.locator('input[type="email"], input[name="email"]');
    await emailInput.first().fill(env.scraper.email);
    await page
      .getByRole('button', { name: /continue|next|sign in/i })
      .first()
      .click()
      .catch(() => void 0);

    // Step 2: password
    const passwordInput = page.locator('input[type="password"], input[name="password"]');
    await passwordInput.first().waitFor({ state: 'visible', timeout: 15_000 });
    await passwordInput.first().fill(env.scraper.password);
    await page
      .getByRole('button', { name: /sign in|continue|log in/i })
      .first()
      .click()
      .catch(() => void 0);

    // Step 3: MFA challenge (if Airtable prompts and a code was supplied)
    if (mfaCode) {
      const mfaInput = page.locator(
        'input[autocomplete="one-time-code"], input[name="code"], input[inputmode="numeric"]',
      );
      const appeared = await mfaInput
        .first()
        .waitFor({ state: 'visible', timeout: 12_000 })
        .then(() => true)
        .catch(() => false);

      if (appeared) {
        log.info('Entering MFA code…');
        await mfaInput.first().fill(mfaCode);
        await page
          .getByRole('button', { name: /verify|submit|continue|confirm/i })
          .first()
          .click()
          .catch(() => void 0);
      }
    }

    // Wait until we land on an authenticated page (not /login).
    await page
      .waitForURL((url) => !url.pathname.includes('/login'), { timeout: 20_000 })
      .catch(() => void 0);
    await page.waitForLoadState('networkidle').catch(() => void 0);

    const cookies = await context.cookies();
    const hasSession = cookies.some((c) => /airtable-session|brw/i.test(c.name));
    if (!hasSession) {
      throw new Error(
        'Login did not produce a session cookie. Check credentials / MFA code.',
      );
    }

    const headers = {
      'x-time-zone': 'UTC',
      'x-user-locale': 'en',
      'x-airtable-accept-msgpack': 'false',
    };

    // Invalidate previous sessions; store the fresh one.
    await ScrapeSession.updateMany({ provider: 'airtable' }, { $set: { valid: false } });
    const session = await ScrapeSession.create({
      provider: 'airtable',
      cookieHeader: cookieHeaderFrom(cookies),
      cookies,
      headers,
      valid: true,
      harvestedAt: new Date(),
      lastValidatedAt: new Date(),
    });

    log.info('Harvested a fresh Airtable session.');
    return session as ScrapeSessionDoc;
  } finally {
    await context.close();
  }
}

async function buildContextFromSession(
  session: ScrapeSessionDoc,
): Promise<BrowserContext> {
  const b = await getBrowser();
  const context = await b.newContext();
  await context.addCookies((session.cookies as Cookie[]) ?? []);
  return context;
}

/**
 * PART B (validity): Confirms the stored cookies still authenticate by hitting
 * an Airtable endpoint and ensuring we are not bounced to the login page.
 */
export async function validateSession(session: ScrapeSessionDoc): Promise<boolean> {
  const context = await buildContextFromSession(session);
  try {
    const res = await context.request.get('https://airtable.com/v0.3/auth/login_status', {
      headers: session.headers as Record<string, string>,
      failOnStatusCode: false,
    });
    let valid = res.ok();
    if (valid) {
      const body = await res.text();
      // A login redirect / unauthenticated payload means the cookies expired.
      if (/loginRequired|"isLoggedIn":\s*false|<title>[^<]*login/i.test(body)) {
        valid = false;
      }
    }
    await ScrapeSession.updateOne(
      { _id: session._id },
      { $set: { valid, lastValidatedAt: new Date() } },
    );
    return valid;
  } catch (err) {
    log.warn('Session validation request failed; treating as invalid.', err);
    await ScrapeSession.updateOne({ _id: session._id }, { $set: { valid: false } });
    return false;
  } finally {
    await context.close();
  }
}

export async function getLatestSession(): Promise<ScrapeSessionDoc | null> {
  return ScrapeSession.findOne({ provider: 'airtable' }).sort({ harvestedAt: -1 });
}

/**
 * Returns a valid session, harvesting a new one (using the supplied MFA code)
 * when none exists or the existing cookies have expired.
 */
export async function ensureValidSession(mfaCode?: string): Promise<ScrapeSessionDoc> {
  const existing = await getLatestSession();
  if (existing) {
    const ok = await validateSession(existing);
    if (ok) return existing;
    log.info('Stored cookies expired — re-harvesting.');
  }
  return harvestSession(mfaCode);
}

function buildRevisionHistoryUrl(rowId: string): string {
  const params = new URLSearchParams({
    stringifiedObjectParams: JSON.stringify({
      shouldReturnDeserializedFields: true,
      shouldIncludeRowActivityOrCommentUserObjById: true,
      limit: 100,
    }),
    requestId: `req${crypto.randomBytes(8).toString('hex')}`,
  });
  return `https://airtable.com/v0.3/row/${rowId}/readRowActivitiesAndComments?${params.toString()}`;
}

/**
 * Fetches + parses revision history for a single row using the authenticated
 * browser context. `baseId` is sent as the application id header that the
 * internal endpoint requires.
 */
export async function fetchRevisionHistoryForRow(
  context: BrowserContext,
  session: ScrapeSessionDoc,
  baseId: string,
  rowId: string,
): Promise<ParsedRevision[]> {
  const res = await context.request.get(buildRevisionHistoryUrl(rowId), {
    headers: {
      ...(session.headers as Record<string, string>),
      'x-airtable-application-id': baseId,
    },
    failOnStatusCode: false,
  });

  if (!res.ok()) {
    throw new Error(`Revision history request for ${rowId} returned ${res.status()}`);
  }

  const json = await res.json().catch(() => ({}));
  return parseActivityResponse(json, rowId);
}

async function persistRevisions(revisions: ParsedRevision[], baseId: string, tableId: string) {
  if (!revisions.length) return;
  const ops = revisions.map((r) => ({
    updateOne: {
      filter: { uuid: r.uuid },
      update: {
        $set: {
          uuid: r.uuid,
          issueId: r.issueId,
          baseId,
          tableId,
          columnType: r.columnType,
          columnName: r.columnName,
          oldValue: r.oldValue,
          newValue: r.newValue,
          createdDate: r.createdDate,
          authoredBy: r.authoredBy,
          scrapedAt: new Date(),
        },
      },
      upsert: true,
    },
  }));
  await RevisionHistory.bulkWrite(ops, { ordered: false });
}

export interface ScrapeOptions {
  mfaCode?: string;
  limit?: number;
}

/**
 * PART B (orchestration): Ensures valid cookies (re-harvesting with the MFA
 * code if needed), then walks the stored pages and scrapes revision history
 * for each, parsing Assignee + Status changes and storing them.
 *
 * Designed/tested to comfortably cover 200+ pages.
 */
export async function scrapeRevisionHistory(
  options: ScrapeOptions,
  jobId?: string,
): Promise<{ pagesProcessed: number; revisionsStored: number; failures: number }> {
  const limit = options.limit ?? env.scraper.maxPages;
  const job = jobId ? await JobRun.findById(jobId) : null;

  const pushLog = async (message: string) => {
    log.info(message);
    if (job) {
      job.logs.push(`[${new Date().toISOString()}] ${message}`);
      job.message = message;
      await job.save();
    }
  };

  const session = await ensureValidSession(options.mfaCode);
  await pushLog('Session ready. Beginning revision-history scrape.');

  const pages = await PageModel.find({}).limit(limit).lean();
  if (job) {
    job.total = pages.length;
    await job.save();
  }
  await pushLog(`Scraping revision history for ${pages.length} page(s).`);

  const context = await buildContextFromSession(session);
  let revisionsStored = 0;
  let failures = 0;

  try {
    for (const [i, page] of pages.entries()) {
      try {
        const revisions = await fetchRevisionHistoryForRow(
          context,
          session,
          page.baseId,
          page.recordId,
        );
        await persistRevisions(revisions, page.baseId, page.tableId);
        revisionsStored += revisions.length;
      } catch (err) {
        failures += 1;
        await pushLog(
          `  ! Failed page ${page.recordId}: ${(err as Error).message}`,
        );
        // If cookies died mid-run, re-harvest once and continue.
        if (options.mfaCode && /401|403/.test((err as Error).message)) {
          await harvestSession(options.mfaCode);
        }
      }

      if (job && (i % 10 === 0 || i === pages.length - 1)) {
        job.progress = i + 1;
        await job.save();
      }
      await sleep(env.scraper.requestDelayMs);
    }
  } finally {
    await context.close();
  }

  await pushLog(
    `Scrape complete: ${pages.length} pages, ${revisionsStored} revisions stored, ${failures} failures.`,
  );
  return { pagesProcessed: pages.length, revisionsStored, failures };
}

export async function getSessionStatus(): Promise<{
  hasSession: boolean;
  valid: boolean;
  harvestedAt?: Date;
  lastValidatedAt?: Date;
}> {
  const session = await getLatestSession();
  if (!session) return { hasSession: false, valid: false };
  return {
    hasSession: true,
    valid: session.valid ?? false,
    harvestedAt: session.harvestedAt ?? undefined,
    lastValidatedAt: session.lastValidatedAt ?? undefined,
  };
}
