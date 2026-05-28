# Sredio FS Task — Airtable Integration

A full-stack Airtable integration covering all three parts of the task:

- **Part A** — OAuth 2.0 connection + API sync of Bases, Tables, Records (Pages) and
  Users into MongoDB, using Airtable's offset pagination.
- **Part B** — A custom scraping method that harvests Airtable session **cookies**
  (with an **MFA code** supplied from the frontend), validates them, fetches **Revision
  History** (`readRowActivitiesAndComments`) for each page, and stores parsed
  **Assignee** + **Status** changes.
- **Part C** — A clean Angular + AG Grid UI with an Active-Integration dropdown, an
  Entity (collection) dropdown, global search, and per-column filter/sort over
  dynamically-discovered columns.

## Stack

| Requirement              | Used                                            |
| ------------------------ | ----------------------------------------------- |
| Angular 19               | Angular **19.2** (standalone components, signals) |
| AG Grid & AG Charts 33   | AG Grid **33.3** + AG Charts **13.3**¹           |
| Angular Material + Icons | `@angular/material` **19.2** + Material Icons    |
| Node v22                 | `engines: node >=22` (developed/verified on 22+) |
| Backend                  | Express + TypeScript + Mongoose (MongoDB)        |
| Scraping                 | Playwright (login/MFA/cookies) + Cheerio (HTML)  |

¹ There is no "AG Charts 33" — AG Grid is at v33 and the independently-versioned AG
Charts is at v13. The two are paired here (AG Grid 33 integrates AG Charts 13).

## Project layout

```
assignment-sredio/
├── backend/      Express API: OAuth, sync, scraping, data endpoints
│   └── src/
│       ├── config/        env, logger, Mongo connection (+ in-memory fallback)
│       ├── models/        Token, Base, Table, Page, User, RevisionHistory, ScrapeSession, JobRun
│       ├── services/      airtableOAuth, airtableApi (pagination), sync,
│       │                  scraping (Playwright+cookies+MFA), revisionParser, data
│       ├── controllers/   auth, sync, scrape, data
│       ├── routes/        /api router
│       └── scripts/       demo seed (250 pages + revision history)
└── frontend/     Angular 19 dashboard
    └── src/app/
        ├── core/          ApiService + models
        └── features/      connection-panel, scraping-panel, data-explorer
```

## Prerequisites

- **Node 22+** and npm
- Optionally a **MongoDB** connection string. If you don't set one, the backend boots an
  **in-memory MongoDB** automatically and seeds demo data — so the whole app runs with
  zero external setup.

## Quick start (zero-config demo)

```bash
# 1) Backend  (terminal 1)
cd backend
cp .env.example .env          # defaults are fine for the demo
npm install
npx playwright install chromium   # only needed for Part B live scraping
npm run dev                   # → http://localhost:4000  (in-memory Mongo + seeded data)

# 2) Frontend (terminal 2)
cd frontend
npm install
npm start                     # → http://localhost:4200
```

Open **http://localhost:4200**. With no Airtable credentials the backend seeds **1 base,
2 tables, 250 pages, 6 users and 500 revision-history entries**, so Part C's grid,
search, filtering, sorting and the chart are fully demonstrable immediately. This seed
also satisfies the "test with at least 200 pages" requirement.

## Connecting a real Airtable account

Fill these in `backend/.env`:

```ini
# Part A — OAuth (create an integration at https://airtable.com/create/oauth)
AIRTABLE_CLIENT_ID=...
AIRTABLE_CLIENT_SECRET=...                 # blank for PKCE-only public integrations
AIRTABLE_REDIRECT_URI=http://localhost:4000/api/auth/airtable/callback
AIRTABLE_SCOPES=data.records:read schema.bases:read user.email:read

# Part B — cookie harvesting for the internal revision-history API
AIRTABLE_LOGIN_EMAIL=...
AIRTABLE_LOGIN_PASSWORD=...

# Persist to a real database instead of in-memory (also disables auto-seed)
MONGODB_URI=mongodb://localhost:27017/sredio_airtable
```

Then in the UI: **Connect Airtable** → **Run Sync** (Part A) → enter your **MFA code** →
**Scrape revisions** (Part B).

---

## How each part is implemented

### Part A — OAuth + paginated sync

- **OAuth 2.0 with PKCE** (`services/airtableOAuth.service.ts`): builds the
  `authorize` URL with an `S256` code challenge, persists the `code_verifier` keyed by
  `state` (TTL-expiring), exchanges the code for tokens, and **auto-refreshes** the
  access token before expiry.
- **Endpoints & pagination** (`services/airtableApi.service.ts`):
  - `/meta/bases` (Projects) — follows the `offset` cursor.
  - `/meta/bases/{baseId}/tables` (Tables) — full schema incl. field definitions.
  - `/{baseId}/{tableId}` (Pages/Tickets) — streams 100-record pages via the
    Airtable `offset` cursor straight into Mongo.
  - Users — sourced from a table named **`Users`** in the synced bases and stored in
    its own collection.
- **Storage**: every record/page is upserted into a dedicated **`pages`** collection
  (`models/Page.ts`); the orchestration lives in `services/sync.service.ts` and runs as
  a background job whose progress the UI polls.

### Part B — custom revision-history scraping

- **Cookie + MFA harvesting** (`services/scraping.service.ts`): Playwright logs into
  `airtable.com` (email → password → **MFA code passed from the frontend**), then
  extracts the authenticated session cookies and stores them in `scrape_sessions`.
- **Validity check**: `validateSession()` hits an authenticated Airtable endpoint and
  treats a login redirect / unauthenticated payload as expired. `ensureValidSession()`
  **re-harvests automatically** (using the supplied MFA code) when cookies are stale,
  and the scrape loop re-harvests once mid-run on a 401/403.
- **Fetch + parse**: for each stored page it calls
  `/v0.3/row/{rowId}/readRowActivitiesAndComments` with the cookies and the
  `x-airtable-application-id` (base id) header. `services/revisionParser.ts` parses the
  response — reading structured fields when present and **scraping the HTML diff**
  (Cheerio) otherwise — and keeps only **Assignee** and **Status** changes.
- **Stored shape** (`models/RevisionHistory.ts`) matches the task spec exactly:
  ```ts
  { uuid: activityId, issueId: ticketId, columnType, oldValue, newValue,
    createdDate: new Date(activityData.createdTime), authoredBy: activityData.originatingUserId }
  ```

### Part C — the UI

`features/data-explorer` renders:

- **Active Integrations** dropdown (Airtable) and **Entity** dropdown listing the
  MongoDB collections (`pages`, `users`, `bases`, `tables`, `revisionHistory`).
- **AG Grid** with **columns derived dynamically** from the selected collection — the
  nested Airtable `fields` map is flattened so every field becomes a sortable,
  filterable column (floating filters enabled on all columns).
- **Global search** wired to AG Grid's quick-filter (searches across every column).
- An **AG Chart** showing the distribution of a relevant categorical column
  (e.g. Status / Assignee), plus CSV export.

## API reference

| Method | Path                                   | Purpose                                  |
| ------ | -------------------------------------- | ---------------------------------------- |
| GET    | `/api/auth/airtable/url`               | Get OAuth consent URL                    |
| GET    | `/api/auth/airtable/callback`          | OAuth redirect → token exchange          |
| GET    | `/api/auth/airtable/status`            | Connection status                        |
| POST   | `/api/sync`                            | Start full sync (returns `jobId`)        |
| GET    | `/api/sync/:jobId`                     | Poll sync progress                       |
| GET    | `/api/scrape/session`                  | Cookie/session status                    |
| POST   | `/api/scrape/session/validate`         | Validate (or re-harvest) cookies         |
| POST   | `/api/scrape`                          | Start revision-history scrape (`jobId`)  |
| GET    | `/api/scrape/:jobId`                   | Poll scrape progress                     |
| GET    | `/api/integrations`                    | Active-integrations dropdown source      |
| GET    | `/api/collections`                     | Entity dropdown source (+ counts)        |
| GET    | `/api/collections/:entity/data`        | Dynamic columns + rows for the grid      |

## Verification

- `cd backend && npm run typecheck` — backend type-checks clean.
- `cd frontend && npm run build` — production build succeeds.
- The running UI was verified end-to-end (headless Chromium): the grid loads the seeded
  250 pages, the Entity dropdown swaps columns dynamically to the revision-history
  schema, global search filters across all columns, and the chart renders — with no
  console errors.

## Notes & assumptions

- **Node 22 vs 24**: `engines` targets Node 22 (the task requirement); it also runs on
  Node 24.
- **`Users: /Users`** in the brief is interpreted as a `Users` table inside the synced
  base(s) (the base URL has no top-level `/Users` resource).
- **Internal scraping API**: `readRowActivitiesAndComments` is undocumented. The login
  selectors, request headers and response parsing target Airtable's current behaviour
  and are written defensively; they may need tuning if Airtable changes its private API
  or login DOM. The demo seed exercises the exact parsed output shape without requiring
  live credentials.
- **Demo persistence**: in-memory MongoDB is per-process and not persisted — set
  `MONGODB_URI` for durable storage (which also turns off auto-seeding).
