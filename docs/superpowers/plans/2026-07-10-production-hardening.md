# IS Jobs Production Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Produce a secure, accessible, operationally safe IS Jobs release candidate and publish it as the private repository `alanzchen/isjobs`.

**Architecture:** Preserve the Next.js App Router and Postgres design while introducing explicit public DTOs, target-scoped authorization, transactional repositories, typed action state, accessible interaction primitives, and versioned migrations. Public/sample behavior remains easy to preview in development but fails closed in production.

**Tech Stack:** Next.js 16.2.x, React 19, TypeScript 5.9, Postgres.js, Zod 4, Vitest/Testing Library, Tailwind CSS, Radix primitives, GitHub Actions.

## Global Constraints

- Never commit `.env*` files other than `.env.example`, screenshots, browser traces, logs, PIDs, database files, or fixed credentials.
- `alanzchen/isjobs` must be created with `PRIVATE` visibility only after the final branch passes verification and review.
- Public job payloads must never include `submittedBy`, `approvedBy`, maintainer `userId`, password/session data, or moderation-only fields.
- Public job detail must return only `published` jobs.
- A season grant must authorize only jobs in that exact season; role `moderator` and `admin` remain global.
- Business state and matching audit/event rows must commit or roll back together.
- Production must require `DATABASE_URL`; sample data is development/test only.
- Expected form failures must render inline without leaking database errors or discarding safe fields.
- Job cards remain active below `1280px`; the wide table starts at `1280px`.
- Every behavior change follows red-green-refactor; configuration-only changes receive an executable verification command.
- Node support is `>=22.0.0`; npm is pinned through the `packageManager` field.

---

### Task 1: Repository, dependencies, and production configuration

**Files:**
- Modify: `.gitignore`
- Modify: `package.json`
- Modify: `package-lock.json`
- Create: `next.config.ts`
- Create: `.github/workflows/ci.yml`
- Modify: `README.md`

**Interfaces:**
- Produces: patched dependency tree; ignored local output; security headers; CI quality gate.

- [ ] **Step 1: Record the failing dependency and hygiene checks**

Run:

```bash
npm audit --omit=dev
git check-ignore artifacts .next-dev.log .playwright-cli .worktrees
```

Expected: audit reports vulnerable Next.js 16.2.4 and at least one ignore check fails.

- [ ] **Step 2: Harden ignored output and package metadata**

Add these exact ignore families while retaining `.env.example`:

```gitignore
.env*
!.env.example
artifacts/
.playwright-cli/
.next-dev.*
.npm-test.*
*.log
*.pid
.worktrees/
tmp/
```

Set `engines.node` to `>=22.0.0`, set `packageManager` to the installed npm 10 version, remove unused dependencies/typings, add `@radix-ui/react-dialog`, and align `next` plus `eslint-config-next` to patched 16.2.10.

- [ ] **Step 3: Add production response configuration**

Create `next.config.ts` exporting a `NextConfig` with `poweredByHeader: false` and headers for CSP, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and a restrictive `Permissions-Policy`. CSP must permit only the scripts/styles/images/connect targets the current application requires.

- [ ] **Step 4: Add CI and document the release gate**

Create a workflow triggered by pushes and pull requests that uses Node 22, `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `npm audit --omit=dev --audit-level=high`. Update README setup and production environment requirements.

- [ ] **Step 5: Verify and commit**

Run:

```bash
npm install
npm audit --omit=dev --audit-level=high
git check-ignore artifacts .next-dev.log .playwright-cli .worktrees
npm run lint
npm run typecheck
```

Expected: every command exits 0. Commit as `chore: harden release configuration`.

---

### Task 2: Validation, public contracts, and export safety

**Files:**
- Create: `src/lib/public-records.ts`
- Create: `src/lib/public-records.test.ts`
- Modify: `src/lib/db/types.ts`
- Modify: `src/lib/domain.ts`
- Modify: `src/lib/domain.test.ts`
- Modify: `src/lib/job-records.ts`
- Modify: `src/lib/job-records.test.ts`
- Modify: public API routes under `src/app/api/`

**Interfaces:**
- Produces: `PublicJobRecord`, `PublicSeasonRecord`, `toPublicJobRecord`, `toPublicSeasonRecord`, `safeReturnTo`, HTTP(S)-only schemas, formula-safe CSV.

- [ ] **Step 1: Write failing public-contract tests**

Tests must construct records containing actor IDs and assert:

```ts
expect(toPublicJobRecord(job)).not.toHaveProperty("submittedBy");
expect(toPublicJobRecord(job)).not.toHaveProperty("approvedBy");
expect(toPublicSeasonRecord(season).maintainers[0]).not.toHaveProperty("userId");
```

Run `npm test -- src/lib/public-records.test.ts` and verify failure because the module does not exist.

- [ ] **Step 2: Implement allowlisted public DTOs**

Define DTOs by explicitly listing display fields rather than using `Omit`. `toPublicJobRecord` must return only job identity/display/season/freshness fields. `toPublicSeasonRecord` must return only season display fields and public maintainer display fields.

- [ ] **Step 3: Write failing validation tests**

Add tests proving that `javascript:`, `data:`, `ftp:`, invalid UUIDs, impossible dates, malformed email addresses, passwords below 8 bytes, and passwords above 72 UTF-8 bytes are rejected; `https:` and `http:` pass; `safeReturnTo` accepts `/jobs/x` but rejects `//evil.example`, `https://evil.example`, and backslash forms.

- [ ] **Step 4: Implement bounded shared schemas**

Add reusable `httpUrlSchema`, `optionalHttpUrlSchema`, `isoDateSchema`, `uuidSchema`, `emailSchema`, `passwordSchema`, and `safeReturnTo`. Preserve URL ports in `canonicalizeUrl`. Apply explicit maximum lengths to public text.

- [ ] **Step 5: Write the failing CSV injection tests**

Cover values beginning with `=`, `+`, `-`, `@`, tab, carriage return, newline, and leading spaces before those characters. Verify the current CSV output leaves them executable.

- [ ] **Step 6: Neutralize formulas and route every public API through DTOs**

Prefix dangerous spreadsheet cells with a single quote before quote escaping. Map every JSON/CSV response through the public DTO boundary.

- [ ] **Step 7: Verify and commit**

Run `npm test -- src/lib/public-records.test.ts src/lib/domain.test.ts src/lib/job-records.test.ts` and `npm run typecheck`. Commit as `fix: enforce safe public data contracts`.

---

### Task 3: Database configuration, authorization, queries, and atomic writes

**Files:**
- Modify: `src/lib/db/client.ts`
- Modify: `src/lib/db/queries.ts`
- Modify: `src/lib/db/queries.test.ts`
- Modify: `src/lib/auth.ts`
- Modify: `src/app/actions/jobs.ts`
- Modify: `src/app/actions/applications.ts`
- Modify: public and moderation pages consuming query results

**Interfaces:**
- Produces: `requireDatabaseInProduction`, `getPublishedJobBySlug`, user-scoped `listModerationJobs`, transactional `moderateJob`, atomic application mutation functions, bounded public search.

- [ ] **Step 1: Write failing production and visibility tests**

Test that production without `DATABASE_URL` throws a stable configuration error, development/test may use samples, public slug SQL includes `status = 'published'`, and public list SQL includes requested season/type/region/search predicates plus a maximum limit.

- [ ] **Step 2: Implement fail-closed configuration and bounded SQL reads**

Move filters into parameterized SQL, limit public list results, query university autocomplete with case-insensitive bounded matching, and keep equivalent sample filtering only in development/test. Rename the public detail function to `getPublishedJobBySlug`.

- [ ] **Step 3: Write failing season-authorization tests**

Cover global admin/moderator, matching season grant, nonmatching grant, missing job, and invalid current state. The nonmatching grant must produce no update and no audit entry.

- [ ] **Step 4: Implement target-scoped moderation in one transaction**

Use `sql.begin` to select/authorize the target, update with an expected status predicate and `returning`, and write the audit row through the transaction client. `listModerationJobs` must scope rows to the user's role/grants.

- [ ] **Step 5: Write failing atomicity and race tests for application mutations**

Assert state, event, and audit writes receive the same transaction client; assert stale expected status returns a stable conflict result and writes no history.

- [ ] **Step 6: Make job and application mutations atomic**

Thread a transaction executor through audit helpers. Use expected-state updates and one shared transition policy for detail and board paths. Return stable public errors; log unexpected details server-side with a correlation ID.

- [ ] **Step 7: Verify and commit**

Run `npm test -- src/lib/db/queries.test.ts src/app/actions/applications.test.ts src/lib/workflows.test.ts` plus typecheck. Commit as `fix: scope and atomize database mutations`.

---

### Task 4: Versioned migrations and safe operational scripts

**Files:**
- Modify: `scripts/migrate.mjs`
- Create: `scripts/lib/migrations.mjs`
- Create: `scripts/lib/migrations.test.mjs`
- Create: `src/lib/db/migrations/0002-production-hardening.sql`
- Create: `scripts/lib/database-safety.mjs`
- Create: `scripts/lib/database-safety.test.mjs`
- Create: `scripts/seed.mjs`
- Create: `scripts/capture-screenshots.mjs`
- Modify: `package.json`

**Interfaces:**
- Produces: immutable migration discovery/checksum ledger, guarded local seed, guarded configurable screenshot capture.

- [ ] **Step 1: Write failing migration-discovery tests**

Test deterministic ordering, duplicate version rejection, SHA-256 checksums, and checksum mismatch detection for applied migrations.

- [ ] **Step 2: Implement the migration ledger and lock**

Treat `src/lib/db/schema.sql` as `0001_initial`; discover later files from `src/lib/db/migrations`. `migrate.mjs` must create `schema_migrations`, acquire a namespaced advisory lock, verify checksums, and apply pending migrations in transactions.

- [ ] **Step 3: Write failing destructive-tool guards**

Test that only localhost/127.0.0.1/`::1` and database names ending `_dev` or `_test` pass; require `ALLOW_DESTRUCTIVE_SEED=ISJOBS_LOCAL_ONLY`; require a nonempty `SEED_PASSWORD`; reject non-local screenshot URLs and missing credentials/browser configuration.

- [ ] **Step 4: Implement safe seed and screenshot scripts**

The seed script may use deterministic fixture identities but obtains the password only from `SEED_PASSWORD`, never logs it, and calls the guard before connecting or truncating. Screenshot automation obtains credentials and browser path from environment, requires a loopback application URL, and writes under ignored `tmp/screenshots`.

- [ ] **Step 5: Add the hardening migration**

Create tables/indexes for auth rate limits and audit/event access paths. Include constraints required by the validated field lengths and allowed URL/data forms where practical.

- [ ] **Step 6: Verify and commit**

Add `db:migrations:check` as `node scripts/migrate.mjs --check`, then run `npm test -- scripts/lib/migrations.test.mjs scripts/lib/database-safety.test.mjs`, `npm run db:migrations:check`, and typecheck. The check command must discover and checksum migrations without opening a database connection. Commit as `feat: add safe versioned database tooling`.

---

### Task 5: Authentication, rate limiting, and recoverable form actions

**Files:**
- Create: `src/lib/auth-validation.ts`
- Create: `src/lib/auth-validation.test.ts`
- Modify: `src/lib/auth.ts`
- Modify: `src/app/actions/auth.ts`
- Create: `src/components/auth-form.tsx`
- Create: `src/components/auth-form.test.tsx`
- Modify: `src/app/sign-in/page.tsx`
- Modify: `src/app/sign-up/page.tsx`
- Modify: `src/components/job-submission-form.tsx`
- Create or modify: related form/action tests

**Interfaces:**
- Produces: `AuthActionState`, `JobSubmissionActionState`, `consumeAuthRateLimit`, accessible pending/error form components.

- [ ] **Step 1: Write failing auth validation and timing tests**

Test normalized email, byte-bounded password, generic invalid-credential result, dummy bcrypt comparison for unknown accounts, same-origin `returnTo`, and limiter outcomes for account/address keys.

- [ ] **Step 2: Implement auth validation and database-backed rate limiting**

Use the migration's fixed-window table with atomic upsert/increment. Return generic errors for unknown user and incorrect password. Never return raw database messages.

- [ ] **Step 3: Write failing action-state tests**

Test field errors, preserved name/email, generic duplicate account response, pending-safe serializable state, and validated redirect destinations. Test job submission with zero types and short fields returns inline state rather than throwing.

- [ ] **Step 4: Implement typed server action state**

Use `(previousState, formData)` signatures for expected failures. Redirect only after success. Unexpected failures receive a correlation ID in server logs and a generic client message.

- [ ] **Step 5: Write failing form rendering tests**

Assert accessible error summary/live region, `aria-invalid`, described field messages, password guidance, preserved safe inputs, and pending button copy.

- [ ] **Step 6: Implement client forms with `useActionState` and `useFormStatus`**

Keep pages server-rendered for metadata and pass `returnTo` into the client form. Align HTML constraints with Zod and require at least one job type in UI state before submit.

- [ ] **Step 7: Verify and commit**

Run focused auth/form tests, then all tests and typecheck. Commit as `fix: make authentication and submissions recoverable`.

---

### Task 6: Responsive, filter, dialog, and tracker accessibility

**Files:**
- Modify: `src/components/job-table.tsx`
- Modify: `src/components/job-table.test.tsx`
- Modify: `src/components/job-filters.tsx`
- Create or modify: filter tests
- Modify: `src/app/actions/job-filters.ts`
- Modify: `src/components/mobile-site-menu.tsx`
- Modify: `src/components/site-header.test.tsx`
- Modify: `src/components/tracker-board.tsx`
- Modify: `src/components/tracker-card.tsx`
- Modify: `src/components/tracker-view.tsx`
- Modify: tracker tests

**Interfaces:**
- Produces: `xl` responsive list boundary, one filter disclosure control, preserved filter base path, accessible modal behavior, dedicated drag handle and keyboard status control, per-record rollback.

- [ ] **Step 1: Write failing responsive/filter tests**

Assert cards use `xl:hidden`, table uses `hidden xl:block`, search has an accessible label, only one disclosure trigger exists, and saved-filter forms preserve a validated season base path.

- [ ] **Step 2: Implement responsive and filter fixes**

Keep cards through 1279px, use one button-controlled filter region, and bind save/delete actions to an allowlisted `/jobs` or `/seasons/<year>` path.

- [ ] **Step 3: Write failing menu/dialog tests**

Assert opening focuses the close/title control, Tab remains inside, Escape closes, body scroll is locked, and focus returns to the trigger. Cover tracker final-status choice with the same focus behavior.

- [ ] **Step 4: Implement accessible dialogs**

Use `@radix-ui/react-dialog` for both surfaces. The backdrop itself must not be in tab order.

- [ ] **Step 5: Write failing tracker interaction tests**

Assert the draggable root is not a nested interactive element, a dedicated labelled handle exists, a keyboard status menu/action exists, errors use a live region, concurrent failures roll back only the affected record, and `TrackerView` requires a mutation callback.

- [ ] **Step 6: Implement tracker fixes and remove dead UI**

Track pending state by application ID, update/rollback one record, customize human-readable drag labels, expose a non-drag status path, and remove the unused public tracker form.

- [ ] **Step 7: Verify and commit**

Run focused component tests, all tests, lint, and typecheck. Commit as `fix: improve responsive and keyboard workflows`.

---

### Task 7: Route feedback, semantics, metadata, theme, and trust content

**Files:**
- Modify: `src/app/layout.tsx`
- Modify: `src/app/globals.css`
- Modify: `src/components/theme-provider.tsx`
- Modify: `src/components/theme-toggle.tsx`
- Modify: `src/components/dashboard-shell.tsx`
- Modify: `src/components/ui/table.tsx`
- Create: `src/app/loading.tsx`
- Create: `src/app/error.tsx`
- Create: `src/app/not-found.tsx`
- Add metadata to fixed/dynamic route pages
- Modify: `src/app/jobs/[slug]/page.tsx`

**Interfaces:**
- Produces: app-owned route feedback, skip target, labelled landmarks/tables, stable theme hydration, route-specific titles, source/freshness/report context and footer.

- [ ] **Step 1: Write failing semantic tests**

Test skip-link/`main` target, labelled dashboard navigation, `scope="col"`, specific route titles, descriptive theme-toggle state, and job freshness/report content.

- [ ] **Step 2: Implement semantics and route feedback**

Add the skip link, IDs/labels/scopes, lightweight loading/error/not-found UI, route metadata, and a footer with privacy/data-use/support links or contact copy that matches available routes.

- [ ] **Step 3: Implement pre-hydration theme handling**

Use `next-themes` with `attribute="class"`, `defaultTheme="system"`, and `enableSystem`; add `suppressHydrationWarning` to `<html>` and make the toggle announce the next action.

- [ ] **Step 4: Improve job-detail trust context**

Display season, source/freshness timestamp, and a link to the matching season page where public maintainer contact links are listed. Do not expose internal actor IDs.

- [ ] **Step 5: Verify and commit**

Run focused tests, all tests, lint, typecheck, and build. Commit as `feat: finish route feedback and semantics`.

---

### Task 8: Final verification, review, merge, and private publication

**Files:**
- Modify only files required by final review findings.

**Interfaces:**
- Produces: reviewed `main` branch and private `alanzchen/isjobs` remote.

- [ ] **Step 1: Run the complete local gate**

```bash
npm ci
npm run lint
npm run typecheck
npm test
npm run build
npm audit --omit=dev --audit-level=high
git diff --check main...HEAD
```

Expected: all commands exit 0.

- [ ] **Step 2: Run safe runtime smoke checks**

Start the production build with sample mode in development only; verify public routes and APIs, protected redirects, security headers, public DTO keys, and desktop/tablet/mobile captures. Do not run seed or migrations against an unknown database.

- [ ] **Step 3: Perform whole-branch review and remediate findings**

Review `main...HEAD` for spec compliance, security regressions, accessibility, secrets, and accidental artifacts. Fix every critical/important finding and rerun its covering tests plus the complete gate.

- [ ] **Step 4: Verify publish scope and secret hygiene**

```bash
git status -sb
if git ls-files | rg '(^artifacts/|\.env\.local$|\.log$|\.pid$|\.playwright-cli)'; then exit 1; fi
if git grep -n -E '(gh[pousr]_|github_pat_|BEGIN .*PRIVATE KEY)' HEAD -- . ':!.env.example' ':!*.test.*'; then exit 1; fi
```

Expected: no local artifacts or fixed credentials are tracked.

- [ ] **Step 5: Merge to local main**

Fast-forward or merge the reviewed feature branch into `main`; rerun `npm test` and `npm run build` on the merged commit.

- [ ] **Step 6: Create and push the private repository**

```bash
gh repo create alanzchen/isjobs --private --source=. --remote=origin --push
gh repo view alanzchen/isjobs --json nameWithOwner,visibility,defaultBranchRef,url
```

Expected: visibility is `PRIVATE`, default branch is `main`, and the remote URL resolves. Do not create a public repository or deploy the application.
