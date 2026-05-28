import { Schema, model, type InferSchemaType } from 'mongoose';

/**
 * Short-lived record holding the PKCE `code_verifier` keyed by the OAuth
 * `state` value, so the callback can complete the token exchange.
 * Auto-expires after 10 minutes via a TTL index.
 */
const oauthStateSchema = new Schema(
  {
    state: { type: String, required: true, unique: true },
    codeVerifier: { type: String, required: true },
    createdAt: { type: Date, default: () => new Date(), expires: 600 },
  },
  { collection: 'oauth_states' },
);

export type OAuthStateDoc = InferSchemaType<typeof oauthStateSchema>;
export const OAuthState = model('OAuthState', oauthStateSchema);
