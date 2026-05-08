# Season Database Design

Date: 2026-05-08

## Goal

Make the new IS Jobs site reflect the structure of the legacy public website: each academic job market year is a distinct public database, each database has community maintainers, historical years remain browsable, and the old Airtable-backed site can be retired after a one-time migration into Postgres.

The new app should own the complete database model. Historical rows, current submissions, moderation, exports, and private tracking should all read from the same normalized Postgres schema.

## Current Context

The app is a Next.js App Router project with Postgres-backed jobs, user accounts, public job browsing, job submissions, moderation, private application tracking, JSON export, and CSV export.

Current public routes:

- `/jobs` renders all published jobs.
- `/api/jobs` exports all published jobs as JSON.
- `/api/jobs.csv` exports all published jobs as CSV.
- `/dashboard/jobs/new` submits a job.
- `/moderation/jobs` reviews pending and published jobs.

Current data model:

- `jobs` stores university name, school or department, URL, job types, tenure track, deadline, region, status, and submission metadata directly on each job row.
- Users have site roles: `member`, `trusted_submitter`, `moderator`, and `admin`.
- Public pages fall back to sample jobs when `DATABASE_URL` is not configured.

The legacy site exposes one Airtable database per hiring year. The new app should import that history once, make Postgres canonical, and avoid exposing backend credentials on public pages.

## Decisions

- Historical years are first-class native seasons in Postgres.
- Each job belongs to exactly one season.
- Season routes use the starting year: `/seasons/2026`, not `/seasons/2025-26`.
- `/jobs` redirects to the current season.
- Current season is inferred by date; it is not stored as an `is_current` flag.
- The IS job market season starts in June. For example, June 20, 2026 belongs to the `2026` job market.
- Legacy Airtable fields become native job fields, not a compatibility blob.
- Airtable is one-time migration input only.
- Universities are normalized into their own table.
- Job region and location are inferred from the selected university entity.
- The submission form uses university autocomplete and supports adding a new university inline.
- Each season has public maintainer attribution and primary moderators.
- Primary moderators from previous seasons keep moderation permissions.
- Admins remain site-wide.

## Season Model

Add a `seasons` table as the organizing layer for public databases.

Core fields:

| Field | Purpose |
| --- | --- |
| `id` | Stable primary key. |
| `slug` | Public route key, e.g. `2026`. |
| `name` | Display label, e.g. `2026 Job Market`. |
| `starts_on` | Date the season starts. |
| `ends_on` | Date the season ends. |
| `description` | Optional public note for the season page. |
| `archive_note` | Optional note for historical imports or caveats. |
| `created_at` / `updated_at` | Standard timestamps. |

The default season boundary is June-to-before-June. The helper that infers the current season should compute the starting year from a date:

- January through May maps to the previous starting year.
- June through December maps to the current calendar year.

Examples:

- May 7, 2026 maps to `2025`.
- June 20, 2026 maps to `2026`.

The app should still store `starts_on` and `ends_on` on seasons so admins can correct exceptional years, but `/jobs` should resolve by date range first and fall back to the most recent season when no range matches.

## Maintainers And Moderators

Separate public attribution from account-backed permissions.

Recommended tables:

| Table | Purpose |
| --- | --- |
| `season_maintainers` | Public maintainer names, optional affiliation, optional URL, display order, and optional linked user account. |
| `season_moderators` | Account-backed primary moderators for a season. |

Season maintainers are shown publicly on season pages and the home/archive views. They may exist without a user account.

Season moderators are users. A user listed as a primary moderator for any season should have moderation capability across the shared public database, even after that season has passed. This matches the governance model where previous-season moderators retain trust and permissions.

Admins remain site-wide and can manage all seasons, jobs, universities, and moderators.

## University Model

Add a canonical `universities` table and make jobs reference `university_id`.

Core fields:

| Field | Purpose |
| --- | --- |
| `id` | Stable primary key. |
| `name` | Canonical institution name. |
| `slug` | Stable URL/search key if needed. |
| `website` | Optional institution website. |
| `city` | City for location display and filtering. |
| `state_province` | Optional state or province. |
| `country` | Country. |
| `region` | Region used by public filters. |
| `created_at` / `updated_at` | Standard timestamps. |

Add a `university_aliases` table for historical variants and autocomplete matching:

| Field | Purpose |
| --- | --- |
| `id` | Stable primary key. |
| `university_id` | Canonical university. |
| `alias` | Alternate spelling or imported name. |

Jobs should keep `school_department` as job-specific text because departments and schools can vary by posting even within the same university.

Region should no longer be hand-entered on each job. Public job display and filters should derive region from `universities.region`. If the app needs to preserve an imported legacy region for audit, store it as import metadata, not as the canonical public region.

## Job Model

Add `season_id` and `university_id` to `jobs`.

The current job fields remain, except `university` and `region` become derived from the university relationship in app code and queries.

Legacy Airtable-era fields should become native job columns. Exact names should be finalized from the export schema during implementation, but the model should support at least:

- Research area or field.
- Contact or application contact.
- Full location detail when the posting has job-specific location text.
- Post date.
- Last updated date.
- Notes.
- Source row URL or legacy record identifier.
- Imported source/database metadata.

Imported provenance should be explicit enough to rerun or audit migration without making Airtable a runtime dependency. A small `job_imports` or `import_batches` table can capture source season, source file/API, import timestamp, and source record identifiers.

## Routes

Public routes:

| Route | Behavior |
| --- | --- |
| `/` | Season-aware home page with current job market, maintainer attribution, submit/report actions, and archive links. |
| `/jobs` | Redirects to the current season route. |
| `/seasons/[year]` | Canonical public database for one season, e.g. `/seasons/2026`. |
| `/seasons` | Archive index listing all seasons. |
| `/api/seasons/[year]/jobs` | Season-scoped JSON export. |
| `/api/seasons/[year]/jobs.csv` | Season-scoped CSV export. |

The existing `/api/jobs` and `/api/jobs.csv` should remain compatibility aliases that return current-season data directly. They should not silently export every historical job once seasons are live, because `/jobs` means the current public database.

Job detail pages should remain stable and globally unique. Existing slug behavior already appends a job identifier; the season work should preserve globally unique job slugs rather than requiring season context in detail URLs.

## Submission Flow

The public submission form should add a university autocomplete.

Flow for existing university:

1. User types a university name.
2. The app searches canonical university names and aliases.
3. User selects a university.
4. Location and region are inferred from the university.
5. User completes job fields.
6. The job is submitted to the current season by default.

Flow for missing university:

1. User chooses an "Add new university" path from the autocomplete.
2. Form asks for canonical name and required location fields.
3. Region is selected or inferred from country/location using app rules.
4. User completes job fields.
5. Normal users create a pending job and pending university details for moderation together.
6. Trusted submitters and moderators can create the university and publish directly.

Moderation should make duplicate institution review easy. A moderator approving a job with a new university should be able to merge it into an existing university if it was a spelling variant.

## Moderation Flow

The moderation queue should become season-aware and institution-aware.

Moderators need to see:

- Submitted season.
- Submitted university or proposed new university.
- Existing possible university matches.
- Job fields, including legacy/native extended fields.
- Whether the submitter is anonymous publicly.

Approving a pending submission should publish the job and, when needed, create or attach the canonical university. Rejecting a submission should reject the pending job and any proposed university that has no other accepted use.

Archiving remains available for stale postings, scoped to the job, not the whole season.

## Import Flow

Airtable import is a one-time migration path.

Importer responsibilities:

1. Create or update season records for each historical database.
2. Read exported rows for each season.
3. Normalize university names.
4. Create universities and aliases.
5. Create jobs linked to season and university.
6. Preserve native legacy fields.
7. Store import provenance.
8. Report duplicate URLs, duplicate job identities, and ambiguous university matches.

The importer should prefer explicit review output for ambiguous universities rather than guessing. It can generate a CSV/JSON report of rows needing manual resolution.

After migration, Postgres is canonical and the old site can be dropped.

## Public UI

The home page should present the real public structure:

- Current job market database.
- Maintainers for the current season.
- Primary calls to browse the current database and submit a job.
- Link to report an inaccuracy.
- Archive list of historical seasons.

The season page should include:

- Season title, e.g. `2026 Job Market`.
- Maintainer attribution.
- Season notes.
- Search and filters.
- Season-scoped exports.
- Submission/report links.
- Job table scoped to the selected season.
- A season switcher or archive navigation.

The job table should gain columns or expandable details for the unified legacy fields where they matter. The first pass should keep the table scannable and avoid dumping every rarely-used field into the primary row.

## Error Handling

- `/seasons/[year]` returns not found for unknown seasons.
- `/jobs` falls back to the latest season if date inference finds no matching range.
- New university submissions require enough location data to infer public region.
- Autocomplete should handle no matches with an explicit add-new path.
- Duplicate university names or aliases should surface validation errors before insert.
- Import should stop or report clearly on duplicate source identifiers within a season.
- Public exports should return empty files with headers for valid seasons with no jobs.

## Testing

Add focused tests for:

- Current season inference around the June boundary.
- `/jobs` redirect target.
- Season-scoped job listing and filtering.
- Season-scoped JSON and CSV exports.
- University autocomplete matching canonical names and aliases.
- Region/location derivation from university records.
- Submitting a job with an existing university.
- Submitting a job with a proposed new university.
- Moderator approval that creates a university.
- Moderator approval that merges a proposed university into an existing one.
- Accumulated moderator permissions from prior season moderator records.
- Import normalization and duplicate/ambiguous row reporting.

Run:

```bash
npm run test
npm run typecheck
npm run lint
```

## Out Of Scope

- Live Airtable sync after migration.
- Season-isolated workspaces with separate permission islands.
- Automatic geocoding or external location APIs in the first pass.
- Persisted custom table views per season.
- Public editing by anonymous users.
- Full admin UI for every season metadata field if a seed/script path is faster for the first migration.
