import type { Request, Response } from 'express';
import { env } from '../config/env.js';
import {
  buildAuthorizationUrl,
  exchangeCodeForToken,
  getConnectionStatus,
  disconnect,
} from '../services/airtableOAuth.service.js';

/** GET /api/auth/airtable/login → 302 to Airtable's consent screen. */
export async function login(_req: Request, res: Response) {
  const url = await buildAuthorizationUrl();
  res.redirect(url);
}

/** GET /api/auth/airtable/url → returns the consent URL as JSON (popup flows). */
export async function authUrl(_req: Request, res: Response) {
  const url = await buildAuthorizationUrl();
  res.json({ url });
}

/** GET /api/auth/airtable/callback?code=&state= → exchanges + redirects to UI. */
export async function callback(req: Request, res: Response) {
  const { code, state, error } = req.query as Record<string, string>;
  if (error) {
    return res.redirect(`${env.frontendUrl}/?airtable=error&reason=${encodeURIComponent(error)}`);
  }
  if (!code || !state) {
    return res.redirect(`${env.frontendUrl}/?airtable=error&reason=missing_code`);
  }
  await exchangeCodeForToken(code, state);
  res.redirect(`${env.frontendUrl}/?airtable=connected`);
}

/** GET /api/auth/airtable/status */
export async function status(_req: Request, res: Response) {
  res.json(await getConnectionStatus());
}

/** POST /api/auth/airtable/disconnect */
export async function disconnectHandler(_req: Request, res: Response) {
  await disconnect();
  res.json({ ok: true });
}
