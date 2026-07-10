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
npm install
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

Local logs, screenshots, browser traces, environment files, and database files are intentionally excluded from Git.

## Core Routes

- `/jobs` public searchable database
- `/api/jobs` public JSON export
- `/api/jobs.csv` public CSV export
- `/dashboard` signed-in control panel
- `/dashboard/jobs/new` job submission
- `/dashboard/applications` private tracker
- `/moderation/jobs` moderator queue

## Current Migration Notes

The old site exposed Airtable configuration on the public page. Rotate any Airtable token used by the previous setup before launch. The intended migration path is a one-time CSV import from Airtable into Postgres, then Postgres becomes canonical.
