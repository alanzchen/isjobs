# IS Jobs

IS Jobs is a community-maintained database of academic information systems jobs, with private
season-specific application trackers for job seekers. It is built with the Next.js App Router and
Postgres.

## Features

- Public job search, university profiles, and submissions
- Private application tracking
- Passkey and username/password authentication
- Moderation and administration tools
- Evidence-backed AI job-correction suggestions with human moderator review
- Permission-scoped job editing and unpublishing over REST and MCP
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

The application targets Cloudflare Workers through OpenNext with Supabase Postgres. See
[Cloudflare deployment](docs/cloudflare-deployment.md) for build, cache, Hyperdrive,
authentication, and cutover instructions.

Production requires a Hyperdrive binding or `DATABASE_URL`, an HTTPS `NEXT_PUBLIC_APP_URL`, and the WebAuthn
settings listed in `.env.example`. Keep `WEBAUTHN_RP_ID` stable because existing passkeys are bound
to it.

## Common commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build:worker` | Build Next.js and the OpenNext Cloudflare Worker |
| `npm run preview` | Preview the built Worker locally with Wrangler |
| `npm run deploy` | Deploy the built Worker using the selected Wrangler configuration |
| `npm run check` | Run linting, type checks, tests, the production build, and a high-severity dependency audit |
| `npm run db:migrate` | Apply pending database migrations |
| `npm run db:migrations:check` | Validate the migration manifest without connecting to Postgres |
| `npm run carnegie:prepare -- --workbook PATH --universities PATH` | Review a pinned Carnegie workbook against an exported university list |

## Interfaces

- `/jobs` — public job database
- `/universities` — cross-season university directory and classification profiles
- `/dashboard` — private season trackers and account tools
- `/docs` — user, contributor, moderator, and integration guide
- `/developers` — IS Jobs REST API, MCP, authentication, error, and lifecycle guide
- `/api` — machine-readable API discovery index
- `/api/v1/jobs` — public unauthenticated jobs endpoint
- `/openapi.json` — OpenAPI 3.1 contract
- `/mcp` — authenticated Streamable HTTP MCP endpoint
- `/llms.txt` — agent use cases and machine-interface index
- `/sitemap.xml` — indexable public pages, seasons, and job records

## Authentication

Passkeys are recommended, while username/password sign-in remains available. Account settings let
signed-in users change their password and add, name, or revoke up to 10 passkeys. Credential
changes require fresh verification, preserve at least one sign-in method, and sign out other
browser sessions.

IS Jobs does not collect login email addresses or provide email recovery, so users should keep at
least one working sign-in method connected.

## Job editing and unpublishing access

The REST operations `PATCH /api/v1/jobs/{slug}` and `DELETE /api/v1/jobs/{slug}`, plus the MCP
`update_job` and `unpublish_job` tools, require the `jobs:edit` token scope. Regular users may edit
or unpublish listings they submitted, while global moderators, admins, and season moderators may
also manage listings within their authority. Unpublishing archives the record instead of deleting
it; only accounts with moderator authority can republish an archived listing or move a listing
between seasons. Moving a listing also requires authority for the destination season. Full request
and response details are published through `/docs` and `/openapi.json`.

## Wayback snapshots on job updates

A committed change to a published job, including a moderator-applied correction, can request an
Internet Archive [Save Page Now](https://archivesupport.zendesk.com/hc/en-us/articles/360001513491-Save-Pages-in-the-Wayback-Machine)
capture of the current employer's **Original posting** URL. It never uses the application link,
suggestion evidence, or private tracker data. Unchanged, unpublished, and rejected edits do not
request captures. Job edits do not wait on the archive and still succeed if it is unavailable.

This feature is off unless `WAYBACK_ACCESS_KEY` and `WAYBACK_SECRET_KEY` are present as server-only
secrets and `WAYBACK_ALLOWED_HOSTS` contains the exact, comma-separated hostnames of reviewed public
posting sites. For example, `workwithus.warwick.ac.uk,jobs.ac.uk,academicjobsonline.org,www.higheredjobs.com`
covers the reviewed host entries without enabling unrelated subdomains. Verify the links are public
before allowing a host; avoid private, mixed-access, or redirect-only hosts. The submission strips
tracking parameters and fragments, and skips URLs with credentials, unfamiliar query parameters,
or private-looking addresses. Recognized public posting locators, such as HigherEdJobs' numeric
`JobCode`, are retained. Long, opaque-looking paths are skipped unless individually reviewed
as public employer postings and matched by exact HTTPS origin and detail path. An exception
does not approve its host or bypass query checks. Other long paths on the same host are
still skipped.

This requests a single public page asynchronously, not a site crawl. The Internet Archive may
rate-limit, reuse a capture, or be unable to archive a posting. Requests are best-effort and do not
replace publishing or guarantee a saved snapshot. There is no historical backfill.

## AI job correction suggestions

Agents can request the least-privilege `jobs:suggest` scope to propose corrections without gaining
permission to edit or unpublish a job. Suggestions are private moderation records and do not change
the public listing until an authorized moderator accepts them.

Use either `POST /api/v1/jobs/{slug}/suggestions` or the MCP `suggest_job_edits` tool. A request must
include a strict patch over supported public fields, a plain-text rationale, and one to five HTTP or
HTTPS evidence links:

```json
{
  "changes": {
    "postedOn": "2026-07-15",
    "tenureTrack": "non_tenure_track"
  },
  "rationale": "The employer posting supplies the date and appointment track.",
  "evidence": [
    {
      "url": "https://example.edu/careers/123",
      "title": "Official employer posting"
    }
  ],
  "externalId": "audit-example-123-v1"
}
```

`externalId` is optional but recommended for idempotent retries. Reusing the same ID with the same
complete request returns its existing receipt; reusing it with any different request data is
rejected.

## Contributing

Read [`AGENTS.md`](AGENTS.md) before making changes. It covers repository structure, implementation
conventions, database and authentication safeguards, testing, and the handoff checklist.

Database changes must use a new numbered migration under `src/lib/db/migrations/`;
`src/lib/db/schema.sql` is the immutable baseline.
