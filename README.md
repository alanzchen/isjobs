# IS Jobs

IS Jobs is a community-maintained database of academic information systems jobs, with a private
application tracker for job seekers. It is built with the Next.js App Router and Postgres.

## Features

- Public job search and submissions
- Private application tracking
- Passkey and username/password authentication
- Moderation and administration tools
- Permission-scoped job editing over REST and MCP
- REST, OpenAPI, MCP, and OAuth integrations

## Quick start

Requires Node.js 22 or newer, npm 10, and a disposable Postgres database for the complete
application.

```bash
npm ci
cp .env.example .env.local
npm run db:migrate
npm run dev
```

The available settings are documented in [`.env.example`](.env.example); set local values in
`.env.local`. Public job pages can use bundled sample data when `DATABASE_URL` is absent;
authentication, submissions, moderation, and application tracking require a migrated Postgres
database.

Production requires a reachable `DATABASE_URL`, an HTTPS `NEXT_PUBLIC_APP_URL`, and the WebAuthn
settings listed in `.env.example`. Keep `WEBAUTHN_RP_ID` stable because existing passkeys are bound
to it.

## Common commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run check` | Run linting, type checks, tests, the production build, and a high-severity dependency audit |
| `npm run db:migrate` | Apply pending database migrations |
| `npm run db:migrations:check` | Validate the migration manifest without connecting to Postgres |

## Interfaces

- `/jobs` — public job database
- `/dashboard` — private tracker and account tools
- `/docs` — API and integration documentation
- `/openapi.json` — OpenAPI 3.1 contract
- `/mcp` — authenticated Streamable HTTP MCP endpoint

## Job editing access

The REST `PATCH /api/v1/jobs/{slug}` operation and MCP `update_job` tool both require the
`jobs:edit` token scope and moderator authority for the job's current season. Moving a job also
requires authority for the destination season. Submitting or owning a listing does not grant edit
access; full request and response details are published through `/docs` and `/openapi.json`.

## Contributing

Read [`AGENTS.md`](AGENTS.md) before making changes. It covers repository structure, implementation
conventions, database and authentication safeguards, testing, and the handoff checklist.

Database changes must use a new numbered migration under `src/lib/db/migrations/`;
`src/lib/db/schema.sql` is the immutable baseline.
