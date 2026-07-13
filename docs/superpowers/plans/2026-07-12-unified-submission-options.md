# Unified Submission Options Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the guest-only sign-in callout and mixed option treatments with one responsive card system for recognition, anonymity, and private tracking.

**Architecture:** Keep authentication-state branching in `JobSubmissionForm` and introduce a small presentational `SubmissionOptionCard` shell in the same component file. The shell owns borders, spacing, responsive width, and disabled styling; semantic links, labels, and native checkboxes remain explicit children.

**Tech Stack:** Next.js 16, React 19, TypeScript, Tailwind CSS, Testing Library, Vitest, lucide-react.

## Global Constraints

- Do not change submission persistence, attribution rules, authentication, or private-tracker authorization.
- Guests remain anonymous automatically and must not see an anonymity checkbox.
- The signed-out private option must remain a native disabled checkbox with readable sign-in-required guidance and a visible lock indicator.
- The recognition action must return visitors to `/jobs/new` after sign-in.
- Public immediacy copy appears once; the public footer contains only the submission button.
- Cards stack without horizontal overflow on mobile; signed-in options use two columns on wider screens.
- Preserve the existing university/department top-alignment fix.

---

### Task 1: Specify the unified guest and member states

**Files:**
- Test: `src/components/job-submission-form.test.tsx`

**Interfaces:**
- Consumes: `JobSubmissionForm({ publicSubmission?: boolean, signedIn?: boolean })`.
- Produces: component expectations for the guest recognition card, disabled private card, signed-in options, dashboard copy, and institution alignment.

- [ ] **Step 1: Replace the guest assertions with the unified-card expectations**

Update the first component test so its guest-specific assertions are:

```tsx
expect(screen.getByRole("heading", { name: "Get recognition" })).toBeInTheDocument();
expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
  "href",
  "/sign-in?returnTo=%2Fjobs%2Fnew",
);
expect(screen.getByText(/public credit and add this contribution/i)).toBeInTheDocument();
expect(screen.getByLabelText(/Keep private/)).toBeDisabled();
expect(screen.getByText(/Sign in required/i)).toBeInTheDocument();
expect(screen.queryByLabelText(/Submit anonymously/)).not.toBeInTheDocument();
expect(screen.queryByText(/Sign in to receive public credit/i)).not.toBeInTheDocument();
expect(screen.queryByText(/for moderation/i)).not.toBeInTheDocument();
```

Keep the hidden `submissionMode` assertion and the existing signed-in, error-state, browser-constraint, and institution-alignment tests.

- [ ] **Step 2: Add a dashboard regression assertion**

In the recoverable-error test, retain the existing anonymity assertion and add:

```tsx
expect(
  screen.getByText("Regular accounts submit to review; trusted submitters publish immediately."),
).toBeInTheDocument();
```

- [ ] **Step 3: Run the focused test and confirm the new guest contract fails**

Run:

```bash
npx vitest run src/components/job-submission-form.test.tsx
```

Expected: FAIL because “Get recognition” and the compact “Sign in” action do not exist yet.

---

### Task 2: Build the unified submission-option cards

**Files:**
- Modify: `src/components/job-submission-form.tsx`
- Test: `src/components/job-submission-form.test.tsx`

**Interfaces:**
- Consumes: the authentication booleans and form values already owned by `JobSubmissionForm`.
- Produces: `SubmissionOptionCard({ children, disabled?, fullWidth? })` and the existing `OptionCheckbox` rendered through that shell.

- [ ] **Step 1: Import the lock icon**

Add this import alongside the other package imports:

```tsx
import { LockKeyhole } from "lucide-react";
```

- [ ] **Step 2: Replace the standalone guest callout with a recognition card**

Render all cards inside the existing responsive grid. For the signed-out public state, use:

```tsx
<SubmissionOptionCard fullWidth>
  <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
    <div className="min-w-0">
      <h3 className="text-sm font-medium leading-5">Get recognition</h3>
      <p className="text-xs leading-5 text-muted-foreground">
        Receive public credit and add this contribution to your submission history.
      </p>
    </div>
    <Link
      href="/sign-in?returnTo=%2Fjobs%2Fnew"
      className="shrink-0 self-start rounded-md border bg-background px-3 py-1.5 text-sm font-medium text-primary shadow-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:self-auto"
    >
      Sign in
    </Link>
  </div>
</SubmissionOptionCard>
```

Keep `Submit anonymously` conditional on `!publicSubmission || signedIn`. Keep `Keep private` visible in every context.

- [ ] **Step 3: Add the shared card shell**

Add this presentational helper above `OptionCheckbox`:

```tsx
function SubmissionOptionCard({
  children,
  disabled = false,
  fullWidth = false,
}: {
  children: React.ReactNode;
  disabled?: boolean;
  fullWidth?: boolean;
}) {
  return (
    <div
      className={`min-w-0 rounded-md border bg-background px-3 py-3 ${
        disabled ? "border-dashed bg-muted/30" : ""
      } ${fullWidth ? "sm:col-span-2" : ""}`}
    >
      {children}
    </div>
  );
}
```

- [ ] **Step 4: Render selectable options through the shared shell**

Change `OptionCheckbox` so the outer grid child remains the native label and its content uses the shared shell:

```tsx
return (
  <label
    htmlFor={id}
    className={`min-w-0 ${disabled ? "cursor-not-allowed" : "cursor-pointer"} ${
      fullWidth ? "sm:col-span-2" : ""
    }`}
  >
    <SubmissionOptionCard disabled={disabled}>
      <span className="flex min-w-0 items-start gap-2">
        <input
          id={id}
          type="checkbox"
          name={name}
          value="true"
          defaultChecked={defaultChecked}
          disabled={disabled}
          className="mt-0.5 h-4 w-4 shrink-0"
        />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-sm font-medium leading-5">
            {title}
            {disabled ? <LockKeyhole aria-hidden="true" className="h-3.5 w-3.5" /> : null}
          </span>
          <span className="block text-xs leading-5 text-muted-foreground">{description}</span>
        </span>
      </span>
    </SubmissionOptionCard>
  </label>
);
```

For the signed-out private description, use the exact copy:

```tsx
"Sign in required to save only to your private tracker."
```

- [ ] **Step 5: Run the focused component tests**

Run:

```bash
npx vitest run src/components/job-submission-form.test.tsx
```

Expected: 5 tests pass.

---

### Task 3: Verify, publish, and deploy

**Files:**
- Modify: `/home/ubuntu/sys_admin/docs/services/ISJOBS_COOLIFY_SETUP.md`
- Modify: `/home/ubuntu/sys_admin/docs/history/AGENTS_COOLIFY_HISTORY.md`

**Interfaces:**
- Consumes: a verified local `main` commit and Coolify application `wo0kskc840k00k0ssskkkkg8`.
- Produces: a pushed commit, passing GitHub Actions run, healthy Coolify deployment, live UI evidence, and non-secret operational records.

- [ ] **Step 1: Run the full project gate**

Run:

```bash
npm run check
```

Expected: lint has no errors, type-check passes, all non-skipped tests pass, the production build succeeds, and the high-severity audit reports zero vulnerabilities.

- [ ] **Step 2: Verify responsive rendering locally**

Start the app with the same local database-disabled setup used for the prior captures and inspect `/jobs/new` at `1440x900` and `390x844`. Confirm the two guest cards share borders and spacing, the sign-in link has a visible focus state, the private option is disabled with a lock, the institution fields top-align, and `document.documentElement.scrollWidth === document.documentElement.clientWidth` at both widths.

- [ ] **Step 3: Commit the implementation**

Run:

```bash
git add src/components/job-submission-form.tsx src/components/job-submission-form.test.tsx
git commit -m "fix: unify submission options UI"
```

Expected: one commit containing only the component and focused test changes.

- [ ] **Step 4: Push and wait for exact-commit CI**

Run:

```bash
git push origin main
commit=$(git rev-parse HEAD)
run_id=$(gh run list --commit "$commit" --workflow CI --limit 1 --json databaseId --jq '.[0].databaseId')
gh run watch "$run_id" --exit-status
```

Expected: the push succeeds and GitHub Actions exits successfully for the exact commit.

- [ ] **Step 5: Deploy the verified commit through Coolify**

Call the Coolify deploy operation with:

```text
tag_or_uuid: wo0kskc840k00k0ssskkkkg8
force: false
wait: true
timeout_seconds: 300
```

Expected: a terminal `finished` deployment for the exact pushed commit.

- [ ] **Step 6: Verify production**

Run:

```bash
curl -fsS https://isjobs.cool.zenan.ch/api/health
curl -fsSI https://isjobs.cool.zenan.ch/jobs/new
```

Then inspect the live page at desktop and mobile widths. Expected: health and page requests succeed, the guest recognition and disabled-private cards match, there is no horizontal overflow, and Coolify reports the application `running:healthy`.

- [ ] **Step 7: Record the release**

Append the exact commit, CI run, Coolify deployment UUID and duration, health state, routes checked, visual checks, and rollback target to both control-plane documents. Do not record credentials or environment-variable values.

- [ ] **Step 8: Commit and push the plan document if it remains uncommitted**

Run:

```bash
git add docs/superpowers/plans/2026-07-12-unified-submission-options.md
git commit -m "docs: plan unified submission options UI"
git push origin main
```

Expected: the implementation plan is part of `main`; if it was committed before Task 1, skip this step.
