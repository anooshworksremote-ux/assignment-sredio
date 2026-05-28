import { Schema, model, type InferSchemaType } from 'mongoose';

/**
 * Stores the OAuth token set for a connected Airtable integration.
 * We keep a single logical connection per `provider` value but allow
 * many in case multiple integrations are added later.
 */
const tokenSchema = new Schema(
  {
    provider: { type: String, required: true, default: 'airtable', index: true },
    accessToken: { type: String, required: true },
    refreshToken: { type: String },
    tokenType: { type: String, default: 'Bearer' },
    scope: { type: String },
    /** Absolute time the access token expires. */
    expiresAt: { type: Date, required: true },
    /** Airtable user id / email captured from /meta/whoami when available. */
    airtableUserId: { type: String },
    airtableUserEmail: { type: String },
  },
  { timestamps: true, collection: 'oauth_tokens' },
);

export type TokenDoc = InferSchemaType<typeof tokenSchema>;
export const Token = model('Token', tokenSchema);
