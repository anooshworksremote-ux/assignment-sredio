import { Schema, model, type InferSchemaType } from 'mongoose';

/**
 * Tracks long-running operations (full sync, revision-history scrape) so the
 * frontend can poll progress and surface logs.
 */
const jobRunSchema = new Schema(
  {
    type: { type: String, required: true, enum: ['sync', 'scrape'], index: true },
    status: {
      type: String,
      required: true,
      enum: ['running', 'completed', 'failed'],
      default: 'running',
    },
    progress: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
    message: { type: String, default: '' },
    logs: { type: [String], default: [] },
    error: { type: String },
    startedAt: { type: Date, default: () => new Date() },
    finishedAt: { type: Date },
  },
  { timestamps: true, collection: 'job_runs' },
);

export type JobRunDoc = InferSchemaType<typeof jobRunSchema>;
export const JobRun = model('JobRun', jobRunSchema);
