# IS Jobs Contributor Guide

This file applies to the entire repository. It is intentionally safe to publish.
If a more specific `AGENTS.md` is added in a subdirectory, follow both files,
with the more specific instructions taking precedence for that subtree.

## Project Overview

IS Jobs is a Next.js App Router application backed by Postgres. It provides a
public academic jobs database, private application tracking, moderation,
passkey and password authentication, REST/OpenAPI endpoints, OAuth, and an MCP
server.

The application targets Cloudflare Workers through OpenNext and uses Supabase
Postgres. See `docs/cloudflare-deployment.md`; keep deployment IDs and credentials
in ignored local configuration. The previous Vercel host remains the rollback
destination until cutover is verified. Coolify is
retired from this project: do not add Coolify configuration, Traefik-specific
assumptions, or Coolify deployment instructions. Infrastructure changes are
maintainer-managed unless a task explicitly includes them.

## Public Repository Safety

Treat every committed file, diff, test fixture, screenshot, and log excerpt as
public information.

- Never commit credentials, passwords, tokens, cookies, private keys, complete
  connection strings, WebAuthn credential material, OAuth secrets, or session
  data.
- Never commit production database contents, private user/application data,
  database dumps, unredacted production logs, or dashboard screenshots.
- Do not publish hosting account IDs, database project IDs, private hostnames,
  internal IP addresses, operator filesystem paths, or private runbooks.
- Keep real configuration in ignored `.env.local` files. Update
  `.env.example` with names and non-sensitive placeholders only.
- Remember that every `NEXT_PUBLIC_*` variable is exposed to browsers and must
  never contain a secret.
- Use clearly synthetic people, institutions, jobs, tokens, and URLs in tests
  and documentation.
- Before handing off a change, inspect the diff specifically for secrets and
  identifying data. If sensitive material entered Git history, stop and alert
  a maintainer; deleting it in a later commit is not sufficient.

## Toolchain And Local Setup

- Node.js 22 or newer
- npm 10, using the committed `package-lock.json`
- A disposable local Postgres database for database-backed flows

```bash
npm ci
cp .env.example .env.local
npm run db:migrate
npm run dev
```

Use npm rather than adding a second package manager or lockfile. Public pages
may use sample data during development when `DATABASE_URL` is absent, but
authentication, submissions, moderation, tracking, and other mutations require
Postgres.

## Repository Map

- `src/app/`: pages, layouts, route handlers, and Server Actions
- `src/components/`: reusable UI and feature components
- `src/lib/services/`: business rules shared by REST and MCP surfaces
- `src/lib/db/`: database client, queries, types, schema, and migrations
- `src/lib/mcp/`: MCP server implementation
- `scripts/`: guarded migration, seed, import, browser, and verification tools
- `docs/superpowers/`: design records and historical implementation plans

Tests are normally colocated with the module they exercise and use
`*.test.ts`, `*.test.tsx`, or `*.test.mjs` names.

## Branches And Worktrees

- For any task that modifies repository files, create or switch to a dedicated
  branch before editing. Agent-created branches should use the `codex/<topic>`
  prefix unless the task specifies another name. Branch creation is the default
  implementation step and does not require a separate request.
- Do not implement changes directly on `main`. Read-only inspection and
  explanation-only tasks do not require a branch.
- If the current checkout contains unrelated edits, or switching branches would
  mix separate scopes, use an isolated Git worktree from the intended base
  branch. Never reset, overwrite, or carry unrelated work into the task branch.
- Keep each branch focused. Stage and commit only files that belong to its task;
  never stage unrelated user changes.
- After the relevant checks pass and the task changes are committed, push the
  task branch to `origin` with upstream tracking by default. A normal branch
  push does not require a separate request. Never force-push, open a pull
  request, deploy to production, or promote a preview without explicit
  authorization.

## Implementation Conventions

- Keep TypeScript strict. Prefer small, typed functions and explicit boundary
  validation over implicit coercion.
- Use Server Components for reads and Server Actions or route handlers for
  mutations. Add `"use client"` only where browser state or APIs require it.
- Put reusable business rules in `src/lib/services/`; REST, MCP, and UI entry
  points should not develop conflicting authorization or validation behavior.
- Validate external input at the boundary. Enforce authentication, ownership,
  scopes, and moderator checks on the server, never only in the UI.
- Return only deliberate public-record shapes from public endpoints. Do not
  leak internal IDs or private account/tracker fields through convenient object
  spreading.
- Preserve the public API contract. When behavior or schemas change, update the
  REST handler, OpenAPI document, MCP tool behavior, and their tests together.
- Preserve accessibility and responsive behavior. Use existing UI primitives
  and semantic HTML before adding new abstractions.
- Match the existing formatting and naming style. Avoid unrelated cleanup in a
  focused change.

## Authentication And Security

Authentication and authorization changes are high risk.

- Do not weaken WebAuthn relying-party, origin, challenge, or user-verification
  checks to make a test or deployment pass.
- A production WebAuthn relying-party ID must remain stable; passkeys are bound
  to it.
- Store passwords only through the existing password hashing helpers. Never log
  passwords or accept plaintext storage.
- Preserve API-token hashing, expiration, scope checks, OAuth PKCE, redirect URI
  validation, token rotation/revocation, and resource/audience binding.
- Keep rate-limit and client-address decisions server-side and covered by tests.
- Add regression tests for authorization failures as well as successful paths.

## Database Rules

Database safety takes priority over convenience.

- Never run destructive, seed, import, or experimental commands against shared
  or production databases.
- `npm run db:seed`, screenshot capture, and the passkey browser smoke test are
  restricted to loopback databases whose names end in `_dev` or `_test`. Do not
  bypass those guards.
- `src/lib/db/schema.sql` is the immutable `0001` baseline. Add a new numbered
  file under `src/lib/db/migrations/` for every later schema change.
- Never edit, rename, reorder, or remove a migration that may have been applied.
  The runner records checksums and rejects migration-history drift.
- Make migrations safe for the data already present. Treat destructive or
  irreversible operations as requiring explicit maintainer review and a tested
  recovery plan.
- Use parameterized database queries and the existing query layer. Keep
  transactions and authorization checks together where partial completion
  would be unsafe.
- Run `npm run db:migrations:check` after migration changes. Run database
  integration tests only against a migrated disposable database.

### Applying Production Migrations

Production migration is a separate, explicitly authorized operation. Merging a
pull request or completing a Vercel deployment does not by itself authorize a
database mutation.

- Prefer the repository runner, `node scripts/migrate.mjs`, when an authorized
  production `DATABASE_URL` is already available without exposing or copying
  it. The runner verifies checksums, takes the
  `isjobs_schema_migrations` advisory lock, and updates
  `public.schema_migrations` transactionally.
- Do not use `vercel env pull` or `vercel env run` as a way to recover the
  production database credential. Vercel production values may be encrypted or
  sensitive and therefore unavailable to the CLI. Never weaken, replace, or
  print a secret to make it downloadable.
- When the credential is not available but the authenticated Supabase
  integration is, use its migration operation against the unambiguously
  selected `isjobs` project. Use raw SQL execution only for read-only preflight
  and verification queries, not for production DDL.
- Before applying anything, run `npm run db:migrations:check`, read
  `public.schema_migrations`, verify every applied version and checksum against
  the repository manifest, and identify the contiguous pending migrations.
  Stop on drift, gaps, an unexpected project, or an already-present schema
  change without its matching ledger entry.
- A Supabase-applied migration must execute the exact committed migration SQL in
  version order and keep this repository's separate ledger consistent in the
  same transaction: acquire
  `pg_advisory_xact_lock(hashtext('isjobs_schema_migrations')::bigint)`, execute
  each pending file, and insert its exact `(version, name, checksum)` into
  `public.schema_migrations`. Supabase records its own migration history; do not
  substitute that for the repository ledger.
- Afterward, verify the ledger checksums and affected catalog objects with
  read-only queries, run Supabase security and performance advisors, confirm
  `/api/health`, and smoke-test the changed production behavior. Do not expose
  project IDs, connection details, environment values, or production rows in
  commands, logs, or handoff notes.

## Verification

Start with the smallest relevant test while iterating, for example:

```bash
npx vitest run src/lib/example.test.ts
```

Before handoff, run the checks proportional to the change. The complete release
gate is:

```bash
npm run check
```

That command runs ESLint, TypeScript, Vitest, a production Next.js build, and a
high-severity dependency audit. For documentation-only changes, at minimum
review the rendered Markdown and run `git diff --check`.

Database integration tests are opt-in and require a disposable, already
migrated database:

```bash
DATABASE_URL='postgres://user:password@127.0.0.1:5432/isjobs_test' \
  npm run test:integration:db
```

Do not use a real credential in a committed command, fixture, or test output.

## Change And Handoff Checklist

1. Read the affected implementation and its tests before editing.
2. Preserve unrelated work in the checkout; do not reset or overwrite changes
   you did not create.
3. Add or update tests for observable behavior and security boundaries.
4. Update `.env.example`, `README.md`, OpenAPI, or design documentation when
   their public contract changes.
5. Run targeted checks, then the appropriate full verification gate.
6. Review `git diff` for accidental secrets, private data, generated artifacts,
   and unrelated edits.
7. Summarize behavior changes, migrations, verification performed, and any
   remaining risk in the pull request or handoff.

Do not commit `.env.local`, build output, coverage, browser traces, screenshots,
database files, dumps, or temporary artifacts. Do not deploy, mutate production
data, rotate secrets, or change external infrastructure unless the task
explicitly authorizes that action.
