# IS Jobs Production Hardening Design

**Date:** 2026-07-10

**Status:** Approved for implementation. This design formalizes the remediation recommendations from the code and UX review; the user approved that direction with “Go fix” and requested publication as a private Git repository.

## Objective

Turn the imported IS Jobs application into a safe, versioned, privately published release candidate without replacing its existing Next.js/Postgres architecture or redesigning its product identity.

The finished project must:

- preserve the current public jobs, season archive, submission, moderation, and private tracker concepts;
- close the identified privacy, authorization, destructive-tooling, dependency, validation, and transaction risks;
- provide recoverable form failures and accessible responsive interaction;
- have a clean Git history without credentials, private screenshots, logs, or local environment files;
- pass lint, TypeScript, unit tests, production build, and dependency audit;
- be published as `alanzchen/isjobs` with private visibility.

## Approaches considered

### A. Launch-blockers only

Patch the public API, job visibility, moderator authorization, seed script, and Next.js version. This is quickest, but leaves broken auth/form failure UX, transaction races, tablet clipping, migration drift, and missing CI in the first published repository.

### B. Coordinated hardening pass — selected

Keep the existing architecture and apply bounded changes across public data contracts, authorization, persistence, auth/forms, responsive accessibility, and release operations. Each behavior change receives a regression test before implementation. This addresses the review as a coherent release-readiness program without a rewrite.

### C. Architectural rewrite

Replace the persistence layer, authentication stack, and component system. This could improve long-term modularity but greatly expands risk and delays publication. It is unnecessary for the current product size.

## Architecture

### Public and private data boundaries

Database records remain internal. Public JSON and CSV endpoints use explicit allowlisted DTOs that exclude submitter, approver, maintainer-user, canonicalization, and moderation fields. Public detail reads require `status = 'published'`; owner and moderator reads use separately named authorized functions.

Sample data is allowed only when `NODE_ENV` is `development` or `test`. A production process without `DATABASE_URL` fails clearly instead of serving synthetic jobs.

### Authorization

Role-based moderators and admins retain global moderation. A season grant authorizes only jobs whose `season_id` matches that grant. Authorization and the state mutation run in one transaction against the target job. Moderation updates require an expected current state and exactly one affected row.

Application records remain owner-scoped. Detail and board status changes use one transition policy, including explicit correction behavior only where the server authorizes it.

### Persistence and migrations

The current schema becomes immutable migration `0001`. Hardening additions use subsequent numbered SQL files. The migration runner creates a ledger, takes a Postgres advisory lock, verifies applied checksums, and runs each pending migration transactionally.

Each logical mutation—job submission, moderation, application creation, and application status change—writes state and audit/event history in one `postgres` transaction. State transitions use `UPDATE ... RETURNING` and expected-state predicates to detect races.

Public job filtering, season selection, and university autocomplete move into bounded SQL queries. Public list functions accept explicit limits; API responses use a conservative maximum. The existing in-memory sample-data path retains equivalent filtering for development and tests.

### Authentication and form state

Shared Zod schemas normalize and bound names/emails, enforce valid email addresses, limit bcrypt passwords to 8–72 UTF-8 bytes, validate UUIDs/dates, and allow only HTTP(S) URLs.

Sign-in uses generic errors, a dummy bcrypt comparison for unknown accounts, and a database-backed fixed-window limiter keyed by normalized account and client address. Sign-up uses the same abuse-control path. Limits fail closed in production and are bypassed only in tests.

Server actions return serializable typed form state for expected validation/authentication errors. Client form components use `useActionState`, preserve safe fields, expose field errors through `aria-invalid` and `aria-describedby`, announce form-level errors, and disable/rename submit buttons while pending. Redirect destinations use a validated same-origin relative `returnTo` value.

### UX and accessibility

Job cards remain the primary list representation below the `xl` breakpoint; wide tables appear only when their columns fit. Filter disclosure uses one button and one controlled region, with a real search label and preserved season context for saved filters.

The mobile navigation and tracker final-status choice use accessible dialog primitives with initial focus, Escape, focus containment/restoration, and scroll locking. Tracker cards use a dedicated drag handle, human-readable labels, live error announcements, per-record optimistic rollback, and an explicit non-drag status action for keyboard users.

Routes receive app-owned loading, error, and not-found states. The root adds a skip link, labelled navigation, route metadata, table header scope, a small privacy/support footer, and pre-hydration theme handling through the existing `next-themes` dependency.

### Operational safety

The seed command refuses non-local hosts and databases not ending in `_dev` or `_test`, requires an exact destructive-confirmation value plus a non-committed seed password, and never prints credentials. Screenshot automation requires a local application URL, environment-provided credentials, and a configurable browser executable; output goes to ignored temporary storage.

Next.js and `eslint-config-next` are aligned on a patched 16.2.x release. The package declares supported Node/npm versions. Security headers disable framework disclosure and add CSP, nosniff, referrer, and permissions policies.

Git ignores screenshots, browser traces, logs, PIDs, coverage, local worktrees, and all local environment files while preserving `.env.example`. CI installs with `npm ci` and runs lint, typecheck, tests, build, and production dependency audit.

## Error handling

- Expected validation, duplicate, auth, and rate-limit failures return stable user-facing messages without database details.
- Unexpected errors are logged server-side with a generated correlation ID; clients receive a generic message containing that ID.
- Concurrent or unauthorized mutations fail without writing audit/event rows.
- Missing production configuration fails startup/readiness rather than silently degrading.
- Client optimistic updates roll back only the affected application.

## Testing strategy

All behavior changes follow red-green-refactor. The test suite adds coverage for:

- public DTO allowlists and published-only detail behavior;
- season-scoped moderator authorization and atomic transition helpers;
- production sample-data rejection;
- URL/email/UUID/date/password validation and return-path validation;
- CSV formula neutralization;
- seed and screenshot safety guards;
- typed auth/job form state and failure rendering;
- tablet card/table breakpoints, filter semantics, dialog focus behavior, drag handles, and live errors;
- security configuration and migration discovery/checksum behavior.

Database semantics receive repository tests around generated SQL and transaction callbacks. If a local PostgreSQL service is available, an integration suite applies migrations to a disposable `_test` database and exercises authorization/concurrency. Its absence must not hide unit, type, lint, build, or security failures.

## Publication

Only reviewed source, configuration, migrations, documentation, and tests are committed. Local audit screenshots and the original credential-bearing scripts never enter history. After the feature branch passes verification and review, it is merged into local `main`; `gh repo create alanzchen/isjobs --private` creates the remote, and only the clean `main` branch is pushed. Remote visibility is verified through the GitHub API before handoff.

## Non-goals

- Replacing Postgres, Next.js, or the current visual system.
- Adding social login, billing, messaging, analytics, or a new admin product.
- Publishing a public repository or deploying the application.
- Claiming full WCAG conformance without assistive-technology testing.
