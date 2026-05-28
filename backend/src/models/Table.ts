import { Schema, model, type InferSchemaType } from 'mongoose';

/** Airtable table belonging to a base. */
const tableSchema = new Schema(
  {
    tableId: { type: String, required: true, index: true },
    baseId: { type: String, required: true, index: true },
    name: { type: String, required: true },
    primaryFieldId: { type: String },
    description: { type: String },
    /** Raw Airtable field definitions, useful for dynamic grid columns. */
    fields: { type: Schema.Types.Mixed, default: [] },
    views: { type: Schema.Types.Mixed, default: [] },
    syncedAt: { type: Date, default: () => new Date() },
  },
  { timestamps: true, collection: 'tables' },
);

tableSchema.index({ baseId: 1, tableId: 1 }, { unique: true });

export type TableDoc = InferSchemaType<typeof tableSchema>;
export const Table = model('Table', tableSchema);
