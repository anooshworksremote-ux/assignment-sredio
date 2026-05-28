import { Schema, model, type InferSchemaType } from 'mongoose';

/** Airtable "base" = a Project in the task's terminology. */
const baseSchema = new Schema(
  {
    baseId: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    permissionLevel: { type: String },
    syncedAt: { type: Date, default: () => new Date() },
  },
  { timestamps: true, collection: 'bases' },
);

export type BaseDoc = InferSchemaType<typeof baseSchema>;
export const Base = model('Base', baseSchema);
