import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  createMigrationManifest,
  migrationChecksum,
  verifyAppliedMigrations,
} from "./migrations.mjs";

describe("migration manifest", () => {
  it("replaces password accounts with one passkey credential per user", async () => {
    const migrationsDirectory = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../../src/lib/db/migrations",
    );
    const sql = await readFile(
      path.join(migrationsDirectory, "0004_passkey_only_authentication.sql"),
      "utf8",
    );

    expect(sql).toContain("delete from users");
    expect(sql).toContain("drop column email");
    expect(sql).toContain("drop column password_hash");
    expect(sql).toContain("create table passkey_credentials");
    expect(sql).toContain("user_id uuid not null unique references users(id) on delete cascade");
    expect(sql).toContain("create table webauthn_challenges");
    expect(sql).toContain("create index webauthn_challenges_expires_idx");
  });

  it("adds username and password credentials without changing passkey users", async () => {
    const migrationsDirectory = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../../src/lib/db/migrations",
    );
    const sql = await readFile(
      path.join(migrationsDirectory, "0008_password_credentials.sql"),
      "utf8",
    );

    expect(sql).toContain("create table password_credentials");
    expect(sql).toContain("user_id uuid primary key references users(id) on delete cascade");
    expect(sql).toContain("constraint password_credentials_username_unique unique (username)");
    expect(sql).toContain("username = lower(username)");
    expect(sql).toContain("char_length(username) between 3 and 32");
    expect(sql).toContain("alter table password_credentials enable row level security");
    expect(sql).toContain("revoke all privileges on table password_credentials from public");
    expect(sql).toContain("rolname = 'anon'");
    expect(sql).toContain("rolname = 'authenticated'");
    expect(sql).not.toContain("delete from users");
    expect(sql).not.toContain("alter table passkey_credentials");
  });

  it("adds generation-bound sessions and named multiple passkeys safely", async () => {
    const migrationsDirectory = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../../src/lib/db/migrations",
    );
    const sql = await readFile(
      path.join(migrationsDirectory, "0019_multiple_passkeys.sql"),
      "utf8",
    );

    expect(sql).toContain("set local lock_timeout = '2s'");
    expect(sql).toContain("set local statement_timeout = '30s'");
    expect(sql).toContain("alter table public.users");
    expect(sql).toContain("add column auth_generation bigint not null default 0");
    expect(sql).toContain("users_auth_generation_check");
    expect(sql).toContain("alter table public.sessions");
    expect(sql).toContain("sessions_auth_generation_check");
    expect(sql).toContain("alter table public.webauthn_challenges");
    expect(sql).toContain("drop constraint webauthn_challenges_check");
    expect(sql).toContain("pending_auth_generation bigint");
    expect(sql).toContain("webauthn_challenges_state_check");
    expect(sql).toContain("ceremony = 'registration'");
    expect(sql).toContain("pending_user_id is not null");
    expect(sql).toContain("pending_name is not null");
    expect(sql).toContain("ceremony = 'authentication'");
    expect(sql).toContain("pending_name is null");
    expect(sql).toContain("pending_auth_generation is null");
    expect(sql).toContain("alter table public.passkey_credentials");
    expect(sql).toContain("drop constraint if exists passkey_credentials_user_id_key");
    expect(sql).toContain("add column display_name text not null default 'Passkey'");
    expect(sql).toContain("add column last_used_at timestamptz");
    expect(sql).toContain("display_name = btrim(display_name)");
    expect(sql).toContain("char_length(display_name) between 1 and 80");
    expect(sql).toContain("create index passkey_credentials_user_id_idx");
    expect(sql).toContain("on public.passkey_credentials (user_id)");
    expect(sql).toContain("update public.passkey_credentials");
    expect(sql).toContain("set last_used_at = updated_at");
    expect(sql).toContain("where updated_at > created_at");
  });

  it("adds query-path indexes without rewriting historical search migrations", async () => {
    const migrationsDirectory = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../../src/lib/db/migrations",
    );
    const sql = await readFile(
      path.join(migrationsDirectory, "0009_query_performance.sql"),
      "utf8",
    );

    expect(sql).toContain("create schema if not exists extensions");
    expect(sql).toContain("create extension if not exists pg_trgm with schema extensions");
    expect(sql).toContain("set local search_path = public, extensions");
    expect(sql).toContain("create index jobs_published_season_order_idx");
    expect(sql).toContain("create index applications_user_created_idx");
    expect(sql).toContain("create index application_events_application_occurred_id_idx");
    expect(sql).toContain("create index sessions_expires_idx");
    expect(sql).toContain("gin_trgm_ops");
    expect(sql).not.toContain("drop index");
    expect(sql).not.toContain("jobs_search_idx");
  });

  it("adds season-scoped indexes for the default posted and added date sorts", async () => {
    const migrationsDirectory = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../../src/lib/db/migrations",
    );
    const sql = await readFile(
      path.join(migrationsDirectory, "0016_job_date_sort_indexes.sql"),
      "utf8",
    );
    const normalizedSql = sql.replace(/\s+/g, " ");

    expect(normalizedSql).toContain(
      "create index jobs_published_season_posted_order_idx on jobs (season_id, posted_on desc nulls last, created_at desc, id asc) where status = 'published'",
    );
    expect(normalizedSql).toContain(
      "create index jobs_published_season_created_order_idx on jobs (season_id, created_at desc, id desc) where status = 'published'",
    );
    expect(sql).not.toContain("drop index");
  });

  it("backfills and constrains canonical season slugs", async () => {
    const migrationsDirectory = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../../src/lib/db/migrations",
    );
    const sql = await readFile(
      path.join(migrationsDirectory, "0011_standard_season_slug.sql"),
      "utf8",
    );

    expect(sql).toContain("extract(year from starts_on)::integer::text");
    expect(sql).toContain("multiple seasons share a starting year");
    expect(sql).toContain("reserved migration slug prefix is already in use");
    expect(sql).toContain("'__season_slug_migration__' || id::text");
    expect(sql).toContain("update seasons");
    expect(sql).toContain("add constraint seasons_slug_format_check");
    expect(sql).toContain("check (slug ~ '^[0-9]{4}$') not valid");
    expect(sql).toContain("add constraint seasons_slug_start_year_check");
    expect(sql).toContain(
      "check (slug = extract(year from starts_on)::integer::text) not valid",
    );
    expect(sql).toContain("validate constraint seasons_slug_format_check");
    expect(sql).toContain("validate constraint seasons_slug_start_year_check");
  });

  it("adds a constrained job-first tracker title preference", async () => {
    const migrationsDirectory = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../../src/lib/db/migrations",
    );
    const sql = await readFile(
      path.join(migrationsDirectory, "0014_tracker_title_preference.sql"),
      "utf8",
    );

    expect(sql).toContain("add column tracker_title_preference text not null default 'job'");
    expect(sql).toContain("add constraint users_tracker_title_preference_check");
    expect(sql).toContain("check (tracker_title_preference in ('job', 'university')) not valid");
    expect(sql).toContain("validate constraint users_tracker_title_preference_check");
  });

  it("adds account suspension without exposing another table", async () => {
    const migrationsDirectory = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../../src/lib/db/migrations",
    );
    const sql = await readFile(
      path.join(migrationsDirectory, "0015_user_suspension.sql"),
      "utf8",
    );

    expect(sql).toContain("alter table users");
    expect(sql).toContain("add column suspended_at timestamptz");
    expect(sql).toContain("create index users_role_suspended_created_idx");
    expect(sql).not.toContain("create table");
  });

  it("locks down every public table behind non-forced RLS", async () => {
    const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
    const migrationsDirectory = path.join(projectRoot, "src/lib/db/migrations");
    const sql = await readFile(
      path.join(migrationsDirectory, "0010_rls_hardening.sql"),
      "utf8",
    );
    const migrationRunner = await readFile(path.join(projectRoot, "scripts/migrate.mjs"), "utf8");
    const expectedTables = [
      "api_tokens",
      "application_events",
      "applications",
      "audit_log",
      "auth_rate_limits",
      "import_batches",
      "job_imports",
      "job_reports",
      "jobs",
      "oauth_authorization_codes",
      "oauth_clients",
      "oauth_refresh_tokens",
      "passkey_credentials",
      "password_credentials",
      "saved_job_filters",
      "schema_migrations",
      "season_maintainers",
      "season_moderators",
      "seasons",
      "sessions",
      "universities",
      "university_aliases",
      "users",
      "webauthn_challenges",
    ];
    const targetTables = [...sql.matchAll(/^    '([a-z_]+)'[,]?$/gm)].map((match) => match[1]);

    expect(targetTables).toEqual(expectedTables);
    expect(sql).toContain("set local lock_timeout = '2s'");
    expect(sql).toContain("Unexpected public table set; refusing RLS migration");
    expect(sql).toContain("alter table public.%I enable row level security");
    expect(sql).toContain("create policy deny_data_api_access on public.%I");
    expect(sql).toContain("as permissive for all to public");
    expect(sql).toContain("using (false) with check (false)");
    expect(sql).toContain("array['anon', 'authenticated', 'service_role']");
    expect(sql).toContain("revoke all privileges on tables from %I");
    expect(sql).toContain("revoke all privileges on sequences from %I");
    expect(sql).toContain("revoke execute on functions from %I");
    expect(sql).not.toMatch(/force row level security/i);
    expect(migrationRunner).toContain('migrationCompatibilityFrontier = "0030"');
  });

  it("assigns every private application to a season with linked-job consistency", async () => {
    const migrationsDirectory = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../../src/lib/db/migrations",
    );
    const sql = await readFile(
      path.join(migrationsDirectory, "0022_season_trackers.sql"),
      "utf8",
    );
    const normalizedSql = sql.replace(/\s+/g, " ");

    expect(sql).toContain("add column season_id uuid");
    expect(sql).toContain("set season_id = jobs.season_id");
    expect(sql).toContain("applications.created_at at time zone 'UTC'");
    expect(sql).toContain("extract(month from applications.created_at at time zone 'UTC') < 6");
    expect(sql).toContain("Unable to assign every application to a season");
    expect(normalizedSql).toContain(
      "add constraint jobs_id_season_id_unique unique (id, season_id)",
    );
    expect(normalizedSql).toContain(
      "add constraint applications_season_id_fkey foreign key (season_id) references public.seasons(id) on delete restrict not valid",
    );
    expect(normalizedSql).toContain(
      "foreign key (job_id, season_id) references public.jobs(id, season_id) on update cascade on delete set null (job_id) not valid",
    );
    expect(sql).toContain("validate constraint applications_season_id_fkey");
    expect(sql).toContain("validate constraint applications_job_season_id_fkey");
    expect(sql).toContain("alter column season_id set not null");
    expect(normalizedSql).toContain(
      "create index applications_user_season_created_idx on public.applications (user_id, season_id, created_at desc, id desc)",
    );
    expect(normalizedSql).toContain(
      "create index applications_season_idx on public.applications (season_id)",
    );
  });

  it("covers the composite application job-season foreign key", async () => {
    const migrationsDirectory = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../../src/lib/db/migrations",
    );
    const sql = await readFile(
      path.join(migrationsDirectory, "0023_application_job_season_index.sql"),
      "utf8",
    );

    expect(sql.replace(/\s+/g, " ")).toContain(
      "create index applications_job_season_idx on public.applications (job_id, season_id)",
    );
  });

  it("keeps legacy application inserts compatible with season trackers", async () => {
    const migrationsDirectory = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../../src/lib/db/migrations",
    );
    const sql = await readFile(
      path.join(
        migrationsDirectory,
        "0024_application_season_insert_compatibility.sql",
      ),
      "utf8",
    );
    const normalizedSql = sql.replace(/\s+/g, " ");

    expect(normalizedSql).toContain(
      "create function public.assign_application_season() returns trigger language plpgsql security invoker",
    );
    expect(sql).toContain("set search_path = pg_catalog, public");
    expect(sql).toContain("where jobs.id = new.job_id");
    expect(sql).toContain("for share");
    expect(sql).toContain("coalesce(new.created_at, now()) at time zone 'UTC'");
    expect(sql).toContain("Unable to assign application to a season");
    expect(normalizedSql).toContain(
      "create trigger applications_assign_season_before_insert before insert on public.applications for each row when (new.season_id is null) execute function public.assign_application_season()",
    );
    expect(sql).toContain(
      "revoke all on function public.assign_application_season() from public",
    );
  });

  it("adds a constrained priority-deadline policy and public edit history", async () => {
    const migrationsDirectory = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../../src/lib/db/migrations",
    );
    const sql = await readFile(
      path.join(migrationsDirectory, "0025_priority_deadline.sql"),
      "utf8",
    );
    const normalizedSql = sql.replace(/\s+/g, " ");

    expect(normalizedSql).toContain(
      "add column deadline_is_priority boolean not null default false",
    );
    expect(normalizedSql).toContain(
      "check (not deadline_is_priority or deadline is not null) not valid",
    );
    expect(sql).toContain("validate constraint jobs_priority_deadline_requires_date_check");
    expect(sql).toContain("'field', 'deadlineIsPriority'");
    expect(normalizedSql).toContain(
      "after update of position_name, university_id, university, school_department, url, application_url, job_types, tenure_track, deadline, deadline_is_priority, posted_on, region, season_id, status",
    );
  });

  it("adds private evidence-backed job suggestions and a least-privilege scope", async () => {
    const projectRoot = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../..",
    );
    const migrationsDirectory = path.join(
      projectRoot,
      "src/lib/db/migrations",
    );
    const [sql, migrationRunner] = await Promise.all([
      readFile(
        path.join(
          migrationsDirectory,
          "0026_ai_job_edit_suggestions.sql",
        ),
        "utf8",
      ),
      readFile(path.join(projectRoot, "scripts/migrate.mjs"), "utf8"),
    ]);
    const normalizedSql = sql.replace(/\s+/g, " ");

    expect(sql).toContain("set local lock_timeout = '2s'");
    expect(sql).toContain("set local statement_timeout = '30s'");
    expect(sql).toContain("create table public.job_edit_suggestions");
    expect(sql).toContain("references public.jobs(id) on delete cascade");
    expect(sql).toContain("'partially_accepted'");
    expect(sql).toContain("proposed_changes <> '{}'::jsonb");
    expect(sql).not.toContain("jsonb_object_length");
    expect(sql).toContain("request_hash text not null");
    expect(sql).toContain(
      "reviewed_by uuid references public.users(id) on delete set null",
    );
    expect(sql).not.toContain(
      "job_edit_suggestions_reviewer_pair_check",
    );
    expect(normalizedSql).toContain(
      "status = 'accepted' and applied_changes <> '{}'::jsonb and cardinality(declined_fields) = 0 and review_reason is null and reviewed_at is not null and resolved_at is not null",
    );
    expect(normalizedSql).toContain(
      "status = 'partially_accepted' and applied_changes <> '{}'::jsonb and cardinality(declined_fields) > 0 and review_reason is null and reviewed_at is not null and resolved_at is not null",
    );
    expect(sql).toContain("job_edit_suggestions_token_submitted_idx");
    expect(sql).toContain("job_edit_suggestions_token_pending_idx");
    expect(sql).toContain("job_edit_suggestions_submitter_submitted_idx");
    expect(sql).toContain("job_edit_suggestions_token_external_id_idx");
    expect(sql).toContain("job_edit_suggestions_token_pending_content_idx");
    expect(normalizedSql).toContain(
      "on public.job_edit_suggestions (submitted_by_token_id, submitted_at desc, id) where submitted_by_token_id is not null",
    );
    expect(normalizedSql).toContain(
      "on public.job_edit_suggestions (submitted_by_token_id, submitted_at, id) where submitted_by_token_id is not null and status = 'pending'",
    );
    expect(sql).toContain(
      "alter table public.job_edit_suggestions enable row level security",
    );
    expect(sql).toContain(
      "create policy deny_data_api_access on public.job_edit_suggestions",
    );
    expect(sql).toContain(
      "revoke all privileges on table public.job_edit_suggestions from public",
    );
    expect(sql).toContain(
      "array['anon', 'authenticated', 'service_role']",
    );
    for (const table of [
      "public.api_tokens",
      "public.oauth_authorization_codes",
      "public.oauth_refresh_tokens",
    ]) {
      expect(normalizedSql).toContain(`alter table ${table}`);
    }
    expect(normalizedSql).toContain(
      "check (cardinality(scopes) between 1 and 6)",
    );
    expect(sql).toContain("'jobs:suggest'");
    expect(migrationRunner).toContain(
      'migrationCompatibilityFrontier = "0030"',
    );
  });

  it("adds editioned university identifiers and Carnegie classifications without Data API access", async () => {
    const projectRoot = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../..",
    );
    const sql = await readFile(
      path.join(
        projectRoot,
        "src/lib/db/migrations/0027_university_profiles.sql",
      ),
      "utf8",
    );
    const normalizedSql = sql.replace(/\s+/g, " ");

    expect(sql).toContain("set local lock_timeout = '2s'");
    expect(sql).toContain("create table public.university_external_identifiers");
    expect(sql).toContain("create table public.university_classifications");
    expect(normalizedSql).toContain(
      "unique (university_id, identifier_namespace)",
    );
    expect(normalizedSql).toContain(
      "unique (identifier_namespace, identifier_value)",
    );
    expect(normalizedSql).toContain(
      "unique (university_id, classification_scheme, edition_year)",
    );
    expect(sql).toContain("'carnegie_research'");
    expect(sql).toContain("'carnegie_institutional'");
    expect(normalizedSql).toContain(
      "classification_scheme, edition_year desc, classification_code, university_id",
    );
    expect(normalizedSql).toContain(
      "create index jobs_published_university_history_idx on public.jobs ( university_id, posted_on desc nulls last, created_at desc, id desc ) include (season_id, updated_at) where status = 'published' and university_id is not null",
    );
    expect(sql).toContain(
      "references public.import_batches(id) on delete restrict",
    );
    for (const table of [
      "university_external_identifiers",
      "university_classifications",
    ]) {
      expect(sql).toContain(
        `alter table public.${table} enable row level security`,
      );
      expect(sql).toContain(
        `create policy deny_data_api_access on public.${table}`,
      );
      expect(sql).toContain(
        `revoke all privileges on table public.${table} from public`,
      );
    }
    expect(sql).toContain("array['anon', 'authenticated', 'service_role']");
    expect(sql).not.toMatch(/force row level security/i);
  });

  it("loads only the reviewed exact-name Carnegie 2025 subset with pinned provenance", async () => {
    const projectRoot = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../..",
    );
    const sql = await readFile(
      path.join(
        projectRoot,
        "src/lib/db/migrations/0028_carnegie_2025_classifications.sql",
      ),
      "utf8",
    );
    const inputMatch = sql.match(
      /from jsonb_to_recordset\('([\s\S]*?)'::jsonb\) as input/u,
    );
    expect(inputMatch).not.toBeNull();
    const rows = JSON.parse(inputMatch[1].replaceAll("''", "'"));
    const researchCounts = Object.groupBy(
      rows,
      (row) => row.research_code,
    );

    expect(rows).toHaveLength(358);
    expect(new Set(rows.map((row) => row.canonical_name)).size).toBe(358);
    expect(new Set(rows.map((row) => row.unitid)).size).toBe(358);
    for (const excludedName of [
      "Bethel University",
      "Hult International Business School",
      "York University",
    ]) {
      expect(rows.some((row) => row.canonical_name === excludedName)).toBe(false);
    }
    expect(Object.fromEntries(
      Object.entries(researchCounts).map(([code, values]) => [code, values.length]),
    )).toEqual({
      "-2": 156,
      R1: 98,
      R2: 56,
      RCU: 48,
    });
    expect(sql).toContain(
      "Carnegie-derived classification rows from the 2025 Public Data File",
    );
    expect(sql).toContain("CC BY-NC-SA 4.0");
    expect(sql).toContain(
      "3f0554e56128fb986773c8d40e549176e15d87671a831c332f4eb1d2fe0a7885",
    );
    expect(sql).toContain("research_code in ('R1', 'R2', 'RCU', '-2')");
    expect(sql).toContain("universities.name = reviewed.canonical_name");
    expect(sql).toContain("Existing IPEDS UNITID conflicts");
    expect(sql).toContain("Existing 2025 Carnegie classification conflicts");
    expect(sql).toContain(
      "existing.import_batch_id is distinct from source_batch.id",
    );
    expect(sql).not.toMatch(/550e8400|university_id\s*=\s*'[0-9a-f-]{36}'/u);
    expect(sql).not.toContain("expected matched university");
  });

  it("adds default-empty Carnegie research selections to saved job filters", async () => {
    const migrationsDirectory = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../../src/lib/db/migrations",
    );
    const sql = await readFile(
      path.join(
        migrationsDirectory,
        "0029_saved_job_filter_research_classifications.sql",
      ),
      "utf8",
    );

    expect(sql).toContain("set local lock_timeout = '2s'");
    expect(sql).toContain("set local statement_timeout = '30s'");
    expect(sql).toContain("alter table public.saved_job_filters");
    expect(sql).toContain(
      "add column research_classifications text[] not null default '{}'",
    );
    expect(sql).toContain("saved_job_filters_research_classifications_check");
    expect(sql).toContain("research_classifications <@ array[");
    expect(sql).toContain("'r1'");
    expect(sql).toContain("'unavailable'");
    expect(sql).toContain(
      "validate constraint saved_job_filters_research_classifications_check",
    );
    expect(sql).not.toMatch(/drop\s|delete\s|truncate\s/iu);
  });

  it("reconciles the saved-filter migration version collision without rewriting applied SQL", async () => {
    const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
    const migrationsDirectory = path.join(projectRoot, "src/lib/db/migrations");
    const [migrationRunner, historicalSql, canonicalSql, reconciliationSql] = await Promise.all([
      readFile(path.join(projectRoot, "scripts/migrate.mjs"), "utf8"),
      readFile(
        path.join(
          migrationsDirectory,
          "0020_saved_job_filter_tenure_tracks.sql",
        ),
        "utf8",
      ),
      readFile(
        path.join(
          migrationsDirectory,
          "0021_saved_job_filter_tenure_tracks.sql",
        ),
        "utf8",
      ),
      readFile(
        path.join(
          migrationsDirectory,
          "0021_reconcile_saved_job_filter_tenure_tracks.sql",
        ),
        "utf8",
      ),
    ]);

    expect(migrationRunner).toContain('"0020_saved_job_filter_tenure_tracks.sql"');
    expect(migrationRunner).toContain('"0021_reconcile_saved_job_filter_tenure_tracks.sql"');
    expect(migrationRunner).toContain("supersededMigrationFilenames.has(name)");
    expect(canonicalSql).toBe(historicalSql);
    expect(migrationChecksum(canonicalSql)).toBe(
      "14bb5b16b49aa06cb161927ece543ba7112752d53c3c6453534d38faa5f80daf",
    );
    expect(
      createMigrationManifest([
        {
          filename: "0021_saved_job_filter_tenure_tracks.sql",
          sql: canonicalSql,
        },
      ]),
    ).toEqual([
      expect.objectContaining({
        version: "0021",
        name: "saved_job_filter_tenure_tracks",
      }),
    ]);
    expect(reconciliationSql).toContain("add column if not exists tenure_tracks text[]");
    expect(reconciliationSql).toContain("where tenure_tracks is null");
    expect(reconciliationSql).toContain("alter column tenure_tracks set not null");
  });

  it("adds an RLS-protected public-field job edit history", async () => {
    const migrationsDirectory = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../../src/lib/db/migrations",
    );
    const sql = await readFile(
      path.join(migrationsDirectory, "0012_job_edit_history.sql"),
      "utf8",
    );
    const normalizedSql = sql.replace(/\s+/g, " ");

    expect(sql).toContain("create table public.job_edit_history");
    expect(normalizedSql).toContain(
      "lock table public.jobs, public.seasons, public.universities in share row exclusive mode",
    );
    expect(sql).toContain("job_edit_history_job_published_idx");
    expect(sql).toContain("create function public.record_job_edit_history()");
    expect(sql).toContain("create function public.record_university_job_edit_history()");
    expect(sql).toContain("create function public.record_season_job_edit_history()");
    expect(sql).toContain("jobs_edit_history_insert_trigger");
    expect(sql).toContain("jobs_edit_history_update_trigger");
    expect(sql).toContain("universities_job_edit_history_update_trigger");
    expect(sql).toContain("seasons_job_edit_history_update_trigger");
    expect(sql).toContain("old.status is distinct from 'published'");
    expect(sql).toContain("jobs.status = 'published'");
    expect(sql).toContain("jsonb_array_length(public_changes) > 0");
    expect(sql).toContain("alter table public.job_edit_history enable row level security");
    expect(sql).toContain("create policy deny_data_api_access on public.job_edit_history");
    expect(sql).toContain("revoke all on function public.record_job_edit_history() from public");
    expect(sql).not.toContain("security definer");
    for (const privateField of [
      "approved_by",
      "submitted_by",
      "submitter_anonymous",
      "application_contact",
      "notes",
    ]) {
      expect(sql).not.toContain(`'field', '${privateField}'`);
    }
  });

  it("avoids unchanged job reference lookups without losing fallback history", async () => {
    const migrationsDirectory = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../../src/lib/db/migrations",
    );
    const sql = await readFile(
      path.join(migrationsDirectory, "0013_optimize_job_edit_history_trigger.sql"),
      "utf8",
    );

    expect(sql).toContain("create or replace function public.record_job_edit_history()");
    expect(sql).toContain(
      "if old.university_id is distinct from new.university_id then",
    );
    expect(sql).toContain("elsif old.university_id is not null then");
    expect(sql).toContain("if old.season_id is distinct from new.season_id then");
    expect(sql).toContain("set search_path = pg_catalog, public");
    expect(sql).toContain("old.status is distinct from 'published'");
    expect(sql).toContain("jsonb_array_length(public_changes) > 0");
    expect(sql).toContain("revoke all on function public.record_job_edit_history() from public");
    expect(sql).not.toContain("security definer");
    for (const privateField of [
      "approved_by",
      "submitted_by",
      "submitter_anonymous",
      "application_contact",
      "notes",
    ]) {
      expect(sql).not.toContain(`'field', '${privateField}'`);
    }
  });

  it("records original posting date changes in public job history", async () => {
    const migrationsDirectory = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../../src/lib/db/migrations",
    );
    const sql = await readFile(
      path.join(migrationsDirectory, "0017_job_posted_edit_history.sql"),
      "utf8",
    );

    expect(sql).toContain("create or replace function public.record_job_edit_history()");
    expect(sql).toContain("if old.posted_on is distinct from new.posted_on then");
    expect(sql).toContain("'field', 'postedOn'");
    expect(sql).toContain("'previousValue', old.posted_on");
    expect(sql).toContain("'newValue', new.posted_on");
    expect(sql).toContain("drop trigger jobs_edit_history_update_trigger on public.jobs");
    expect(sql.replace(/\s+/g, " ")).toContain(
      "after update of position_name, university_id, university, school_department, url, job_types, tenure_track, deadline, posted_on, region, season_id, status on public.jobs",
    );
    expect(sql).toContain("revoke all on function public.record_job_edit_history() from public");
    expect(sql).not.toContain("security definer");
  });

  it("adds an optional application URL to coalesced public job history", async () => {
    const migrationsDirectory = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../../src/lib/db/migrations",
    );
    const sql = await readFile(
      path.join(migrationsDirectory, "0020_job_application_url.sql"),
      "utf8",
    );
    const normalizedSql = sql.replace(/\s+/g, " ");

    expect(normalizedSql).toContain(
      "add column application_url text not null default '', add constraint jobs_application_http_url_check check (application_url = '' or application_url ~* '^https?://') not valid",
    );
    expect(normalizedSql).toContain(
      "validate constraint jobs_application_http_url_check",
    );
    expect(sql).toContain("create or replace function public.record_job_edit_history()");
    expect(sql).toContain("if old.application_url is distinct from new.application_url then");
    expect(sql).toContain("'field', 'applicationUrl'");
    expect(sql).toContain("'previousValue', old.application_url");
    expect(sql).toContain("'newValue', new.application_url");
    expect(normalizedSql).toContain(
      "after update of position_name, university_id, university, school_department, url, application_url, job_types, tenure_track, deadline, posted_on, region, season_id, status on public.jobs",
    );
    expect(sql.match(/'updated', public_changes/g)).toHaveLength(1);
    expect(sql).toContain("revoke all on function public.record_job_edit_history() from public");
    expect(sql).not.toContain("security definer");
  });

  it("adds a dedicated job-edit API scope without changing existing grants", async () => {
    const migrationsDirectory = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../../src/lib/db/migrations",
    );
    const sql = await readFile(
      path.join(migrationsDirectory, "0018_job_edit_api_scope.sql"),
      "utf8",
    );
    const normalizedSql = sql.replace(/\s+/g, " ");

    for (const table of [
      "api_tokens",
      "oauth_authorization_codes",
      "oauth_refresh_tokens",
    ]) {
      expect(normalizedSql).toContain(`alter table ${table}`);
    }
    expect(normalizedSql).toContain("check (cardinality(scopes) between 1 and 5)");
    expect(sql).toContain("'jobs:edit'");
    expect(sql).not.toMatch(/\bupdate\b/i);
  });

  it("keeps every repository-created public table covered by RLS", async () => {
    const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
    const migrationsDirectory = path.join(projectRoot, "src/lib/db/migrations");
    const migrationFiles = (await readdir(migrationsDirectory))
      .filter((filename) => filename.endsWith(".sql"))
      .sort();
    const sources = [
      await readFile(path.join(projectRoot, "src/lib/db/schema.sql"), "utf8"),
      await readFile(path.join(projectRoot, "scripts/migrate.mjs"), "utf8"),
      ...await Promise.all(
        migrationFiles.map((filename) =>
          readFile(path.join(migrationsDirectory, filename), "utf8"),
        ),
      ),
    ];
    const rlsMigration = await readFile(
      path.join(migrationsDirectory, "0010_rls_hardening.sql"),
      "utf8",
    );
    const createdTables = new Set();
    const coveredTables = new Set(
      [...rlsMigration.matchAll(/^    '([a-z_]+)'[,]?$/gm)].map((match) => match[1]),
    );

    for (const source of sources) {
      for (const match of source.matchAll(
        /\bcreate table(?: if not exists)?\s+(?:public\.)?([a-z][a-z0-9_]*)(?![a-z0-9_.])/gi,
      )) {
        createdTables.add(match[1]);
      }
      for (const match of source.matchAll(
        /\balter table\s+(?:public\.)?([a-z][a-z0-9_]*)\s+enable row level security/gi,
      )) {
        coveredTables.add(match[1]);
      }
    }

    expect([...coveredTables].sort()).toEqual([...createdTables].sort());
  });

  it("includes the season-scoped Airtable history migration", async () => {
    const migrationsDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../src/lib/db/migrations");
    const sql = await readFile(path.join(migrationsDirectory, "0003_airtable_history_import.sql"), "utf8");

    expect(sql).toBe(`drop index if exists jobs_canonical_url_idx;
create index if not exists jobs_season_canonical_url_idx
  on jobs (season_id, canonical_url);
create unique index if not exists jobs_source_legacy_record_idx
  on jobs (source, legacy_record_id)
  where legacy_record_id <> '';
create unique index if not exists import_batches_source_file_idx
  on import_batches (source_name, source_file);
`);
  });

  it("sorts numbered migrations deterministically and records checksums", () => {
    const manifest = createMigrationManifest([
      { filename: "0002_hardening.sql", sql: "select 2;" },
      { filename: "0001_initial.sql", sql: "select 1;" },
    ]);

    expect(manifest.map((migration) => migration.version)).toEqual(["0001", "0002"]);
    expect(manifest[0]).toMatchObject({
      name: "initial",
      checksum: migrationChecksum("select 1;"),
    });
  });

  it("rejects duplicate migration versions", () => {
    expect(() =>
      createMigrationManifest([
        { filename: "0001_initial.sql", sql: "select 1;" },
        { filename: "0001_again.sql", sql: "select 2;" },
      ]),
    ).toThrow("Duplicate migration version 0001");
  });

  it("rejects invalid migration filenames", () => {
    expect(() => createMigrationManifest([{ filename: "schema.sql", sql: "select 1;" }])).toThrow(
      "Invalid migration filename schema.sql",
    );
  });

  it("detects changed and missing historical migrations", () => {
    const manifest = createMigrationManifest([{ filename: "0001_initial.sql", sql: "select 1;" }]);

    expect(() =>
      verifyAppliedMigrations(
        manifest,
        [{ version: "0001", checksum: migrationChecksum("changed") }],
        "0001",
      ),
    ).toThrow("Checksum mismatch for migration 0001");
    expect(() =>
      verifyAppliedMigrations(
        manifest,
        [{ version: "0000", checksum: migrationChecksum("unknown") }],
        "0001",
      ),
    ).toThrow("Applied migration 0000 is not present on disk");
  });

  it("allows rollback code to start when the database has newer forward migrations", () => {
    const manifest = createMigrationManifest([{ filename: "0001_initial.sql", sql: "select 1;" }]);

    expect(
      verifyAppliedMigrations(manifest, [
        { version: "0001", checksum: migrationChecksum("select 1;") },
        { version: "0002", checksum: migrationChecksum("newer schema") },
      ], "0001"),
    ).toEqual([]);
  });

  it("rejects a missing compatibility frontier and malformed ledger versions", () => {
    const manifest = createMigrationManifest([
      { filename: "0001_initial.sql", sql: "select 1;" },
      { filename: "0002_next.sql", sql: "select 2;" },
    ]);

    expect(() => verifyAppliedMigrations(manifest, [], "0001")).toThrow(
      "Migration compatibility frontier 0001 does not match latest migration 0002",
    );
    expect(() =>
      verifyAppliedMigrations(
        manifest,
        [{ version: "corrupt", checksum: migrationChecksum("unknown") }],
        "0002",
      ),
    ).toThrow("Applied migration version corrupt is invalid");
  });

  it("rejects known or future applied migrations after a ledger gap", () => {
    const manifest = createMigrationManifest([
      { filename: "0001_initial.sql", sql: "select 1;" },
      { filename: "0002_second.sql", sql: "select 2;" },
      { filename: "0003_third.sql", sql: "select 3;" },
    ]);

    expect(() =>
      verifyAppliedMigrations(
        manifest,
        [
          { version: "0001", checksum: migrationChecksum("select 1;") },
          { version: "0003", checksum: migrationChecksum("select 3;") },
        ],
        "0003",
      ),
    ).toThrow("Applied migration 0003 appears after missing migration 0002");
    expect(() =>
      verifyAppliedMigrations(
        manifest,
        [
          { version: "0001", checksum: migrationChecksum("select 1;") },
          { version: "0004", checksum: migrationChecksum("future") },
        ],
        "0003",
      ),
    ).toThrow("Applied future migration 0004 appears before pending migration 0002");
  });
});
