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

Seeding is deliberately destructive and is restricted to a loopback Postgres host and a database whose name ends in `_dev` or `_test`. Set a local-only password without committing it, then run:

```bash
ALLOW_DESTRUCTIVE_SEED=ISJOBS_LOCAL_ONLY SEED_PASSWORD='choose-a-local-password' npm run db:seed
```

The seed command never prints the password. Screenshot capture is also restricted to a loopback application URL and requires `BROWSER_EXECUTABLE_PATH`, `SCREENSHOT_MEMBER_EMAIL`, `SCREENSHOT_MODERATOR_EMAIL`, and `SCREENSHOT_PASSWORD` in the environment. Captures are written under ignored `tmp/screenshots` by default.

## Core Routes

- `/jobs` public searchable database
- `/jobs/new` public job submission with optional sign-in recognition
- `/api/jobs` public JSON export
- `/api/jobs.csv` public CSV export
- `/api/health` database readiness check
- `/dashboard` signed-in control panel
- `/dashboard/jobs/new` signed-in submission and private-tracker entry
- `/dashboard/tracker` private tracker
- `/moderation/jobs` moderator queue

## Current Migration Notes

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
