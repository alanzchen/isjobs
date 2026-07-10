# Airtable History Import Design

**Date:** 2026-07-10

**Status:** Approved for implementation. The user approved importing every public season from the live Airtable-backed `isjobs.xyz` archive while preserving the existing production `2026` season and administrator.

## Objective

Import the four public IS Jobs Airtable datasets into the deployed Postgres application as native historical seasons, with complete provenance, deterministic rerun behavior, production rollback protection, and public visibility of every distinct imported posting while accounting for every source record.

The import covers:

| Source season | Target slug | Public Airtable rows |
| --- | ---: | ---: |
| 2022–23 | `2022` | 43 |
| 2023–24 | `2023` | 620 |
| 2024–25 | `2024` | 612 |
| 2025–26 | `2025` | 583 |
| **Total** |  | **1,858** |

Production season `2026`, its maintainer, the administrator account, and any current production activity remain untouched.

## Source Evidence

The copied local PostgreSQL cluster is not authoritative historical data. It contains only five rows whose source is `seed`, two fixture seasons, no import batches, and no Airtable provenance.

The authoritative source is the live public site:

- `https://isjobs.xyz` redirects to `https://get.isjobs.xyz`.
- The Cargo page links one public Airtable shared view for each season from 2022–23 through 2025–26.
- Every shared view permits public export and exposes structured field metadata plus Airtable record IDs.
- The four views contain 1,858 rows in total.

The source fields are consistent for 2023–24 through 2025–26: Position, University, School & Department, Type, Tenure Track, Region, Deadline, URL, Created By, and Created. The 2022–23 source uses School instead of University and School & Department, adds Start date, and has no Created By field.

The import deliberately excludes Created By values. They are unnecessary for the public archive and are not mapped to application users.

## Approaches Considered

### One-off production SQL

Fetch the public rows and insert them directly with an ad hoc SQL script. This is fast, but provides weak dry-run behavior, poor source auditing, and no safe rerun path.

### Versioned snapshot importer — selected

Add tested schema support and a versioned importer to the private repository. Fetch each public shared view into a sanitized, checksummed snapshot; validate and normalize it; dry-run it against a disposable database; then apply the same snapshot to production in one transaction. This is repeatable, auditable, privacy-minimizing, and recoverable.

### Raw Airtable mirror

Persist full Airtable payloads or model Airtable directly in Postgres. This retains unnecessary account, view, and feature metadata, couples the app to an undocumented payload format, and creates avoidable privacy and maintenance risk.

## Source Snapshot Boundary

The acquisition step reads the public Airtable shared views without an Airtable account or private API token. It writes one sanitized JSON snapshot per season plus a manifest under `/home/ubuntu/sys_admin/archive/isjobs-airtable-import/YYYY-MM-DD/`, which is an operations archive outside the application repository.

Each snapshot contains only:

- source season and public shared-view URL;
- Airtable record ID and row creation timestamp;
- Position;
- University, or School for 2022–23;
- School & Department when present;
- Type;
- Tenure Track;
- Region;
- Deadline;
- Start date for 2022–23;
- URL.

The manifest records snapshot SHA-256 hashes, acquisition time, row counts, source application/table/view identifiers, and importer mapping version. Full Airtable bootstrap payloads, Created By values, cookies, CSRF values, access-policy signatures, and feature metadata are not retained.

The apply step consumes the frozen snapshots rather than refetching Airtable. Dry-run and production therefore process identical bytes even if the live views change during the migration.

## Schema Changes

A numbered migration updates URL and provenance constraints before data import:

1. Drop the globally unique `jobs_canonical_url_idx`. The same external URL can legitimately recur across seasons or represent multiple positions in one listing.
2. Add a non-unique `(season_id, canonical_url)` lookup index.
3. Add a partial unique index on `(source, legacy_record_id)` where `legacy_record_id` is nonempty, preventing the same Airtable record from creating a second job.
4. Add a unique index on import-batch `(source_name, source_file)` so the same frozen season snapshot cannot create a second batch.

Normal submission duplicate checks become season-scoped. Historical jobs must not prevent a new current-season posting that reuses an institution careers URL.

## Import Mapping

### Seasons and maintainers

Create or update seasons `2022`, `2023`, `2024`, and `2025` with June 1 through May 31 boundaries. Add a short archive note identifying the public Airtable source and import date.

Public maintainers come from the live site:

- `2022`: Zenan “Alan” Chen.
- `2023`: Yihong Liu; Zenan “Alan” Chen.
- `2024`: Yihong Liu; Jenny K Rhee; Debapratim Ghosh.
- `2025`: Bingze Xu; Feiyu E.

Known public profile URLs from the source page are retained. No maintainer account or moderator grant is created automatically.

### Universities

For 2023–2025, University is the institution and School & Department remains job-specific text. For 2022, School becomes the institution and school/department is left blank.

Institution normalization is deliberately conservative:

- Unicode-normalize;
- trim leading/trailing whitespace;
- collapse repeated internal whitespace;
- compare case-insensitively for exact normalized matches;
- retain the first clean spelling as the canonical name;
- add distinct raw spellings as aliases.

The importer does not fuzzy-merge institutions. Similar names remain separate unless an explicit reviewed override maps them together. Because Airtable provides region but not reliable city/country fields, imported universities use the source region and empty city, state/province, country, and website values. Any conflicting region for one exact-normalized institution is a dry-run blocker requiring an explicit override.

Two missing institution values are resolved explicitly in the reviewed override map: BITS School of Management for its 2025 row and Massachusetts Institute of Technology for the MIT Sloan 2023 row.

### Jobs

Every source row is accounted for through `job_imports`, including exact duplicates. Job rows use:

- `source = 'airtable_import'`;
- `legacy_record_id` equal to the Airtable record ID for the primary source row;
- season and university foreign keys;
- trimmed public display fields;
- canonicalized HTTP(S) URL;
- `status = 'published'`;
- null submitter and approver IDs;
- source creation time for imported creation/freshness timestamps;
- import batch and sanitized provenance metadata.

Field mappings are:

- Assistant Professor, Associate Professor, Professor, Post-doc, Other, and Teaching Faculty map directly.
- Teaching Position maps to Teaching Faculty.
- Open Rank maps to Assistant Professor, Associate Professor, and Professor.
- Tenure-track, Non-tenure-track, and UNSURE map to `tenure_track`, `non_tenure_track`, and `unsure`.
- Source regions map directly to the application region list; the older Other value remains Other.
- Deadline maps when present and valid.
- The source row creation date supplies `posted_on` when no more specific public posting date exists.
- The 2022 Start date is retained in sanitized import metadata because the current public job model has no start-date field.

The two rows with blank source URLs must receive reviewed HTTP(S) overrides before apply. The importer refuses production apply while any required position, institution, URL, type, tenure-track value, region, or date is unresolved.

## Duplicate Policy

The public views contain repeated URLs within seasons and 16 URLs that occur in more than one season. URL equality alone is not a duplicate decision.

- Cross-season occurrences always remain separate jobs.
- Same-season rows sharing a URL but differing in mapped job identity remain separate jobs.
- Rows whose complete normalized public job identity is identical within one season become one job with multiple `job_imports` provenance rows.
- Every Airtable record ID must resolve to exactly one provenance row, whether its job is unique or coalesced.

The dry-run report lists each coalesced group, shared-URL group, normalization override, and rejected or unresolved row. Production apply requires zero unresolved rows.

## Importer Interface and Safety

The repository gains a focused historical importer with three explicit phases:

1. `snapshot`: fetch and sanitize the public views, then write hashes and counts.
2. `dry-run`: validate mapping and produce a deterministic reconciliation report without writes.
3. `apply`: run the already-validated snapshot in one database transaction.

Dry-run is the default. Production apply requires an exact confirmation environment value and the expected manifest hash. The importer takes a Postgres advisory lock, verifies migrations, confirms target season `2026` and administrator counts before writing, and checks those protected counts again before commit.

The same snapshot is first applied to a disposable PostgreSQL 17 database with the production schema. Only a zero-error dry run and successful disposable apply permit production execution.

Immediately before production apply:

- create a timestamped `pg_dump` custom-format backup outside the database volume;
- verify the dump with `pg_restore --list`;
- record pre-import table counts and protected-record fingerprints;
- confirm application and database health.

The transaction inserts or upserts seasons, maintainers, universities, aliases, import batches, jobs, and job imports. Any validation, constraint, accounting, or protected-record check rolls back the entire import.

## Public Retrieval Changes

The three largest seasons contain more than the current default 500-row query limit. Season pages and season JSON/CSV exports must request the existing bounded maximum of 1,000 rows so their displayed/exported counts match Postgres.

Tests prove:

- a 620-row season returns all 620 rows;
- the global 1,000-row safety bound remains enforced;
- current-season compatibility endpoints remain bounded;
- recurring URLs in different seasons do not block each other;
- rerunning an import produces no additional jobs, batches, universities, or provenance rows.

## Verification

The completed import must prove all of the following:

- source snapshot counts total exactly 1,858;
- every source record ID has exactly one `job_imports` row;
- final per-season job and provenance counts reconcile with the dry-run report;
- no unresolved records remain;
- all imported jobs are published and linked to a season and university;
- season `2026`, its maintainer, the administrator, and pre-import production rows are unchanged;
- migration and importer reruns are no-ops;
- `/seasons/2022` through `/seasons/2025` return `200` and show complete counts;
- each season JSON and CSV export count matches Postgres;
- `/api/health` remains healthy;
- public DTOs do not expose Airtable creator data, internal IDs, import metadata, or moderation fields;
- desktop and mobile browser smoke tests have no console errors or horizontal overflow.

The Coolify runbook records source hashes, pre/post counts, backup location, deployment UUID, import execution time, and rollback procedure without storing database credentials.

## Rollback

The verified pre-import custom-format dump is the authoritative rollback artifact. If failure occurs before commit, the transaction rolls back without data changes. If a post-commit verification fails, stop application writes and restore the pre-import dump to the managed PostgreSQL resource.

Imported rows are tagged by source and batch for audit and selective diagnosis, but selective deletion is not the primary rollback path because user activity could create dependencies after launch.

## Non-Goals

- Importing local seed users, jobs, applications, or sessions.
- Importing Airtable Created By identities.
- Creating moderator grants from historical organizer names.
- Fuzzy or externally researched university-master-data cleanup beyond explicit blocker overrides.
- Replacing Postgres, the current season model, or the application’s authentication system.
- Keeping Airtable as a runtime dependency after migration.
