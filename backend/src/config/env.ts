import dotenv from 'dotenv';

dotenv.config();

function bool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  return value.toLowerCase() === 'true' || value === '1';
}

function num(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export const env = {
  port: num(process.env.PORT, 4000),
  backendUrl: process.env.BACKEND_URL ?? 'http://localhost:4000',
  frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:4200',

  mongoUri: process.env.MONGODB_URI ?? '',
  mongoDbName: process.env.MONGODB_DB_NAME ?? 'sredio_airtable',

  // When true, seed demo data on startup. Defaults to true ONLY when using the
  // in-memory DB (no MONGODB_URI), so the UI is demonstrable out-of-the-box.
  seedOnStart: bool(
    process.env.SEED_ON_START,
    !process.env.MONGODB_URI,
  ),

  airtable: {
    clientId: process.env.AIRTABLE_CLIENT_ID ?? '',
    clientSecret: process.env.AIRTABLE_CLIENT_SECRET ?? '',
    redirectUri:
      process.env.AIRTABLE_REDIRECT_URI ??
      'http://localhost:4000/api/auth/airtable/callback',
    scopes:
      process.env.AIRTABLE_SCOPES ??
      'data.records:read schema.bases:read user.email:read',
    authorizeUrl: 'https://airtable.com/oauth2/v1/authorize',
    tokenUrl: 'https://airtable.com/oauth2/v1/token',
    apiBaseUrl: 'https://api.airtable.com/v0',
  },

  scraper: {
    email: process.env.AIRTABLE_LOGIN_EMAIL ?? '',
    password: process.env.AIRTABLE_LOGIN_PASSWORD ?? '',
    headless: bool(process.env.SCRAPER_HEADLESS, true),
    maxPages: num(process.env.SCRAPER_MAX_PAGES, 250),
    requestDelayMs: num(process.env.SCRAPER_REQUEST_DELAY_MS, 350),
  },
} as const;

export const isAirtableOAuthConfigured = (): boolean =>
  Boolean(env.airtable.clientId);
