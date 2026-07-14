# Immediate Job Publication Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Publish every newly submitted public job immediately across browser, REST, and MCP paths while preserving tracker-only private submissions.

**Architecture:** Make `createJobSubmission` the single unconditional publication-policy boundary, then simplify browser routing and align every public contract with that behavior. Existing pending records and moderation operations remain supported; only newly created job records change.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript 5.9, Zod 4, Vitest 4, Testing Library, MCP SDK 1.29, GitHub Actions, Coolify.

## Global Constraints

- Every newly created public job has `status: "published"` and `auditAction: "job.published.direct"`.
- Public-form, dashboard, REST, and MCP job creation share the same publication behavior.
- “Keep private” creates only a private tracker application and never creates a job record.
- Existing pending records are not migrated or automatically published.
- Preserve pending, rejected, archived, approval, rejection, and archive support for existing records.
- Preserve validation, university resolution, duplicate detection, ownership, anonymous attribution, safe errors, and cache revalidation.
- Preserve all unrelated uncommitted work in the primary checkout by implementing from `origin/main` in an isolated `codex/immediate-job-publication` worktree.
- Add no dependency or database migration.
- Deploy only a fully verified commit that is a fast-forward of the current `origin/main`.

---

## File Structure

- Modify `src/lib/workflows.test.ts`: define the publication policy for guest, member, and trusted submitter calls without a publication flag.
- Modify `src/lib/workflows.ts`: remove caller/role publication branching and always return a published job submission.
- Modify `src/lib/services/jobs.test.ts`: prove the shared REST/MCP service persists and returns an immediately public job with a canonical permalink.
- Modify `src/app/actions/jobs.test.ts`: prove signed-in dashboard submissions publish and redirect publicly while private submissions stay tracker-only.
- Modify `src/app/actions/jobs.ts`: retain the public-route authentication distinction, remove the workflow publication flag, and always route created jobs publicly.
- Modify `src/components/job-submission-form.test.tsx`: require immediate-publication copy on the signed-in/dashboard form.
- Modify `src/components/job-submission-form.tsx`: remove review/role copy while preserving attribution and private controls.
- Create `src/app/dashboard/jobs/new/page.test.tsx`: cover immediate-publication dashboard page copy and form wiring.
- Modify `src/app/dashboard/jobs/new/page.tsx`: describe immediate publication instead of pre-publication moderation.
- Modify `src/lib/openapi.test.ts`: require the REST contract to document immediate publication.
- Modify `src/lib/openapi.ts`: update the POST job description and success response.
- Modify `src/lib/mcp/server.test.ts`: require the `submit_job` tool and overview resource to describe immediate publication.
- Modify `src/lib/mcp/server.ts`: update MCP tool and overview copy.
- Modify `README.md`: update `jobs:write` publication policy.

---

### Task 1: Shared Immediate-Publication Policy

**Files:**
- Modify: `src/lib/workflows.test.ts`
- Modify: `src/lib/services/jobs.test.ts`
- Modify: `src/lib/workflows.ts`

**Interfaces:**
- Consumes: `createJobSubmission({ actor?, input, existingJobs })` and the existing duplicate/validation helpers.
- Produces: `Promise<JobSubmissionResult>` whose job submissions always have `status: "published"` and `auditAction: "job.published.direct"`.

- [ ] **Step 1: Write failing workflow and service tests**

In `src/lib/workflows.test.ts`, remove `publishImmediately` from the guest/member cases and replace the pending-member test with:

```ts
it("publishes regular member submissions immediately", async () => {
  const result = await createJobSubmission({
    actor: { id: "user_1", role: "member" },
    input: {
      positionName: "Assistant Professor in Information Systems",
      university: "Example University",
      schoolDepartment: "School of Business",
      url: "https://example.edu/jobs/42",
      type: ["Assistant Professor"],
      tenureTrack: "tenure_track",
      deadline: "2026-10-01",
      region: "North America",
    },
    existingJobs: [],
  });

  expect(result.status).toBe("published");
  expect(result.auditAction).toBe("job.published.direct");
});
```

In `src/lib/services/jobs.test.ts`, replace the pending-submission case with a published fixture and assertions on both persistence input and returned links:

```ts
it("publishes authenticated API and MCP submissions immediately", async () => {
  const publishedJob = makeDatabaseJob({ status: "published" });
  mocks.getCurrentSeason.mockResolvedValue({
    id: "550e8400-e29b-41d4-a716-446655440100",
    slug: "2026",
    name: "2026 Job Market",
    startsOn: "2026-07-01",
    endsOn: "2027-06-30",
    description: "",
    archiveNote: "",
    maintainers: [],
    createdAt: "2026-05-01T00:00:00.000Z",
    updatedAt: "2026-05-01T00:00:00.000Z",
  });
  mocks.findUniversityByNameOrAlias.mockResolvedValue(undefined);
  mocks.getExistingJobIdentities.mockResolvedValue([]);
  mocks.insertJobSubmission.mockResolvedValue(publishedJob);
  mocks.getJobById.mockResolvedValue(publishedJob);

  const job = await submitJobForActor(
    {
      id: "550e8400-e29b-41d4-a716-446655440101",
      name: "Submitter",
      role: "member",
      createdAt: "2026-07-01T00:00:00.000Z",
      updatedAt: "2026-07-01T00:00:00.000Z",
    },
    {
      positionName: "Assistant Professor",
      university: "Example University",
      url: "https://example.edu/jobs/1",
      type: ["Assistant Professor"],
      tenureTrack: "tenure_track",
      region: "North America",
    },
  );

  expect(mocks.insertJobSubmission).toHaveBeenCalledWith(
    expect.objectContaining({
      status: "published",
      auditAction: "job.published.direct",
    }),
  );
  expect(job).toMatchObject({
    status: "published",
    permalink: "https://isjobs.test/jobs/assistant-professor-job-1",
    submissionPermalink: "https://isjobs.test/dashboard/submissions",
  });
});
```

- [ ] **Step 2: Run the focused tests and verify RED**

Run:

```bash
npx vitest run src/lib/workflows.test.ts src/lib/services/jobs.test.ts
```

Expected: FAIL because a regular member call without a publication override still produces `pending` and `job.submitted`, including in the object passed to persistence.

- [ ] **Step 3: Implement the unconditional workflow policy**

In `src/lib/workflows.ts`, remove the `canPublishJobDirectly` import and the `publishImmediately` parameter. Keep the `JobStatus` type because `JobSubmissionResult` remains compatible with historical statuses. Replace the complete function with:

```ts
export async function createJobSubmission({
  actor,
  input,
  existingJobs,
}: {
  actor?: Actor;
  input: unknown;
  existingJobs: JobIdentity[];
}): Promise<JobSubmissionResult> {
  const parsed = jobSubmissionSchema.parse(input);
  const duplicate = detectDuplicateJob(existingJobs, {
    seasonId: parsed.seasonId || null,
    positionName: parsed.positionName,
    university: parsed.university,
    schoolDepartment: parsed.schoolDepartment,
    url: parsed.url,
  });

  if (duplicate) {
    throw new Error("This job appears to already exist in the public database");
  }

  const id = makeId("job");
  return {
    ...parsed,
    id,
    slug: slugifyJob({ ...parsed, id }),
    seasonId: parsed.seasonId || null,
    universityId: parsed.universityId || null,
    status: "published",
    submittedBy: actor?.id ?? null,
    submitterAnonymous: actor ? parsed.submitterAnonymous : true,
    auditAction: "job.published.direct",
  };
}
```

Keep `JobSubmissionResult.status` typed as the existing `JobStatus` so persistence and historical status consumers remain compatible.

- [ ] **Step 4: Run the focused tests and verify GREEN**

Run:

```bash
npx vitest run src/lib/workflows.test.ts src/lib/services/jobs.test.ts
```

Expected: PASS with all workflow and job-service tests green.

- [ ] **Step 5: Commit the policy change**

```bash
git add src/lib/workflows.test.ts src/lib/services/jobs.test.ts src/lib/workflows.ts
git commit -m "feat: publish submitted jobs immediately"
```

---

### Task 2: Browser Submission Routing and Copy

**Files:**
- Modify: `src/app/actions/jobs.test.ts`
- Modify: `src/app/actions/jobs.ts`
- Modify: `src/components/job-submission-form.test.tsx`
- Modify: `src/components/job-submission-form.tsx`
- Create: `src/app/dashboard/jobs/new/page.test.tsx`
- Modify: `src/app/dashboard/jobs/new/page.tsx`

**Interfaces:**
- Consumes: the unconditional `createJobSubmission({ actor?, input, existingJobs })` contract from Task 1.
- Produces: browser job submissions that persist `published`, redirect to `/jobs/<slug>`, and keep the existing private tracker-only branch.

- [ ] **Step 1: Write failing action and copy tests**

Replace the normal signed-in action success test with:

```ts
it("publishes a signed-in dashboard submission and redirects publicly", async () => {
  vi.mocked(insertJobSubmission).mockResolvedValue({} as never);

  await submitJobAction(initialJobSubmissionActionState, validJobFormData());

  expect(insertJobSubmission).toHaveBeenCalledWith(
    expect.objectContaining({
      status: "published",
      auditAction: "job.published.direct",
    }),
  );
  expect(redirect).toHaveBeenCalledWith(
    expect.stringMatching(/^\/jobs\/assistant-professor-example-university-/),
  );
  expect(insertApplication).not.toHaveBeenCalled();
});
```

In `src/components/job-submission-form.test.tsx`, replace the review-policy assertion with:

```ts
expect(
  screen.getByText("Public jobs appear immediately. Keep private saves only to your tracker."),
).toBeInTheDocument();
expect(screen.queryByText(/submit to review/i)).not.toBeInTheDocument();
expect(screen.queryByText(/for moderation/i)).not.toBeInTheDocument();
```

Create `src/app/dashboard/jobs/new/page.test.tsx` by mocking `listUniversityOptions` and `JobSubmissionForm`, rendering `await NewJobPage({ searchParams: Promise.resolve({}) })`, and asserting:

```ts
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import NewJobPage from "@/app/dashboard/jobs/new/page";
import { listUniversityOptions } from "@/lib/db/queries";

vi.mock("@/lib/db/queries", () => ({ listUniversityOptions: vi.fn() }));
vi.mock("@/components/job-submission-form", () => ({
  JobSubmissionForm: () => <div data-testid="job-submission-form" />,
}));

describe("dashboard NewJobPage", () => {
  it("describes immediate public publication with a private tracker option", async () => {
    vi.mocked(listUniversityOptions).mockResolvedValue([]);

    render(await NewJobPage({ searchParams: Promise.resolve({}) }));

    expect(screen.getByText(/published immediately/i)).toBeInTheDocument();
    expect(screen.queryByText(/moderation/i)).not.toBeInTheDocument();
    expect(screen.getByTestId("job-submission-form")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the browser tests and verify RED**

Run:

```bash
npx vitest run src/app/actions/jobs.test.ts src/components/job-submission-form.test.tsx src/app/dashboard/jobs/new/page.test.tsx
```

Expected: FAIL because the dashboard action still routes normal members to submissions and the UI still describes review/moderation.

- [ ] **Step 3: Simplify the action and update copy**

In `src/app/actions/jobs.ts`, preserve the hidden form mode only for guest authentication:

```ts
const isPublicSubmission = formData.get("submissionMode") === "public_immediate";
const user = isPublicSubmission ? await getCurrentUser() : await requireUser();
```

Remove `publishImmediately` from `createJobSubmission` and set the public-job destination directly:

```ts
const result = await createJobSubmission({
  actor: user ? { id: user.id, role: user.role } : undefined,
  existingJobs: await getExistingJobIdentities(parsed.data.seasonId || null),
  input: parsed.data,
});
await insertJobSubmission(result);
revalidatePath("/");
revalidatePath("/jobs");
if (currentSeason) {
  revalidatePath(`/seasons/${currentSeason.slug}`);
}
destination = `/jobs/${result.slug}`;
```

In `src/components/job-submission-form.tsx`, use these exact non-public strings:

```tsx
"Existing universities infer location and region automatically. New institutions use the selected region."
```

```tsx
<p className="text-xs leading-5 text-muted-foreground">
  Public jobs appear immediately. Keep private saves only to your tracker.
</p>
```

In `src/app/dashboard/jobs/new/page.tsx`, use metadata description `"Publish an Information Systems opening or save it privately."` and body copy `"Add a missing IS opening to the public database. Valid submissions are published immediately, and duplicate URLs are rejected."`.

- [ ] **Step 4: Run the browser tests and verify GREEN**

Run:

```bash
npx vitest run src/app/actions/jobs.test.ts src/components/job-submission-form.test.tsx src/app/dashboard/jobs/new/page.test.tsx
```

Expected: PASS, including existing guest and private-tracker tests.

- [ ] **Step 5: Commit browser behavior and copy**

```bash
git add src/app/actions/jobs.ts src/app/actions/jobs.test.ts src/components/job-submission-form.tsx src/components/job-submission-form.test.tsx src/app/dashboard/jobs/new/page.tsx src/app/dashboard/jobs/new/page.test.tsx
git commit -m "fix: route job submissions directly to public listings"
```

---

### Task 3: REST, MCP, and Repository Documentation

**Files:**
- Modify: `src/lib/openapi.test.ts`
- Modify: `src/lib/openapi.ts`
- Modify: `src/lib/mcp/server.test.ts`
- Modify: `src/lib/mcp/server.ts`
- Modify: `README.md`

**Interfaces:**
- Consumes: published job responses from the shared service.
- Produces: public REST/MCP descriptions that promise immediate publication and retain the existing `jobs:write` authorization requirement.

- [ ] **Step 1: Write failing contract-description tests**

Extend the OpenAPI operation type with `description?: string`, then add:

```ts
it("documents immediate publication for authenticated job submissions", () => {
  const paths = getOpenApiDocument().paths as unknown as Record<
    string,
    Record<string, OpenApiOperation>
  >;

  expect(paths["/api/v1/jobs"].post.description).toContain("published immediately");
});
```

In the MCP advertised-tool test, add:

```ts
expect(tools.tools.find((tool) => tool.name === "submit_job")?.description).toContain(
  "published immediately",
);
```

Also require the overview resource text to contain `"Job submissions are published immediately"`.

- [ ] **Step 2: Run the contract tests and verify RED**

Run:

```bash
npx vitest run src/lib/openapi.test.ts src/lib/mcp/server.test.ts
```

Expected: FAIL because the REST document still describes role-dependent policy and MCP does not promise immediate publication.

- [ ] **Step 3: Update public contract and repository copy**

In `src/lib/openapi.ts`, set the POST description to:

```ts
"Submits and immediately publishes a job as the authenticated user."
```

Change the `201` response label to `"Job published."`.

In `src/lib/mcp/server.ts`, set the `submit_job` description to:

```ts
"Submit an IS job with the authenticated account; valid submissions are published immediately."
```

Add this sentence to `buildOverview()` after the search/read explanation:

```text
Job submissions are published immediately after validation and duplicate checks.
```

In `README.md`, change the `jobs:write` scope description to:

```md
- `jobs:write` — submit jobs for immediate public publication
```

- [ ] **Step 4: Run the contract tests and verify GREEN**

Run:

```bash
npx vitest run src/lib/openapi.test.ts src/lib/mcp/server.test.ts
```

Expected: PASS with REST and MCP immediate-publication descriptions present.

- [ ] **Step 5: Commit contract documentation**

```bash
git add src/lib/openapi.ts src/lib/openapi.test.ts src/lib/mcp/server.ts src/lib/mcp/server.test.ts README.md
git commit -m "docs: describe immediate job publication"
```

---

### Task 4: Full Verification, Publish, Deploy, and Production Checks

**Files:**
- Verify: all files changed by Tasks 1–3
- Update outside repository: `/home/ubuntu/sys_admin/docs/services/ISJOBS_COOLIFY_SETUP.md`
- Update outside repository: `/home/ubuntu/sys_admin/docs/history/AGENTS_COOLIFY_HISTORY.md`

**Interfaces:**
- Consumes: a clean feature branch based on the latest `origin/main`, GitHub repository `alanzchen/isjobs`, and Coolify application `wo0kskc840k00k0ssskkkkg8`.
- Produces: a verified `origin/main` commit, green GitHub Actions run, terminal healthy Coolify deployment, live immediate-publication documentation, and a non-secret operations record.

- [ ] **Step 1: Run repository-wide verification**

Run:

```bash
npm run check
```

Expected: ESLint, TypeScript, all Vitest tests, production build, and high-severity dependency audit all exit successfully.

- [ ] **Step 2: Audit the release diff and branch relationship**

Run:

```bash
git diff --check origin/main...HEAD
git status --short
git log --oneline origin/main..HEAD
git merge-base --is-ancestor origin/main HEAD
```

Expected: no whitespace errors, a clean worktree, only the approved spec/plan and immediate-publication commits ahead of `origin/main`, and an exit-zero ancestry check.

- [ ] **Step 3: Push the exact verified commit to production main**

Record `release_sha=$(git rev-parse HEAD)` and `rollback_sha=$(git rev-parse origin/main)`, fetch once more, repeat the ancestry check, then run:

```bash
git push origin HEAD:main
```

Expected: a fast-forward update of `origin/main` to `release_sha`; unrelated primary-checkout changes remain unpushed.

- [ ] **Step 4: Wait for GitHub Actions on the exact release SHA**

Use `gh run list --commit "$release_sha" --limit 1`, then `gh run watch <run-id> --exit-status`.

Expected: the workflow for `release_sha` completes successfully before deployment.

- [ ] **Step 5: Deploy the exact main commit through Coolify**

Call the Coolify deployment operation with application `wo0kskc840k00k0ssskkkkg8`, `force=false`, `wait=true`, and a 300-second timeout.

Expected: terminal `finished` deployment for `release_sha`, followed by Coolify application status `running:healthy`. No migration bridge is required because this release adds no migration.

- [ ] **Step 6: Verify production HTTP and public contract behavior**

Run fresh requests against `https://isjobs.cool.zenan.ch`:

```bash
curl -fsS https://isjobs.cool.zenan.ch/api/health
curl -fsS https://isjobs.cool.zenan.ch/openapi.json
curl -fsS https://isjobs.cool.zenan.ch/jobs/new
curl -fsSI https://isjobs.cool.zenan.ch/dashboard/jobs/new
```

Expected: health returns a ready response, OpenAPI POST `/api/v1/jobs` says jobs are published immediately, the public submission page returns `200`, and the protected dashboard route preserves its authentication behavior. Confirm the app reports the deployed revision if revision metadata is exposed; otherwise match Coolify deployment commit metadata to `release_sha`.

- [ ] **Step 7: Record the non-secret deployment result**

Append the release SHA, rollback SHA, GitHub Actions run, Coolify deployment UUID/status/duration, checked routes, and health result to both control-plane documents. Do not record credentials, tokens, cookies, or environment-variable values.

- [ ] **Step 8: Re-read requirements and perform final verification**

Run the focused publication tests once more and compare the final diff plus live evidence against every requirement in `docs/superpowers/specs/2026-07-14-immediate-job-publication-design.md`.

Expected: all new public-job paths are immediately published, private tracking remains tracker-only, historical statuses and moderation remain intact, and production is healthy on the exact verified release SHA.
