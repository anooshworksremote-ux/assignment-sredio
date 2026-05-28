import * as cheerio from 'cheerio';

/**
 * Parser for Airtable's `readRowActivitiesAndComments` response.
 *
 * The endpoint returns JSON where each activity carries metadata
 * (createdTime, originatingUserId, column info) plus an HTML fragment that
 * visually represents the diff (`diffRowHtml`). Airtable does not publish a
 * schema for this internal endpoint, so this parser is intentionally
 * defensive: it reads the structured fields when present and falls back to
 * scraping the HTML diff otherwise.
 *
 * Output matches the shape required by the task:
 *   { uuid, issueId, columnType, columnName, oldValue, newValue,
 *     createdDate, authoredBy }
 *
 * A single activity may touch multiple columns; we emit one entry per
 * changed column. To keep `uuid` unique while honouring the spec's
 * `uuid: activityId`, multi-column activities suffix the column id.
 */

export interface ParsedRevision {
  uuid: string;
  issueId: string;
  columnType?: string;
  columnName?: string;
  oldValue: unknown;
  newValue: unknown;
  createdDate?: Date;
  authoredBy?: string;
}

/** Columns we care about per the task (Assignee + Status changes). */
const TRACKED_COLUMN_NAMES = new Set(['status', 'assignee']);

function isTracked(columnName?: string): boolean {
  if (!columnName) return false;
  return TRACKED_COLUMN_NAMES.has(columnName.trim().toLowerCase());
}

function cleanText(s: string | null | undefined): string {
  return (s ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * Extracts {columnName, oldValue, newValue} tuples from a diff HTML fragment.
 * Handles the common Airtable activity markup where each changed column is a
 * block containing a column label and "before"/"after" cell renderings.
 */
export function parseDiffHtml(
  html: string,
): Array<{ columnName: string; oldValue: string; newValue: string }> {
  if (!html) return [];
  const $ = cheerio.load(html);
  const results: Array<{ columnName: string; oldValue: string; newValue: string }> = [];

  // Each changed column typically appears as its own diff block.
  const blocks = $(
    '[data-columnid], .historicalCellContainer, .diffColumn, .activityCellValueDiff',
  );

  const blockNodes = blocks.length ? blocks.toArray() : [$.root()[0]];

  for (const node of blockNodes) {
    const block = $(node);

    const columnName =
      cleanText(block.attr('data-columnname')) ||
      cleanText(block.find('.columnName, .historicalColumnName, .fieldName').first().text());

    // "Removed"/old chips vs "added"/new chips. Airtable marks deletions and
    // insertions with distinct classes; collect both, falling back to plain
    // before/after containers.
    const oldNodes = block.find(
      '.diffDelete, .removed, del, .cellValueOld, .historicalCellValueBefore .choiceToken, .beforeValue',
    );
    const newNodes = block.find(
      '.diffInsert, .added, ins, .cellValueNew, .historicalCellValueAfter .choiceToken, .afterValue',
    );

    const oldValue = cleanText(oldNodes.map((_, el) => $(el).text()).get().join(', '));
    const newValue = cleanText(newNodes.map((_, el) => $(el).text()).get().join(', '));

    if (columnName && (oldValue || newValue)) {
      results.push({ columnName, oldValue, newValue });
    }
  }

  return results;
}

interface RawActivity {
  id?: string;
  rowId?: string;
  createdTime?: string;
  originatingUserId?: string;
  diffRowHtml?: string;
  // Some responses expose structured before/after maps directly.
  columnTypeByColumnId?: Record<string, string>;
  columnNameByColumnId?: Record<string, string>;
  oldCellValuesByColumnId?: Record<string, unknown>;
  newCellValuesByColumnId?: Record<string, unknown>;
}

function fromStructured(
  activity: RawActivity,
  fallbackRowId: string,
): ParsedRevision[] {
  const out: ParsedRevision[] = [];
  const oldMap = activity.oldCellValuesByColumnId ?? {};
  const newMap = activity.newCellValuesByColumnId ?? {};
  const columnIds = new Set([...Object.keys(oldMap), ...Object.keys(newMap)]);

  for (const colId of columnIds) {
    const columnName = activity.columnNameByColumnId?.[colId];
    if (!isTracked(columnName)) continue;
    out.push({
      uuid: columnIds.size > 1 ? `${activity.id}:${colId}` : String(activity.id),
      issueId: activity.rowId ?? fallbackRowId,
      columnType: activity.columnTypeByColumnId?.[colId],
      columnName,
      oldValue: oldMap[colId] ?? null,
      newValue: newMap[colId] ?? null,
      createdDate: activity.createdTime ? new Date(activity.createdTime) : undefined,
      authoredBy: activity.originatingUserId,
    });
  }
  return out;
}

function fromHtml(activity: RawActivity, fallbackRowId: string): ParsedRevision[] {
  const changes = parseDiffHtml(activity.diffRowHtml ?? '');
  const tracked = changes.filter((c) => isTracked(c.columnName));
  return tracked.map((c, idx) => ({
    uuid: tracked.length > 1 ? `${activity.id}:${idx}` : String(activity.id),
    issueId: activity.rowId ?? fallbackRowId,
    columnType: c.columnName.toLowerCase() === 'assignee' ? 'collaborator' : 'select',
    columnName: c.columnName,
    oldValue: c.oldValue || null,
    newValue: c.newValue || null,
    createdDate: activity.createdTime ? new Date(activity.createdTime) : undefined,
    authoredBy: activity.originatingUserId,
  }));
}

/**
 * Normalises a full `readRowActivitiesAndComments` JSON response into the
 * required revision entries, filtered to Assignee + Status changes.
 */
export function parseActivityResponse(
  responseJson: unknown,
  fallbackRowId: string,
): ParsedRevision[] {
  const root = (responseJson ?? {}) as Record<string, any>;
  const data = root.data ?? root;

  // Airtable keys activities by id; also support an array form.
  const byId: Record<string, RawActivity> =
    data.rowActivityInfoById ?? data.activitiesById ?? {};
  const list: RawActivity[] = Array.isArray(data.activities)
    ? data.activities
    : Object.values(byId);

  const out: ParsedRevision[] = [];
  for (const activity of list) {
    if (!activity || typeof activity !== 'object') continue;
    const structured = fromStructured(activity, fallbackRowId);
    if (structured.length) {
      out.push(...structured);
    } else if (activity.diffRowHtml) {
      out.push(...fromHtml(activity, fallbackRowId));
    }
  }
  return out;
}
