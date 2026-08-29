import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const runIntegration = process.env.RUN_DB_INTEGRATION === "1";
const integrationDescribe = runIntegration ? describe : describe.skip;
const expectedTables = [
  "api_tokens",
  "application_events",
  "applications",
  "audit_log",
  "auth_rate_limits",
  "import_batches",
  "job_edit_history",
  "job_edit_suggestions",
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
  "university_classifications",
  "university_external_identifiers",
  "users",
  "webauthn_challenges",
];

integrationDescribe("database row-level security posture", () => {
  let sql: postgres.Sql;

  beforeAll(() => {
    const databaseUrl = assertDisposableTestDatabase();
    sql = postgres(databaseUrl, { max: 1, prepare: false });
  });

  afterAll(async () => {
    await sql?.end({ timeout: 1 });
  });

  it("enables a permissive-false policy without forcing RLS on every public table", async () => {
    const rows = await sql`
      select
        c.relname,
        c.relrowsecurity,
        c.relforcerowsecurity,
        count(p.oid)::integer as policy_count,
        coalesce(bool_and(
          p.polname = 'deny_data_api_access'
          and p.polpermissive
          and p.polcmd = '*'
          and p.polroles = array[0::oid]
          and pg_get_expr(p.polqual, p.polrelid) = 'false'
          and pg_get_expr(p.polwithcheck, p.polrelid) = 'false'
        ), false) as policy_is_deny_all
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      left join pg_policy p on p.polrelid = c.oid
      where n.nspname = 'public'
        and c.relkind in ('r', 'p')
      group by c.oid, c.relname, c.relrowsecurity, c.relforcerowsecurity
      order by c.relname
    `;

    expect(rows.map((row) => String(row.relname))).toEqual(expectedTables);
    for (const row of rows) {
      expect(row).toMatchObject({
        relrowsecurity: true,
        relforcerowsecurity: false,
        policy_count: 1,
        policy_is_deny_all: true,
      });
    }
  });

  it("removes table and sequence privileges from Supabase Data API roles", async () => {
    const tableGrants = await sql`
      select coalesce(roles.rolname, 'PUBLIC') as rolname, tables.relname
      from pg_class tables
      join pg_namespace n on n.oid = tables.relnamespace
      cross join lateral aclexplode(
        coalesce(tables.relacl, '{}'::aclitem[])
      ) grants
      left join pg_roles roles on roles.oid = grants.grantee
      where n.nspname = 'public'
        and tables.relkind in ('r', 'p')
        and (
          grants.grantee = 0
          or roles.rolname in ('anon', 'authenticated', 'service_role')
        )
    `;
    const sequenceGrants = await sql`
      select coalesce(roles.rolname, 'PUBLIC') as rolname, sequences.relname
      from pg_class sequences
      join pg_namespace n on n.oid = sequences.relnamespace
      cross join lateral aclexplode(
        coalesce(sequences.relacl, '{}'::aclitem[])
      ) grants
      left join pg_roles roles on roles.oid = grants.grantee
      where n.nspname = 'public'
        and sequences.relkind = 'S'
        and (
          grants.grantee = 0
          or roles.rolname in ('anon', 'authenticated', 'service_role')
        )
    `;
    const defaultGrants = await sql`
      select defaults.defaclobjtype, coalesce(roles.rolname, 'PUBLIC') as rolname
      from pg_default_acl defaults
      cross join lateral aclexplode(defaults.defaclacl) grants
      left join pg_roles roles on roles.oid = grants.grantee
      where defaults.defaclnamespace = 'public'::regnamespace
        and defaults.defaclrole = (
          select oid from pg_roles where rolname = current_user
        )
        and defaults.defaclobjtype in ('r', 'S', 'f')
        and (
          grants.grantee = 0
          or roles.rolname in ('anon', 'authenticated', 'service_role')
        )
    `;

    expect(tableGrants).toEqual([]);
    expect(sequenceGrants).toEqual([]);
    expect(defaultGrants).toEqual([]);
  });

  it("keeps the direct owner path usable", async () => {
    for (const table of expectedTables) {
      await sql.unsafe(`select 1 from public.${table} limit 0`);
    }
  });
});

function assertDisposableTestDatabase(): string {
  const rawUrl = process.env.DATABASE_URL;
  if (!rawUrl) {
    throw new Error("DATABASE_URL is required for database integration tests");
  }
  const url = new URL(rawUrl);
  const databaseName = decodeURIComponent(url.pathname.slice(1));
  const loopback = new Set(["127.0.0.1", "::1", "localhost"]);
  if (!loopback.has(url.hostname) || !databaseName.endsWith("_test")) {
    throw new Error("Database integration tests require a loopback database ending in _test");
  }
  return rawUrl;
}
