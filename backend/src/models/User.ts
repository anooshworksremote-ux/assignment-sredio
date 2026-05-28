import { Schema, model, type InferSchemaType } from 'mongoose';

/**
 * Airtable users. Sourced from a "Users" table inside the synced bases
 * (the task lists Users alongside the record endpoints). Stored separately
 * so the grid can treat it as its own collection/entity.
 */
const userSchema = new Schema(
  {
    recordId: { type: String, required: true, index: true },
    baseId: { type: String, required: true, index: true },
    tableId: { type: String },
    fields: { type: Schema.Types.Mixed, default: {} },
    airtableCreatedTime: { type: Date },
    syncedAt: { type: Date, default: () => new Date() },
  },
  { timestamps: true, collection: 'users' },
);

userSchema.index({ baseId: 1, recordId: 1 }, { unique: true });

export type UserDoc = InferSchemaType<typeof userSchema>;
export const User = model('User', userSchema);
