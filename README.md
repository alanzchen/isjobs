# IS Jobs

Next.js + Postgres replacement for the IS Jobs public database and private job-market tracker.

## Stack

- Next.js App Router
- Postgres
- shadcn-style components on Tailwind CSS and Radix primitives
- Server Components for reads and Server Actions for authenticated mutations

## Setup

Node.js 22 or newer and npm 10 are required.

```bash
npm ci
cp .env.example .env.local
npm run db:migrate
npm run dev
```

During development and tests, public pages can render sample jobs when `DATABASE_URL` is absent. Production requires a reachable Postgres database and fails closed when `DATABASE_URL` is missing. Auth, submissions, moderation, and application tracking always require Postgres.

For Vercel deployments backed by Supabase, set `DATABASE_URL` to the Supabase transaction-pooler
connection string rather than opening direct Postgres sessions from each function instance. The
application pool is capped at five connections per warm instance, disables prepared statements for
transaction-pooler compatibility, and retires idle connections promptly. Size the Supabase pooler
and Vercel concurrency together before increasing that cap.

The application intentionally accesses Postgres only through that server-side connection. Raw
Supabase Data API table access is denied: public REST, MCP, CSV, and page responses are served by
the application so their allowlisted response shapes and authorization checks remain in force.

## Authentication

Passkeys are the recommended account method and always appear first in the sign-up and sign-in
flows. A user can instead start with a display name, username, and password. After signing in, a
user can edit their display name, change their password, and add or revoke named passkeys under
`/dashboard/settings`; every connected method opens the same account and private tracker. Accounts
can connect up to 10 passkeys. Changing a password requires the current password. Adding or
revoking a passkey requires the current password when one is connected, or verification with an
existing passkey otherwise. Adding a username and password to a passkey-only account also requires
verification with an existing passkey. A successful credential change signs out the account's
other browser sessions while preserving the current browser session. The application does not
collect email addresses and cannot recover a locked-out account by email, so users should keep at
least one working sign-in method connected.

Local development defaults to the `localhost` WebAuthn relying party. Production must set
`WEBAUTHN_RP_NAME`, `WEBAUTHN_RP_ID`, and `WEBAUTHN_ORIGIN`; the origin must use HTTPS and match
the relying-party domain. Passkeys remain bound to that relying-party ID, so it must be stable.
`NEXT_PUBLIC_APP_URL` is also the canonical OAuth issuer and API/MCP resource origin. In production
it must be an HTTPS origin with no path, query string, or fragment.
Browser-based OpenAPI/REST/MCP/OAuth clients must also be listed as exact origins in `MCP_ALLOWED_ORIGINS`;
native clients normally omit the `Origin` header.
Authentication rate limits use the `X-Forwarded-For` value that Vercel overwrites before invoking
the application. Revisit the client-address trust rules before adding another proxy or moving the
application to a different platform.

Migration `0004_passkey_only_authentication.sql` intentionally deletes all existing users and
their dependent private account data before removing email/password columns. Public jobs remain,
with deleted user references cleared by their foreign-key rules.
Migration `0008_password_credentials.sql` additively introduces optional username/password
credentials. It does not alter or delete existing passkey users, and an authenticated user can
attach whichever sign-in method is missing from the existing account.
Migration `0018_multiple_passkeys.sql` removes the one-passkey-per-account restriction, adds
user-facing passkey names, stores last-use timestamps, and preserves indexed owner lookups. Account
settings prevent revoking the final passkey unless a password remains connected.

Site roles are `member`, `trusted_submitter`, `moderator`, and `admin`. Global moderators and
admins can correct and transition every public job; season moderator grants provide the same job
management capability only for assigned seasons. Only admins can manage user profiles, roles,
account suspension, sessions, and season grants. Suspension preserves credentials and private data
while revoking active browser, personal-token, and OAuth access.

## Verification

```bash
npm run check
```

The release gate runs ESLint, TypeScript, Vitest, a production build, and a production dependency audit. The same gate runs in GitHub Actions.

When a disposable loopback Postgres database whose name ends in `_test` is available, run the real authorization and transaction suite with:

```bash
DATABASE_URL='postgres://user:password@127.0.0.1:5432/isjobs_test' npm run test:integration:db
```

The integration suite does not create or migrate the database; point it only at a disposable schema that has already run `npm run db:migrate`.

Local logs, screenshots, browser traces, environment files, and database files are intentionally excluded from Git.

## Database migrations

`src/lib/db/schema.sql` is the immutable `0001` baseline. Later migrations live under `src/lib/db/migrations/` with filenames such as `0002_production_hardening.sql`. The migration runner records SHA-256 checksums, takes an advisory lock, and refuses changed or missing applied migrations.

Inspect the migration manifest without connecting to Postgres:

```bash
npm run db:migrations:check
```

## Local fixture data

Seeding is deliberately destructive and is restricted to a loopback Postgres host and a database whose name ends in `_dev` or `_test`. It creates public fixtures only; accounts are created through the application.

```bash
ALLOW_DESTRUCTIVE_SEED=ISJOBS_LOCAL_ONLY npm run db:seed
```

Screenshot capture is restricted to a loopback application URL and a loopback `_dev` or `_test`
database. It requires `BROWSER_EXECUTABLE_PATH`, creates temporary member and moderator passkey
accounts with Chromium virtual authenticators, and writes captures under ignored
`tmp/screenshots` by default.

With a migrated disposable database and local server running, exercise passkey registration and
identifier-free sign-in through a Chromium virtual authenticator, followed by real username/password
registration, sign-out, mixed-case username sign-in, session issuance, and safe return paths:

```bash
DATABASE_URL='postgres://user:password@127.0.0.1:5432/isjobs_test' \
NEXT_PUBLIC_APP_URL='http://localhost:3000' \
BROWSER_EXECUTABLE_PATH='/path/to/chromium' \
npm run test:passkey:browser
```

## Core Routes

- `/jobs` public searchable database
- `/jobs/new` public job submission with optional sign-in recognition
- `/api/jobs` public JSON export
- `/api/jobs.csv` public CSV export
- `/api/health` database readiness check
- `/api/v1/jobs` OpenAPI job search and authenticated submission
- `/api/v1/jobs/{slug}` public read access for one published database record
- `/api/v1/tracker/applications` private tracker CRUD and event management
- `/openapi.json` OpenAPI 3.1 contract
- `/mcp` authenticated stateless Streamable HTTP MCP server
- `/.well-known/oauth-authorization-server` OAuth authorization-server discovery
- `/.well-known/oauth-protected-resource/mcp` MCP protected-resource discovery
- `/dashboard` signed-in control panel
- `/dashboard/settings` display name, sign-in method, API-token, and OAuth-connection management
- `/dashboard/jobs/new` signed-in submission and private-tracker entry
- `/dashboard/tracker` private tracker
- `/moderation/jobs` searchable moderator queue with job editing and status recovery
- `/admin/users` admin-only account, access, role, and season-grant management

## API, MCP, and OAuth

Personal API tokens are created after sign-in at `/dashboard/settings#api-access`. Token secrets
are returned once, stored only as SHA-256 hashes, limited to selected scopes, and expire after at
most one year. The same page lists OAuth grant families so a user can revoke a whole connection,
including its access and refresh tokens. Send a token as `Authorization: Bearer <token>`. Available
scopes are:

- `jobs:read` — search and read published jobs without job-submission or private-tracker access
- `jobs:write` — submit jobs for immediate public publication
- `tracker:read` — list applications and timeline events owned by the account
- `tracker:write` — create, update, delete, and append events to owned tracker applications

Remote MCP clients connect to `/mcp`. IS Jobs implements dynamic client registration,
authorization-code flow with mandatory S256 PKCE, audience-bound one-hour access tokens, rotating
30-day refresh tokens, token revocation, authorization-server metadata, and RFC 9728 protected
resource metadata. The human approval step uses the existing browser session; OAuth clients never
receive browser credentials.

The read-only `search_jobs` and `get_job` MCP tools require only `jobs:read` and search or read
published database records.
`search_jobs` returns 500 records by default, accepts at most 1,000 per call, and supports `offset`
pagination; the REST collection also supports `limit` and `offset`. Private tracker application and
event collections preserve their complete, unpaginated response when `limit` and `offset` are both
omitted. Supplying either parameter opts into bounded pagination: REST pages default to 100 records
and MCP pages default to 50 records, with a maximum of 200 and an `offset` default of zero.
Job results keep the original employer posting in `url` and return a separate canonical
`permalink`; tracker applications and events likewise return authenticated dashboard permalinks.
MCP clients using protocol version 2025-06-18 or newer also receive these HTTPS URLs as clickable
`resource_link` content blocks; older clients retain the same URLs in structured JSON.

The REST and MCP surfaces call the same service layer, so validation, duplicate-job checks, user
ownership, and audit behavior are consistent. Run migrations before enabling either surface:

```bash
npm run db:migrate
```

## Current Migration Notes

Migration `0009_query_performance.sql` enables `pg_trgm` and adds the indexes used by public search,
moderation, tracker pagination, expiry maintenance, and foreign-key operations. The existing runner
applies migrations transactionally, so schedule this migration during a maintenance window when
upgrading a database with a large `jobs`, `applications`, or `universities` table.

The old site exposed Airtable configuration on the public page. Rotate any Airtable token used by the previous setup before launch. The intended migration path is a one-time CSV import from Airtable into Postgres, then Postgres becomes canonical.

## Historical Airtable snapshot

Acquire the public historical Airtable views into a private local archive before importing them:

```bash
npm run history:snapshot -- --output /home/ubuntu/sys_admin/archive/isjobs-airtable-import/2026-07-10
```

Import only a verified archive. The default command is an offline dry-run: it verifies the canonical manifest hash, all four expected snapshot files, source metadata, row counts, and reviewed overrides without opening a database connection.

```bash
npm run history:import -- --snapshot-dir /home/ubuntu/sys_admin/archive/isjobs-airtable-import/2026-07-10
```

Use `--inspect` to compare the verified plan with a database before applying it. This requires `DATABASE_URL`, but makes no import writes.

```bash
DATABASE_URL='postgres://user:password@host:5432/isjobs' \
  npm run history:import -- --snapshot-dir /home/ubuntu/sys_admin/archive/isjobs-airtable-import/2026-07-10 --inspect
```

Apply is intentionally guarded. It requires `DATABASE_URL`, `ALLOW_ISJOBS_HISTORY_IMPORT=IMPORT_VERIFIED_AIRTABLE_HISTORY`, and a lowercase 64-character SHA-256 value that exactly equals the verified archive manifest's `manifestSha256`. The CLI validates every filesystem and confirmation gate before opening the database client.

```bash
DATABASE_URL='postgres://user:password@host:5432/isjobs' \
ALLOW_ISJOBS_HISTORY_IMPORT=IMPORT_VERIFIED_AIRTABLE_HISTORY \
  npm run history:import -- --snapshot-dir /home/ubuntu/sys_admin/archive/isjobs-airtable-import/2026-07-10 \
  --apply --manifest-sha256 '<manifestSha256-from-verified-manifest.json>'
```
