import { createLogger } from '../config/logger.js';
import { Base } from '../models/Base.js';
import { Table } from '../models/Table.js';
import { Page } from '../models/Page.js';
import { User } from '../models/User.js';
import { JobRun } from '../models/JobRun.js';
import {
  listBases,
  listTables,
  listRecords,
  whoami,
  type AirtableRecord,
} from './airtableApi.service.js';
import { Token } from '../models/Token.js';

const log = createLogger('sync');

const isUsersTable = (name: string) => name.trim().toLowerCase() === 'users';

async function upsertPages(
  baseId: string,
  tableId: string,
  tableName: string,
  records: AirtableRecord[],
) {
  if (!records.length) return;
  const ops = records.map((r) => ({
    updateOne: {
      filter: { baseId, tableId, recordId: r.id },
      update: {
        $set: {
          recordId: r.id,
          baseId,
          tableId,
          tableName,
          fields: r.fields,
          airtableCreatedTime: r.createdTime ? new Date(r.createdTime) : undefined,
          syncedAt: new Date(),
        },
      },
      upsert: true,
    },
  }));
  await Page.bulkWrite(ops, { ordered: false });
}

async function upsertUsers(
  baseId: string,
  tableId: string,
  records: AirtableRecord[],
) {
  if (!records.length) return;
  const ops = records.map((r) => ({
    updateOne: {
      filter: { baseId, recordId: r.id },
      update: {
        $set: {
          recordId: r.id,
          baseId,
          tableId,
          fields: r.fields,
          airtableCreatedTime: r.createdTime ? new Date(r.createdTime) : undefined,
          syncedAt: new Date(),
        },
      },
      upsert: true,
    },
  }));
  await User.bulkWrite(ops, { ordered: false });
}

/**
 * Full sync: bases → tables → records (pages) + users.
 * Streams record pages directly into Mongo using Airtable pagination so
 * memory stays flat even for large tables.
 */
export async function runFullSync(jobId?: string): Promise<{
  bases: number;
  tables: number;
  pages: number;
  users: number;
}> {
  const job = jobId ? await JobRun.findById(jobId) : null;
  const pushLog = async (message: string) => {
    log.info(message);
    if (job) {
      job.logs.push(`[${new Date().toISOString()}] ${message}`);
      job.message = message;
      await job.save();
    }
  };

  // Capture connected user identity (best effort).
  const me = await whoami();
  if (me?.id) {
    await Token.updateOne(
      { provider: 'airtable' },
      { $set: { airtableUserId: me.id, airtableUserEmail: me.email } },
    );
  }

  const counts = { bases: 0, tables: 0, pages: 0, users: 0 };

  const bases = await listBases();
  counts.bases = bases.length;
  if (job) {
    job.total = bases.length;
    await job.save();
  }
  await pushLog(`Discovered ${bases.length} base(s).`);

  for (const [i, base] of bases.entries()) {
    await Base.findOneAndUpdate(
      { baseId: base.id },
      {
        baseId: base.id,
        name: base.name,
        permissionLevel: base.permissionLevel,
        syncedAt: new Date(),
      },
      { upsert: true },
    );

    const tables = await listTables(base.id);
    counts.tables += tables.length;
    await pushLog(`Base "${base.name}": ${tables.length} table(s).`);

    for (const table of tables) {
      await Table.findOneAndUpdate(
        { baseId: base.id, tableId: table.id },
        {
          tableId: table.id,
          baseId: base.id,
          name: table.name,
          primaryFieldId: table.primaryFieldId,
          description: table.description,
          fields: table.fields,
          views: table.views ?? [],
          syncedAt: new Date(),
        },
        { upsert: true },
      );

      const target = isUsersTable(table.name) ? 'users' : 'pages';
      let pageRows = 0;
      await listRecords(base.id, table.id, async (records) => {
        if (target === 'users') {
          await upsertUsers(base.id, table.id, records);
          counts.users += records.length;
        } else {
          await upsertPages(base.id, table.id, table.name, records);
          counts.pages += records.length;
        }
        pageRows += records.length;
      });
      await pushLog(
        `  → "${table.name}" synced ${pageRows} record(s) into ${target}.`,
      );
    }

    if (job) {
      job.progress = i + 1;
      await job.save();
    }
  }

  await pushLog(
    `Sync complete: ${counts.bases} bases, ${counts.tables} tables, ${counts.pages} pages, ${counts.users} users.`,
  );
  return counts;
}
