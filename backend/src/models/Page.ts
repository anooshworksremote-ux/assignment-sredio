import { Schema, model, type InferSchemaType } from 'mongoose';

/**
 * A "page" = an Airtable record / ticket. Per the task, all records are
 * stored in their own dedicated collection. `fields` holds the raw record
 * fields so the frontend grid can render columns dynamically.
 */
const pageSchema = new Schema(
  {
    recordId: { type: String, required: true, index: true },
    baseId: { type: String, required: true, index: true },
    tableId: { type: String, required: true, index: true },
    tableName: { type: String },
    fields: { type: Schema.Types.Mixed, default: {} },
    airtableCreatedTime: { type: Date },
    syncedAt: { type: Date, default: () => new Date() },
  },
  { timestamps: true, collection: 'pages' },
);

pageSchema.index({ baseId: 1, tableId: 1, recordId: 1 }, { unique: true });

export type PageDoc = InferSchemaType<typeof pageSchema>;
export const Page = model('Page', pageSchema);
