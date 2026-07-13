# Anonymous Job Submission Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let guests and signed-in contributors publish jobs immediately from `/jobs/new`, with account recognition, optional anonymity, and sign-in-gated private tracking.

**Architecture:** Reuse the existing form, workflow, server action, and database transaction with an optional actor and an explicit public-publication mode. Add safe contributor display-name data only to public job reads, while retaining nullable ownership for guests and server-enforced authentication for private tracker entries.

**Tech Stack:** Next.js 16 App Router, React 19 server actions, TypeScript 5.9, Zod, Postgres, Vitest, Testing Library.

## Global Constraints

- Public submissions from guests and signed-in users publish immediately.
- Guest jobs have no owner and no public contributor credit.
- Signed-in users receive submission history and public display-name credit unless they choose anonymity.
- Email addresses, account IDs, roles, and other private account fields never enter public records.
- “Keep private” is visible but disabled for guests and is enforced again by the server action.
- Existing duplicate detection, validation, safe errors, and moderator removal behavior remain intact.
- Do not add CAPTCHA, rate limiting, reputation scoring, badges, leaderboards, or profiles.

---

### Task 1: Optional-Actor Public Submission Workflow

**Files:**
- Modify: `src/lib/workflows.ts`
- Test: `src/lib/workflows.test.ts`

**Interfaces:**
- Consumes: `JobSubmissionInput`, optional `Actor`, and `JobIdentity[]`.
- Produces: `createJobSubmission({ actor, input, existingJobs, publishImmediately? })` returning `JobSubmissionResult` with `submittedBy: string | null`.

- [ ] **Step 1: Write failing workflow tests**

Add tests proving a guest actor produces `published`, `submittedBy: null`, `submitterAnonymous: true`, and `job.published.direct`; and proving a signed-in member with `publishImmediately: true` is published with retained ownership.

```ts
const guest = await createJobSubmission({ actor: undefined, input, existingJobs: [], publishImmediately: true });
expect(guest).toMatchObject({ status: "published", submittedBy: null, submitterAnonymous: true });

const member = await createJobSubmission({
  actor: { id: "user_1", role: "member" }, input, existingJobs: [], publishImmediately: true,
});
expect(member).toMatchObject({ status: "published", submittedBy: "user_1" });
```

- [ ] **Step 2: Verify the tests fail for missing behavior**

Run: `npm test -- src/lib/workflows.test.ts`
Expected: FAIL because `actor` is required/null ownership is unsupported and members remain pending.

- [ ] **Step 3: Implement the minimal optional-actor policy**

Change `JobSubmissionResult.submittedBy` to `string | null`, accept `actor?: Actor` and `publishImmediately?: boolean`, publish when no actor, when explicitly requested, or when the actor role is trusted, and force guest anonymity.

```ts
const submittedBy = actor?.id ?? null;
const status: JobStatus =
  publishImmediately || !actor || canPublishJobDirectly(actor.role) ? "published" : "pending";
```

- [ ] **Step 4: Verify workflow tests pass**

Run: `npm test -- src/lib/workflows.test.ts`
Expected: PASS.

---

### Task 2: Guest-Capable Server Action and Persistence

**Files:**
- Modify: `src/app/actions/jobs.ts`
- Modify: `src/lib/db/queries.ts`
- Test: `src/app/actions/jobs.test.ts`
- Test: `src/lib/db/queries.test.ts`

**Interfaces:**
- Consumes: `getCurrentUser(): Promise<PublicUser | undefined>` and form field `submissionMode=public_immediate`.
- Produces: guest-safe `submitJobAction`, nullable SQL ownership/audit actor, and a recoverable private-tracker authentication error.

- [ ] **Step 1: Write failing action and query tests**

Cover: no current user publishes immediately and redirects to `/jobs/<slug>`; a signed-in public submission also publishes immediately; a guest `keepPrivate=true` returns a sign-in message without persistence; nullable `submittedBy` reaches SQL and audit logging.

```ts
vi.mocked(getCurrentUser).mockResolvedValue(undefined);
await submitJobAction(initialJobSubmissionActionState, publicFormData());
expect(insertJobSubmission).toHaveBeenCalledWith(expect.objectContaining({ submittedBy: null, status: "published" }));
expect(redirect).toHaveBeenCalledWith(expect.stringMatching(/^\/jobs\//));
```

- [ ] **Step 2: Verify the focused tests fail**

Run: `npm test -- src/app/actions/jobs.test.ts src/lib/db/queries.test.ts`
Expected: FAIL because the action calls `requireUser`, public mode is absent, and nullable ownership is not accepted by the workflow type.

- [ ] **Step 3: Implement optional authentication and immediate public mode**

Read values before enforcing authentication. Use `getCurrentUser`; reject guest private submissions with a recoverable state; pass `publishImmediately: submissionMode === "public_immediate"`; keep dashboard behavior for the existing route; use nullable `submittedBy` for insert, approval, and audit fields.

```ts
const user = await getCurrentUser();
if (values.keepPrivate && !user) {
  return { status: "error", message: "Sign in to save this job privately.", fieldErrors: {}, values };
}
```

- [ ] **Step 4: Verify action and query tests pass**

Run: `npm test -- src/app/actions/jobs.test.ts src/lib/db/queries.test.ts`
Expected: PASS.

---

### Task 3: Public Route and Guest-Aware Form

**Files:**
- Create: `src/app/jobs/new/page.tsx`
- Create: `src/app/jobs/new/page.test.tsx`
- Modify: `src/components/job-submission-form.tsx`
- Modify: `src/components/job-submission-form.test.tsx`

**Interfaces:**
- Consumes: `getCurrentUser()`, `listUniversityOptions()`, and `JobSubmissionForm` props.
- Produces: `JobSubmissionForm({ user?, publicSubmission? })`, hidden `submissionMode`, guest sign-in nudge, guest-disabled private option, and signed-in anonymity/private controls.

- [ ] **Step 1: Write failing route and component tests**

Assert `/jobs/new` renders without a user; guest form includes the recognition nudge and sign-in link; guest private checkbox is visible and disabled; signed-in form enables it and shows anonymity; public form submits `submissionMode=public_immediate`.

```tsx
expect(screen.getByLabelText(/Keep private/)).toBeDisabled();
expect(screen.getByRole("link", { name: /sign in/i })).toHaveAttribute("href", "/sign-in?returnTo=%2Fjobs%2Fnew");
expect(screen.getByDisplayValue("public_immediate")).toHaveAttribute("name", "submissionMode");
```

- [ ] **Step 2: Verify route/form tests fail**

Run: `npm test -- src/components/job-submission-form.test.tsx src/app/jobs/new/page.test.tsx`
Expected: FAIL because the route and capability props do not exist.

- [ ] **Step 3: Implement the public page and capability-driven controls**

Load user, universities, and current-page metadata in the new server page. Extend `OptionCheckbox` with `disabled`; render exact guest recognition/private copy and a sign-in return path; render anonymity only for signed-in public users; preserve dashboard defaults.

```tsx
{publicSubmission ? <input type="hidden" name="submissionMode" value="public_immediate" /> : null}
```

- [ ] **Step 4: Verify route/form tests pass**

Run: `npm test -- src/components/job-submission-form.test.tsx src/app/jobs/new/page.test.tsx`
Expected: PASS.

---

### Task 4: Safe Public Contributor Credit

**Files:**
- Modify: `src/lib/db/types.ts`
- Modify: `src/lib/db/queries.ts`
- Modify: `src/lib/public-records.ts`
- Modify: `src/lib/public-records.test.ts`
- Modify: `src/app/jobs/[slug]/page.tsx`
- Modify: `src/app/jobs/[slug]/page.test.tsx`
- Test: `src/lib/db/queries.test.ts`

**Interfaces:**
- Consumes: job owner join and `submitter_anonymous`.
- Produces: `JobRecord.submitterName: string`, `PublicJobRecord.submitterName: string`, and conditional job-detail credit.

- [ ] **Step 1: Write failing public boundary and page tests**

Assert an attributed record exposes only `submitterName`; an anonymous record maps it to an empty string; the detail page displays “Contributed by <name>” only when nonempty.

```ts
expect(toPublicJobRecord(makeJob({ submitterName: "Ada Lovelace" }))).toHaveProperty("submitterName", "Ada Lovelace");
expect(result).not.toHaveProperty("submittedBy");
```

- [ ] **Step 2: Verify contributor tests fail**

Run: `npm test -- src/lib/public-records.test.ts src/app/jobs/[slug]/page.test.tsx src/lib/db/queries.test.ts`
Expected: FAIL because contributor names are not selected, mapped, serialized, or rendered.

- [ ] **Step 3: Implement allowlisted contributor credit**

Left join submitter users in public job queries and select:

```sql
case when jobs.submitter_anonymous then '' else coalesce(submitters.name, '') end as submitter_name
```

Map this to `JobRecord`, explicitly allowlist `submitterName` in `toPublicJobRecord`, and conditionally render the contributor byline. Do not select or expose email, role, or account ID as public aliases.

- [ ] **Step 4: Verify contributor tests pass**

Run: `npm test -- src/lib/public-records.test.ts src/app/jobs/[slug]/page.test.tsx src/lib/db/queries.test.ts`
Expected: PASS.

---

### Task 5: Public Links and Full Regression Gate

**Files:**
- Modify: `src/app/page.tsx`
- Modify: `src/app/seasons/[year]/page.tsx`
- Modify: affected page tests under `src/app/`
- Modify: `README.md`

**Interfaces:**
- Consumes: public `/jobs/new` route.
- Produces: all public submission calls-to-action use `/jobs/new`; dashboard navigation stays `/dashboard/jobs/new`.

- [ ] **Step 1: Write failing link tests**

Update/add page assertions that public “Submit a job” links target `/jobs/new`, while dashboard links retain the account-specific route.

- [ ] **Step 2: Verify link tests fail**

Run: `npm test -- src/app/page.test.tsx src/app/seasons/[year]/page.test.tsx`
Expected: FAIL because current public links target `/dashboard/jobs/new`.

- [ ] **Step 3: Update links and documentation**

Change public links to `/jobs/new`; document `/jobs/new` as public anonymous submission and `/dashboard/jobs/new` as the signed-in dashboard/private entry point.

- [ ] **Step 4: Run focused regression tests**

Run: `npm test -- src/lib/workflows.test.ts src/app/actions/jobs.test.ts src/components/job-submission-form.test.tsx src/app/jobs/new/page.test.tsx src/lib/public-records.test.ts src/app/jobs/[slug]/page.test.tsx src/lib/db/queries.test.ts src/app/page.test.tsx src/app/seasons/[year]/page.test.tsx`
Expected: PASS.

- [ ] **Step 5: Run the complete release gate**

Run: `npm run check`
Expected: ESLint, TypeScript, all Vitest tests, production build, and high-severity dependency audit exit successfully.

- [ ] **Step 6: Audit requirements and commit implementation**

Compare the final diff and test evidence with every section of `docs/superpowers/specs/2026-07-12-anonymous-job-submission-design.md`, then commit only after every requirement has direct evidence.

```bash
git add README.md src docs/superpowers/plans/2026-07-12-anonymous-job-submission.md
git commit -m "feat: allow anonymous job submissions"
```
