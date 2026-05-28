import { Schema, model, type InferSchemaType } from 'mongoose';

/**
 * Parsed revision-history entry scraped from Airtable's
 * `readRowActivitiesAndComments` endpoint (Part B).
 *
 * Field shape matches the structure required by the task:
 *   { uuid, issueId, columnType, oldValue, newValue, createdDate, authoredBy }
 */
const revisionHistorySchema = new Schema(
  {
    /** activityId from Airtable. */
    uuid: { type: String, required: true, unique: true, index: true },
    /** ticketId == the page/record id this change belongs to. */
    issueId: { type: String, required: true, index: true },
    baseId: { type: String, index: true },
    tableId: { type: String, index: true },
    /** e.g. "select" / "collaborator" — the type of the changed column. */
    columnType: { type: String },
    /** Human-readable column name (e.g. "Status", "Assignee"). */
    columnName: { type: String, index: true },
    oldValue: { type: Schema.Types.Mixed },
    newValue: { type: Schema.Types.Mixed },
    createdDate: { type: Date },
    /** originatingUserId from Airtable. */
    authoredBy: { type: String },
    scrapedAt: { type: Date, default: () => new Date() },
  },
  { timestamps: true, collection: 'revision_history' },
);

export type RevisionHistoryDoc = InferSchemaType<typeof revisionHistorySchema>;
export const RevisionHistory = model('RevisionHistory', revisionHistorySchema);
