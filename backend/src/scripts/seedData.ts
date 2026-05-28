import { Base } from '../models/Base.js';
import { Table } from '../models/Table.js';
import { Page } from '../models/Page.js';
import { User } from '../models/User.js';
import { RevisionHistory } from '../models/RevisionHistory.js';
import { createLogger } from '../config/logger.js';

const log = createLogger('seed');

const STATUSES = ['Open', 'In Progress', 'Blocked', 'In Review', 'Closed'];
const PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];
const PEOPLE = [
  'SRED.io Integration',
  'Sredio Testing',
  'Ava Patel',
  'Liam Chen',
  'Noah Williams',
  'Maya Gomez',
];

const pick = <T,>(arr: T[], i: number): T => arr[i % arr.length];
const rid = (prefix: string, n: number) => `${prefix}${String(n).padStart(7, '0')}wXyZ`;

/**
 * Seeds representative Airtable-shaped data so the Part C UI (and the Part B
 * revision-history view) can be demonstrated end-to-end without live Airtable
 * credentials. Generates 250 pages — satisfying the "test with at least 200
 * pages" requirement — plus Status/Assignee change history for them.
 */
export async function seedDatabase(): Promise<void> {
  log.info('Seeding demo data…');

  await Promise.all([
    Base.deleteMany({}),
    Table.deleteMany({}),
    Page.deleteMany({}),
    User.deleteMany({}),
    RevisionHistory.deleteMany({}),
  ]);

  const baseId = 'appDEMObase00001';
  await Base.create({
    baseId,
    name: 'Support Desk (Demo)',
    permissionLevel: 'create',
  });

  const ticketsTableId = 'tblTickets000001';
  const usersTableId = 'tblUsers00000001';

  await Table.create([
    {
      tableId: ticketsTableId,
      baseId,
      name: 'Tickets',
      primaryFieldId: 'fldTitle',
      fields: [
        { id: 'fldTitle', name: 'Title', type: 'singleLineText' },
        { id: 'fldDesc', name: 'Description', type: 'multilineText' },
        { id: 'fldStatus', name: 'Status', type: 'singleSelect' },
        { id: 'fldAssignee', name: 'Assignee', type: 'collaborator' },
        { id: 'fldPriority', name: 'Priority', type: 'singleSelect' },
      ],
    },
    {
      tableId: usersTableId,
      baseId,
      name: 'Users',
      primaryFieldId: 'fldName',
      fields: [
        { id: 'fldName', name: 'Name', type: 'singleLineText' },
        { id: 'fldEmail', name: 'Email', type: 'email' },
        { id: 'fldRole', name: 'Role', type: 'singleSelect' },
      ],
    },
  ]);

  // Users
  const userDocs = PEOPLE.map((name, i) => ({
    recordId: rid('recUSR', i),
    baseId,
    tableId: usersTableId,
    fields: {
      Name: name,
      Email: `${name.toLowerCase().replace(/[^a-z]+/g, '.')}@example.com`,
      Role: pick(['Agent', 'Manager', 'Admin'], i),
    },
    airtableCreatedTime: new Date(Date.now() - i * 86_400_000),
  }));
  await User.insertMany(userDocs);

  // 250 ticket pages
  const TOTAL = 250;
  const pageDocs = [];
  const revisionDocs = [];

  for (let i = 0; i < TOTAL; i++) {
    const recordId = rid('recTKT', i);
    const status = pick(STATUSES, i);
    const assignee = pick(PEOPLE, i);
    pageDocs.push({
      recordId,
      baseId,
      tableId: ticketsTableId,
      tableName: 'Tickets',
      fields: {
        Title: `Ticket #${i + 1}: ${pick(
          ['Printer Issue', 'Login Failure', 'Billing Question', 'Feature Request', 'Outage'],
          i,
        )}`,
        Description: 'Auto-generated demo ticket for grid + revision-history testing.',
        Status: status,
        Assignee: [{ id: rid('usr', i % PEOPLE.length), name: assignee }],
        Priority: pick(PRIORITIES, i),
      },
      airtableCreatedTime: new Date(Date.now() - i * 3_600_000),
    });

    // Each ticket gets a Status change and an Assignee change in its history.
    const created = new Date(Date.now() - i * 3_600_000);
    revisionDocs.push(
      {
        uuid: `act${recordId}-status`,
        issueId: recordId,
        baseId,
        tableId: ticketsTableId,
        columnType: 'select',
        columnName: 'Status',
        oldValue: pick(STATUSES, i + 1),
        newValue: status,
        createdDate: created,
        authoredBy: rid('usr', i % PEOPLE.length),
      },
      {
        uuid: `act${recordId}-assignee`,
        issueId: recordId,
        baseId,
        tableId: ticketsTableId,
        columnType: 'collaborator',
        columnName: 'Assignee',
        oldValue: pick(PEOPLE, i + 2),
        newValue: assignee,
        createdDate: new Date(created.getTime() + 600_000),
        authoredBy: rid('usr', (i + 1) % PEOPLE.length),
      },
    );
  }

  await Page.insertMany(pageDocs);
  await RevisionHistory.insertMany(revisionDocs);

  log.info(
    `Seeded: 1 base, 2 tables, ${TOTAL} pages, ${userDocs.length} users, ${revisionDocs.length} revisions.`,
  );
}
