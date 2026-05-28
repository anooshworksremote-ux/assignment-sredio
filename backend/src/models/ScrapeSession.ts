import { Schema, model, type InferSchemaType, type HydratedDocument } from 'mongoose';

/**
 * Holds the harvested Airtable browser session (cookies + headers) used by
 * the custom scraping method. We persist it so cookie validity can be checked
 * across requests and re-harvested (with a fresh MFA code) when expired.
 */
const scrapeSessionSchema = new Schema(
  {
    provider: { type: String, default: 'airtable', index: true },
    /** Serialized cookie string sent on the Cookie header. */
    cookieHeader: { type: String, required: true },
    /** Structured cookies (Playwright format) for re-hydrating a context. */
    cookies: { type: Schema.Types.Mixed, default: [] },
    /** Extra headers Airtable's internal API expects. */
    headers: { type: Schema.Types.Mixed, default: {} },
    valid: { type: Boolean, default: true },
    lastValidatedAt: { type: Date },
    harvestedAt: { type: Date, default: () => new Date() },
  },
  { timestamps: true, collection: 'scrape_sessions' },
);

export type ScrapeSessionDoc = HydratedDocument<InferSchemaType<typeof scrapeSessionSchema>>;
export const ScrapeSession = model('ScrapeSession', scrapeSessionSchema);
