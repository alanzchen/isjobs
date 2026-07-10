# IS Jobs

Next.js + Postgres replacement for the IS Jobs public database and private job-market tracker.

## Stack

- Next.js App Router
- Postgres
- shadcn-style components on Tailwind CSS and Radix primitives
- Server Components for reads and Server Actions for authenticated mutations

## Setup

```bash
npm install
cp .env.example .env.local
npm run db:migrate
npm run dev
```

Without `DATABASE_URL`, public pages render sample jobs so the redesign can be previewed. Auth, submissions, moderation, and application tracking require Postgres.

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
