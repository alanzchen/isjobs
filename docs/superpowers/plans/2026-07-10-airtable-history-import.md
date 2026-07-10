# Airtable History Import Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Import all 1,858 public Airtable records from the 2022–23 through 2025–26 IS Jobs archives into production as native seasons `2022`–`2025`, without changing the existing `2026` season, administrator, or current data.

**Architecture:** A network-only snapshot module converts each public Airtable shared view into a minimal sanitized JSON artifact. Pure normalization code maps and reconciles those frozen snapshots, while a separate Postgres adapter applies the validated plan under an advisory lock and one transaction. A numbered migration makes URL recurrence representable and provenance idempotent; public season pages and exports explicitly request the existing 1,000-row bound.

**Tech Stack:** Node.js 22 ESM, PostgreSQL 17, Postgres.js, Vitest 4, Next.js 16 App Router, Coolify/Nixpacks, public Airtable shared-view JSON.

## Global Constraints

- Source counts are fixed at `2022=43`, `2023=620`, `2024=612`, `2025=583`, total `1858`.
- Never retain Airtable `Created By`, cookies, CSRF values, access-policy signatures, or feature metadata.
- Snapshots live under `/home/ubuntu/sys_admin/archive/isjobs-airtable-import/YYYY-MM-DD/`, never in Git.
- Preserve production season `2026`, its maintainer, all users, and all pre-import rows exactly.
- Every Airtable record ID must have exactly one `job_imports` row after apply.
- Dry-run is the default; apply requires `ALLOW_ISJOBS_HISTORY_IMPORT=IMPORT_VERIFIED_AIRTABLE_HISTORY` and an exact manifest SHA-256.
- Production apply uses the exact snapshot proven in the disposable PostgreSQL rehearsal.
- Production apply runs under one Postgres transaction and advisory lock after a verified custom-format backup.
- No local seed user, job, application, session, or Airtable creator identity is imported.
- Behavior changes follow red-green-refactor and every task ends with focused verification and a commit.

---

### Task 1: Pure source normalization and reconciliation

**Files:**
- Create: `scripts/lib/airtable-history.mjs`
- Create: `scripts/lib/airtable-history.test.mjs`
- Create: `scripts/data/airtable-history-overrides.json`

**Interfaces:**
- Consumes: sanitized source rows with `recordId`, `createdTime`, and public Airtable field names.
- Produces: `normalizeHistorySnapshots({ snapshots, overrides }) -> { seasons, maintainers, universities, aliases, jobs, provenance, report }`.
- Produces: `historicalJobFingerprint(job) -> string` and `normalizeInstitutionName(value) -> string`.

- [ ] **Step 1: Write failing mapping and safety tests**

Cover exact source counts, whitespace/case normalization, alias retention, Type/Tenure Track/Region mapping, 2022 School handling, Open Rank expansion, creator-field rejection, required-field failures, exact duplicate coalescing, same-URL distinct jobs, cross-season recurrence, and one provenance row per record ID.

```js
expect(normalizeInstitutionName("  Santa   Clara University ")).toBe("Santa Clara University");
expect(mapJobTypes(["Open Rank"])).toEqual([
  "Assistant Professor",
  "Associate Professor",
  "Professor",
]);
expect(mapJobTypes(["Teaching Position"])).toEqual(["Teaching Faculty"]);
expect(plan.provenance).toHaveLength(sourceRows.length);
expect(plan.report.unresolved).toEqual([]);
```

Run: `npm test -- scripts/lib/airtable-history.test.mjs`

Expected: FAIL because `scripts/lib/airtable-history.mjs` does not exist.

- [ ] **Step 2: Add the reviewed override map**

Use exact source record IDs and no wildcard rules:

```json
{
  "records": {
    "recTRyVbwiELXuZuJ": {
      "university": "BITS School of Management (BITSoM)"
    },
    "recNV08GOUfXK7vX5": {
      "university": "Massachusetts Institute of Technology"
    },
    "recYmHbq2etZwd1pW": {
      "url": "https://get.isjobs.xyz/Database-25-26"
    },
    "recX7BUNvLr3au7xB": {
      "url": "https://get.isjobs.xyz/Database-24-25"
    }
  },
  "institutions": {}
}
```

- [ ] **Step 3: Implement focused pure functions**

Export exact source configuration, enum maps, required-field validation, normalized institution keys, canonical URL handling, complete-identity fingerprinting, exact duplicate coalescing, and deterministic report sorting. Reject any input key named `Created By`.

```js
export const expectedHistoryCounts = Object.freeze({
  "2022": 43,
  "2023": 620,
  "2024": 612,
  "2025": 583,
});

export const historySources = Object.freeze([
  { slug: "2022", label: "2022-23", sharedViewUrl: "https://airtable.com/embed/shrpQ0sicX994ayCb?backgroundColor=gray&viewControls=on" },
  { slug: "2023", label: "2023-24", sharedViewUrl: "https://airtable.com/embed/shrYn086xzhZwpFlm?backgroundColor=gray&viewControls=on" },
  { slug: "2024", label: "2024-25", sharedViewUrl: "https://airtable.com/embed/appAGmoafes6vPLqp/shrlqLhTiOYy9BUTF?viewControls=on" },
  { slug: "2025", label: "2025-26", sharedViewUrl: "https://airtable.com/embed/apppdcyC4WLog15Px/shrqLLVxUzDjYRjlT?viewControls=on" },
]);
```

- [ ] **Step 4: Verify pure reconciliation**

Run: `npm test -- scripts/lib/airtable-history.test.mjs`

Expected: PASS with every source ID accounted for and no creator metadata retained.

- [ ] **Step 5: Commit**

```bash
git add scripts/lib/airtable-history.mjs scripts/lib/airtable-history.test.mjs scripts/data/airtable-history-overrides.json
git commit -m "feat: normalize Airtable job history"
```

---

### Task 2: Public Airtable snapshot acquisition

**Files:**
- Create: `scripts/lib/airtable-shared-view.mjs`
- Create: `scripts/lib/airtable-shared-view.test.mjs`
- Create: `scripts/snapshot-airtable-history.mjs`
- Modify: `package.json`
- Modify: `README.md`

**Interfaces:**
- Consumes: `historySources` from Task 1 and a caller-provided `fetchImpl`.
- Produces: `readPublicSharedView(source, { fetchImpl }) -> SanitizedSnapshot`.
- Produces: `writeSnapshotArchive({ outputDirectory, snapshots, acquiredAt }) -> manifest`.

- [ ] **Step 1: Write failing shared-view parser tests**

Use synthetic embed HTML containing only `urlWithParams`, request headers, and a minimal `readSharedViewData` response. Assert the parser decodes `\u002F`, drops `x-airtable-accept-msgpack`, sets a time zone, maps choice IDs to names, emits only approved fields, and throws if row counts differ from `expectedHistoryCounts`.

```js
expect(Object.keys(snapshot.rows[0]).sort()).toEqual([
  "createdTime", "deadline", "position", "recordId", "region",
  "school", "schoolDepartment", "startDate", "tenureTrack", "type",
  "university", "url",
]);
expect(JSON.stringify(snapshot)).not.toContain("Created By");
```

Run: `npm test -- scripts/lib/airtable-shared-view.test.mjs`

Expected: FAIL because the module does not exist.

- [ ] **Step 2: Implement the network boundary**

Parse the public embed bootstrap, call its current `readSharedViewData` URL, decode select choice IDs through column metadata, and return a minimal season snapshot. Treat missing bootstrap metadata, non-200 responses, Airtable error envelopes, unknown columns, and count drift as hard failures.

- [ ] **Step 3: Implement checksummed archive output**

Write `<slug>.json` atomically with mode `0600`, then write `manifest.json` containing relative filenames, SHA-256 hashes, exact counts, source IDs, acquisition time, and `mappingVersion: 1`. Compute `manifestSha256` over canonical JSON excluding that field, then include it in the final manifest.

- [ ] **Step 4: Add CLI and documentation**

Add:

```json
{
  "scripts": {
    "history:snapshot": "node scripts/snapshot-airtable-history.mjs",
    "history:import": "node scripts/import-airtable-history.mjs"
  }
}
```

Document:

```bash
npm run history:snapshot -- --output /home/ubuntu/sys_admin/archive/isjobs-airtable-import/2026-07-10
```

- [ ] **Step 5: Verify and commit**

Run:

```bash
npm test -- scripts/lib/airtable-shared-view.test.mjs scripts/lib/airtable-history.test.mjs
npm run typecheck
```

Expected: PASS. Commit as `feat: snapshot public Airtable history`.

---

### Task 3: Database constraints and season-scoped duplicate behavior

**Files:**
- Create: `src/lib/db/migrations/0003_airtable_history_import.sql`
- Modify: `src/lib/domain.ts`
- Modify: `src/lib/domain.test.ts`
- Modify: `src/lib/workflows.ts`
- Modify: `src/lib/workflows.test.ts`
- Modify: `src/lib/db/queries.ts`
- Modify: `src/lib/db/queries.test.ts`
- Modify: `scripts/lib/migrations.test.mjs`

**Interfaces:**
- Extends `JobIdentity` with `seasonId: string | null`.
- Changes duplicate matching to require equal season IDs before comparing URL or text identity.
- Produces migration version `0003` with idempotence and lookup indexes.

- [ ] **Step 1: Write failing cross-season duplicate tests**

```ts
expect(
  detectDuplicateJob(existing2025, { ...candidate, seasonId: "season-2026" }),
).toBeUndefined();
expect(
  detectDuplicateJob(existing2025, { ...candidate, seasonId: "season-2025" }),
).toEqual(existing2025[0]);
```

Also assert `getExistingJobIdentities()` selects and maps `season_id`.

- [ ] **Step 2: Implement season-scoped identity checks**

Add `seasonId` to the candidate passed by `createJobSubmission`, to database identity mapping, and to all existing test fixtures. Preserve URL-first matching within the same season.

- [ ] **Step 3: Write the numbered migration**

```sql
drop index if exists jobs_canonical_url_idx;
create index if not exists jobs_season_canonical_url_idx
  on jobs (season_id, canonical_url);
create unique index if not exists jobs_source_legacy_record_idx
  on jobs (source, legacy_record_id)
  where legacy_record_id <> '';
create unique index if not exists import_batches_source_file_idx
  on import_batches (source_name, source_file);
```

- [ ] **Step 4: Verify and commit**

Run:

```bash
npm test -- src/lib/domain.test.ts src/lib/workflows.test.ts src/lib/db/queries.test.ts scripts/lib/migrations.test.mjs
npm run db:migrations:check
npm run typecheck
```

Expected: manifest lists `0001`, `0002`, `0003`; all tests pass. Commit as `fix: scope job identity by season`.

---

### Task 4: Complete historical season pages and exports

**Files:**
- Modify: `src/lib/db/queries.ts`
- Modify: `src/app/seasons/[year]/page.tsx`
- Modify: `src/app/seasons/[year]/page.test.tsx`
- Modify: `src/app/api/seasons/[year]/jobs/route.ts`
- Create: `src/app/api/seasons/[year]/jobs/route.test.ts`
- Modify: `src/app/api/seasons/[year]/jobs.csv/route.ts`
- Create: `src/app/api/seasons/[year]/jobs.csv/route.test.ts`

**Interfaces:**
- Exports `maximumPublicJobLimit = 1000` from database queries.
- Season page and season exports call `listPublishedJobsForSeason(slug, { limit: maximumPublicJobLimit })`.

- [ ] **Step 1: Write failing 620-row retrieval tests**

Assert the page count, JSON count, and CSV data-row count are 620 when the repository returns 620 jobs. Assert each route passes `{ limit: 1000 }` and unknown seasons still return `404`.

- [ ] **Step 2: Implement explicit bounded retrieval**

Export the existing maximum constant and pass it from the page and both season export routes. Do not change the home-page limit of 8 or remove the SQL clamp.

- [ ] **Step 3: Verify and commit**

Run:

```bash
npm test -- src/app/seasons/'[year]'/page.test.tsx src/app/api/seasons/'[year]'/jobs/route.test.ts src/app/api/seasons/'[year]'/jobs.csv/route.test.ts src/lib/db/queries.test.ts
npm run typecheck
```

Expected: PASS and the 1,000-row bound remains visible in generated SQL. Commit as `fix: return complete historical seasons`.

---

### Task 5: Transactional, idempotent Postgres importer

**Files:**
- Create: `scripts/lib/airtable-history-db.mjs`
- Create: `scripts/lib/airtable-history-db.test.mjs`
- Create: `scripts/import-airtable-history.mjs`
- Modify: `README.md`

**Interfaces:**
- Consumes: verified `manifest.json`, season snapshot files, override JSON, and `DATABASE_URL`.
- Produces: `inspectHistoryImport({ sql, plan })`, `applyHistoryImport({ sql, plan, expectedManifestSha256 })`, and a stable JSON report.

- [ ] **Step 1: Write failing adapter contract tests**

Use a recording transaction client to assert one advisory lock, one transaction, protected-state checks before and after writes, season/maintainer upserts, conservative university/alias upserts, one batch per source, job coalescing, one provenance row per record, and rollback on accounting mismatch.

```js
await expect(applyHistoryImport({ sql, plan, expectedManifestSha256: "wrong" }))
  .rejects.toThrow("Manifest SHA-256 does not match");
expect(recorded.every(entry => entry.transactionId === "tx-1")).toBe(true);
```

- [ ] **Step 2: Implement manifest and protected-state verification**

Refuse apply unless:

```text
ALLOW_ISJOBS_HISTORY_IMPORT=IMPORT_VERIFIED_AIRTABLE_HISTORY
--manifest-sha256=<exact manifestSha256>
```

Capture and compare counts plus stable row hashes for users, season `2026`, its maintainers, applications, sessions, and preexisting jobs.

- [ ] **Step 3: Implement database writes**

Take `pg_advisory_xact_lock(hashtext('isjobs_airtable_history_import'))`. Upsert only seasons `2022`–`2025`, their unlinked public maintainers, universities/aliases, and source-keyed batches. Insert jobs by source record identity; coalesced duplicate records insert additional `job_imports` rows against the same job. Validate final record accounting before returning from the transaction callback.

- [ ] **Step 4: Implement CLI modes**

```bash
npm run history:import -- --snapshot-dir <dir> --dry-run
ALLOW_ISJOBS_HISTORY_IMPORT=IMPORT_VERIFIED_AIRTABLE_HISTORY \
  npm run history:import -- --snapshot-dir <dir> --apply --manifest-sha256 <sha256>
```

Reject simultaneous `--dry-run` and `--apply`, unknown arguments, a missing database URL, a missing snapshot, changed file hashes, source-count drift, and unresolved rows. Never print `DATABASE_URL` or credentials.

- [ ] **Step 5: Verify and commit**

Run:

```bash
npm test -- scripts/lib/airtable-history.test.mjs scripts/lib/airtable-history-db.test.mjs
npm run lint
npm run typecheck
```

Expected: PASS. Commit as `feat: add transactional Airtable importer`.

---

### Task 6: Freeze live source and rehearse against disposable PostgreSQL 17

**Files:**
- Create outside Git: `/home/ubuntu/sys_admin/archive/isjobs-airtable-import/2026-07-10/{2022,2023,2024,2025}.json`
- Create outside Git: `/home/ubuntu/sys_admin/archive/isjobs-airtable-import/2026-07-10/manifest.json`
- Create outside Git: `/home/ubuntu/sys_admin/archive/isjobs-airtable-import/2026-07-10/dry-run-report.json`

**Interfaces:**
- Consumes: completed importer from Tasks 1–5.
- Produces: frozen manifest hash and a zero-unresolved reconciliation report used unchanged in production.

- [ ] **Step 1: Run the full repository gate**

Run: `npm run check`

Expected: lint, typecheck, all Vitest suites, production build, and high-severity audit all exit `0`.

- [ ] **Step 2: Acquire the snapshots**

Run:

```bash
npm run history:snapshot -- \
  --output /home/ubuntu/sys_admin/archive/isjobs-airtable-import/2026-07-10
```

Expected counts: `43`, `620`, `612`, `583`; total `1858`; no Created By key in any file.

- [ ] **Step 3: Run offline dry-run**

Run:

```bash
npm run history:import -- \
  --snapshot-dir /home/ubuntu/sys_admin/archive/isjobs-airtable-import/2026-07-10 \
  --dry-run
```

Expected: zero unresolved rows, 1,858 provenance rows, explicit duplicate/coalescing counts, and no database writes.

- [ ] **Step 4: Create disposable PostgreSQL 17 and apply migrations**

Run:

```bash
docker rm -f isjobs-history-rehearsal 2>/dev/null || true
docker run -d --name isjobs-history-rehearsal \
  -e POSTGRES_USER=isjobs \
  -e POSTGRES_PASSWORD=rehearsal-only \
  -e POSTGRES_DB=isjobs_history_test \
  -p 127.0.0.1:55439:5432 \
  postgres:17-alpine
until docker exec isjobs-history-rehearsal pg_isready -U isjobs -d isjobs_history_test; do sleep 1; done
DATABASE_URL=postgres://isjobs:rehearsal-only@127.0.0.1:55439/isjobs_history_test \
  node scripts/migrate.mjs
```

Expected: migrations `0001`, `0002`, and `0003` apply successfully.

- [ ] **Step 5: Apply twice and prove idempotence**

Bootstrap one `2026` season and one admin fixture, then run:

```bash
SNAPSHOT_DIR=/home/ubuntu/sys_admin/archive/isjobs-airtable-import/2026-07-10
MANIFEST_SHA=$(node -e 'const m=require(process.argv[1]); process.stdout.write(m.manifestSha256)' "$SNAPSHOT_DIR/manifest.json")
export DATABASE_URL=postgres://isjobs:rehearsal-only@127.0.0.1:55439/isjobs_history_test
export ALLOW_ISJOBS_HISTORY_IMPORT=IMPORT_VERIFIED_AIRTABLE_HISTORY
npm run history:import -- --snapshot-dir "$SNAPSHOT_DIR" --apply --manifest-sha256 "$MANIFEST_SHA"
npm run history:import -- --snapshot-dir "$SNAPSHOT_DIR" --apply --manifest-sha256 "$MANIFEST_SHA"
```

Expected: the first apply reconciles all 1,858 source records; the second reports zero new seasons, universities, jobs, batches, aliases, and provenance rows. A SQL comparison confirms the protected `2026` fixture and admin hash are unchanged.

- [ ] **Step 6: Remove the disposable database and commit final code/docs**

Run:

```bash
docker rm -f isjobs-history-rehearsal
npm run check
git status --short
```

Commit only reviewed source/test/documentation changes as `feat: import Airtable season history`, then push branch `agent/airtable-history-import`.

---

### Task 7: Production backup, deployment, import, and verification

**Files:**
- Modify: `/home/ubuntu/sys_admin/docs/services/ISJOBS_COOLIFY_SETUP.md`
- Modify: `/home/ubuntu/sys_admin/docs/history/AGENTS_COOLIFY_HISTORY.md`

**Interfaces:**
- Consumes: passing private-repository commit, frozen snapshot hash, rehearsal report, Coolify app `wo0kskc840k00k0ssskkkkg8`, and database `x48gcook4ksk00s8gkkggcgg`.
- Produces: imported production seasons, verified public archive, verified backup, deployment record, and updated operations runbook.

- [ ] **Step 1: Verify exact GitHub commit and CI**

Confirm local `HEAD`, `origin/main`, and the latest successful GitHub Actions SHA are identical before deployment.

- [ ] **Step 2: Deploy migration/importer code through Coolify**

Deploy the exact SHA and wait for a terminal `finished` status. Verify startup reports migration `0003` applied and `/api/health` returns `200`.

- [ ] **Step 3: Create and verify pre-import backup**

Run with database container `x48gcook4ksk00s8gkkggcgg`:

```bash
ARCHIVE=/home/ubuntu/sys_admin/archive/isjobs-airtable-import/2026-07-10
sudo docker exec x48gcook4ksk00s8gkkggcgg \
  pg_dump -U isjobs -d isjobs -Fc -f /tmp/production-pre-import.dump
sudo docker exec x48gcook4ksk00s8gkkggcgg \
  pg_restore --list /tmp/production-pre-import.dump >/dev/null
sudo docker cp \
  x48gcook4ksk00s8gkkggcgg:/tmp/production-pre-import.dump \
  "$ARCHIVE/production-pre-import.dump"
sudo docker exec x48gcook4ksk00s8gkkggcgg rm -f /tmp/production-pre-import.dump
sha256sum "$ARCHIVE/production-pre-import.dump"
stat -c '%s' "$ARCHIVE/production-pre-import.dump"
```

Expected: `pg_restore --list` exits `0`, the dump is nonempty, and hash plus size are recorded outside the database volume.

- [ ] **Step 4: Record protected production fingerprints**

Store pre-import counts and SHA-256 aggregates for users, sessions, applications, existing jobs, season `2026`, and its maintainers in `production-pre-import-state.json` without passwords or session tokens.

- [ ] **Step 5: Copy the frozen snapshot into the running app container and apply**

Copy only the four snapshot files, manifest, and override file into a temporary container directory. Run the importer with the exact manifest hash and confirmation value. Remove the container copy after successful verification.

- [ ] **Step 6: Verify database reconciliation**

Prove:

```text
job_imports(source seasons 2022-2025) = 1858
unresolved = 0
season slugs = 2022, 2023, 2024, 2025, 2026
all imported jobs status = published
all imported jobs season_id and university_id are non-null
protected pre/post fingerprints match
second production dry-run reports no pending writes
```

- [ ] **Step 7: Verify public APIs and browser UX**

For each slug `2022`–`2025`, compare Postgres job count to `/api/seasons/<slug>/jobs` count and CSV data-row count. Verify season pages return `200`, show the same counts, expose no private/provenance keys, and have no console errors or horizontal overflow at `1440x900` and `390x844`. Recheck `/api/health`, HTTP-to-HTTPS redirect, TLS, authenticated admin dashboard, and moderation page.

- [ ] **Step 8: Document and retain rollback artifacts**

Append source hashes, final counts, backup hash/path, deployment UUID, import timestamp, idempotence result, and verification evidence to the canonical service runbook and Coolify history. Do not store credentials or full source snapshots in Git.

- [ ] **Step 9: Final audit**

Re-read the approved design requirement by requirement, inspect Git status/diff, production table counts, Coolify status, public output, backup verification, and runbook. Only then mark the end-to-end goal complete.
