import crypto from 'node:crypto';
import axios from 'axios';
import { env, isAirtableOAuthConfigured } from '../config/env.js';
import { createLogger } from '../config/logger.js';
import { OAuthState } from '../models/OAuthState.js';
import { Token, type TokenDoc } from '../models/Token.js';

const log = createLogger('oauth');

function base64url(buf: Buffer): string {
  return buf
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/** RFC 7636 PKCE pair. Airtable requires S256. */
function generatePkce() {
  const codeVerifier = base64url(crypto.randomBytes(64)).slice(0, 96);
  const codeChallenge = base64url(
    crypto.createHash('sha256').update(codeVerifier).digest(),
  );
  return { codeVerifier, codeChallenge };
}

/**
 * Step 1 — build the Airtable authorization URL and persist the PKCE verifier
 * keyed by `state`.
 */
export async function buildAuthorizationUrl(): Promise<string> {
  if (!isAirtableOAuthConfigured()) {
    throw new Error(
      'Airtable OAuth is not configured. Set AIRTABLE_CLIENT_ID (and redirect URI) in .env',
    );
  }

  const state = base64url(crypto.randomBytes(32));
  const { codeVerifier, codeChallenge } = generatePkce();

  await OAuthState.create({ state, codeVerifier });

  const params = new URLSearchParams({
    client_id: env.airtable.clientId,
    redirect_uri: env.airtable.redirectUri,
    response_type: 'code',
    scope: env.airtable.scopes,
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });

  return `${env.airtable.authorizeUrl}?${params.toString()}`;
}

interface AirtableTokenResponse {
  access_token: string;
  refresh_token?: string;
  token_type: string;
  scope?: string;
  expires_in: number; // seconds
  refresh_expires_in?: number;
}

function authHeader(): Record<string, string> {
  // Confidential clients authenticate with HTTP Basic; PKCE-only public
  // clients omit the secret.
  if (env.airtable.clientSecret) {
    const basic = Buffer.from(
      `${env.airtable.clientId}:${env.airtable.clientSecret}`,
    ).toString('base64');
    return { Authorization: `Basic ${basic}` };
  }
  return {};
}

async function persistTokens(data: AirtableTokenResponse): Promise<TokenDoc> {
  const expiresAt = new Date(Date.now() + data.expires_in * 1000);
  const doc = await Token.findOneAndUpdate(
    { provider: 'airtable' },
    {
      provider: 'airtable',
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      tokenType: data.token_type,
      scope: data.scope,
      expiresAt,
    },
    { upsert: true, new: true },
  );
  return doc as TokenDoc;
}

/**
 * Step 2 — exchange the authorization code for tokens after the user is
 * redirected back to our callback.
 */
export async function exchangeCodeForToken(
  code: string,
  state: string,
): Promise<TokenDoc> {
  const stateDoc = await OAuthState.findOne({ state });
  if (!stateDoc) {
    throw new Error('Invalid or expired OAuth state.');
  }

  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: env.airtable.redirectUri,
    client_id: env.airtable.clientId,
    code_verifier: stateDoc.codeVerifier,
  });

  const { data } = await axios.post<AirtableTokenResponse>(
    env.airtable.tokenUrl,
    body.toString(),
    {
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        ...authHeader(),
      },
    },
  );

  await OAuthState.deleteOne({ _id: stateDoc._id });
  const token = await persistTokens(data);
  log.info('Stored Airtable OAuth tokens.');
  return token;
}

/** Refresh the access token using the stored refresh token. */
export async function refreshAccessToken(token: TokenDoc): Promise<TokenDoc> {
  if (!token.refreshToken) {
    throw new Error('No refresh token available; user must reconnect Airtable.');
  }

  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: token.refreshToken,
    client_id: env.airtable.clientId,
  });

  const { data } = await axios.post<AirtableTokenResponse>(
    env.airtable.tokenUrl,
    body.toString(),
    {
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        ...authHeader(),
      },
    },
  );

  log.info('Refreshed Airtable access token.');
  return persistTokens(data);
}

/**
 * Returns a valid access token, transparently refreshing it when it is within
 * 60 seconds of expiry.
 */
export async function getValidAccessToken(): Promise<string> {
  let token = (await Token.findOne({ provider: 'airtable' })) as TokenDoc | null;
  if (!token) {
    throw new Error('Airtable is not connected. Complete the OAuth flow first.');
  }

  const soon = Date.now() + 60_000;
  if (token.expiresAt.getTime() <= soon) {
    token = await refreshAccessToken(token);
  }
  return token.accessToken;
}

export async function getConnectionStatus(): Promise<{
  connected: boolean;
  expiresAt?: Date;
  scope?: string;
  configured: boolean;
}> {
  const token = await Token.findOne({ provider: 'airtable' });
  return {
    configured: isAirtableOAuthConfigured(),
    connected: Boolean(token),
    expiresAt: token?.expiresAt,
    scope: token?.scope ?? undefined,
  };
}

export async function disconnect(): Promise<void> {
  await Token.deleteMany({ provider: 'airtable' });
}
