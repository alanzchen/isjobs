# Local Time Displays Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Render every user-facing instant in the browser or device timezone while leaving calendar-only dates unchanged.

**Architecture:** A shared client `LocalTime` component owns hydration-safe `<time>` markup and formats complete ISO timestamps after the browser has mounted. Server-rendered pages and the existing token client component pass unmodified ISO values plus either a `date` or `dateTime` presentation variant.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript 5.9, `Intl.DateTimeFormat`, Vitest 4, Testing Library, jsdom.

## Global Constraints

- Detect the browser or device timezone automatically; do not add an account timezone setting.
- Do not set an explicit `timeZone` option in any user-facing timestamp formatter.
- Full timestamps use English medium-date components, short time components, and a short timezone name.
- Timestamp-derived date displays use the complete ISO instant and resolve the calendar date locally.
- Calendar-only deadlines keep using the existing `formatDate` helper and never shift across timezones.
- Server rendering must show a neutral placeholder rather than the deployment server's timezone.
- Preserve semantic `<time dateTime="…">` markup and the original ISO value.
- Add no dependency, database change, API contract change, cookie, geolocation lookup, or network request.
- Preserve all pre-existing working-tree edits. In particular, stage only the local-time hunks from `src/components/api-token-manager.tsx` because that file already contains unrelated user changes.

---

## File Structure

- Create `src/components/local-time.tsx`: the only browser-timezone formatting and hydration boundary.
- Create `src/components/local-time.test.tsx`: timezone conversion, semantic markup, invalid-input, and server-placeholder coverage.
- Create `src/components/api-token-manager-local-time.test.tsx`: token metadata integration without changing the already-dirty token-manager test.
- Modify `src/components/api-token-manager.tsx`: delegate non-empty metadata timestamps to `LocalTime` and remove its UTC formatter.
- Create `src/app/dashboard/tracker/[id]/page.test.tsx`: tracker creation-date and timeline integration coverage.
- Modify `src/app/dashboard/tracker/[id]/page.tsx`: delegate both timestamp variants to `LocalTime`.
- Modify `src/app/jobs/[slug]/page.test.tsx`: require the shared local date component for freshness.
- Modify `src/app/jobs/[slug]/page.tsx`: replace the forced-UTC freshness formatter.
- Create `src/app/dashboard/submissions/page.test.tsx`: require complete creation timestamps in both responsive render branches.
- Modify `src/app/dashboard/submissions/page.tsx`: stop truncating creation instants and use `LocalTime`.

---

### Task 1: Shared Hydration-Safe Local Time Component

**Files:**
- Create: `src/components/local-time.test.tsx`
- Create: `src/components/local-time.tsx`

**Interfaces:**
- Consumes: an ISO timestamp string, `variant: "date" | "dateTime"`, and optional `className`.
- Produces: `LocalTime({ value, variant, className }): ReactElement` and `formatLocalTime(value, variant): string`.

- [ ] **Step 1: Write the failing component tests**

Create `src/components/local-time.test.tsx` with controlled `America/Chicago` process timezone coverage:

```tsx
import { render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { LocalTime, formatLocalTime } from "@/components/local-time";

const originalTimeZone = process.env.TZ;

beforeAll(() => {
  process.env.TZ = "America/Chicago";
});

afterAll(() => {
  if (originalTimeZone === undefined) delete process.env.TZ;
  else process.env.TZ = originalTimeZone;
});

describe("LocalTime", () => {
  it("formats a full instant in the browser timezone with its short zone", () => {
    render(<LocalTime value="2026-07-15T00:30:00.000Z" variant="dateTime" />);

    const time = screen.getByText("Jul 14, 2026, 7:30 PM CDT");
    expect(time).toHaveAttribute("datetime", "2026-07-15T00:30:00.000Z");
  });

  it("uses the local calendar date for date-only presentation", () => {
    expect(formatLocalTime("2026-07-15T00:30:00.000Z", "date")).toBe("Jul 14, 2026");
  });

  it("falls back to the original invalid value", () => {
    expect(formatLocalTime("not-a-timestamp", "dateTime")).toBe("not-a-timestamp");
  });

  it("server-renders a timezone-neutral placeholder", () => {
    const markup = renderToStaticMarkup(
      <LocalTime value="2026-07-15T00:30:00.000Z" variant="dateTime" />,
    );

    expect(markup).toContain("…");
    expect(markup).not.toContain("UTC");
    expect(markup).not.toContain("CDT");
  });
});
```

- [ ] **Step 2: Run the test and verify RED**

Run:

```bash
npx vitest run src/components/local-time.test.tsx
```

Expected: FAIL because `@/components/local-time` does not exist.

- [ ] **Step 3: Implement the minimal shared component**

Create `src/components/local-time.tsx`:

```tsx
"use client";

import { useSyncExternalStore } from "react";

export type LocalTimeVariant = "date" | "dateTime";

const subscribe = () => () => undefined;

export function LocalTime({
  value,
  variant,
  className,
}: {
  value: string;
  variant: LocalTimeVariant;
  className?: string;
}) {
  const isClient = useSyncExternalStore(subscribe, () => true, () => false);

  return (
    <time dateTime={value} className={className}>
      {isClient ? formatLocalTime(value, variant) : "…"}
    </time>
  );
}

export function formatLocalTime(value: string, variant: LocalTimeVariant): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  const options: Intl.DateTimeFormatOptions = {
    year: "numeric",
    month: "short",
    day: "numeric",
    ...(variant === "dateTime"
      ? { hour: "numeric", minute: "2-digit", timeZoneName: "short" }
      : {}),
  };

  return new Intl.DateTimeFormat("en-US", options).format(date);
}
```

- [ ] **Step 4: Run focused tests and verify GREEN**

Run:

```bash
npx vitest run src/components/local-time.test.tsx
```

Expected: 4 tests pass with no warnings.

- [ ] **Step 5: Run lint and type checking for the new interface**

Run:

```bash
npx eslint src/components/local-time.tsx src/components/local-time.test.tsx
npm run typecheck
```

Expected: both commands exit 0.

- [ ] **Step 6: Commit the independently tested component**

```bash
git add src/components/local-time.tsx src/components/local-time.test.tsx
git diff --cached --check
git commit -m "feat: add local time display component"
```

### Task 2: Token Metadata And Tracker Timeline Integration

**Files:**
- Create: `src/components/api-token-manager-local-time.test.tsx`
- Modify: `src/components/api-token-manager.tsx`
- Create: `src/app/dashboard/tracker/[id]/page.test.tsx`
- Modify: `src/app/dashboard/tracker/[id]/page.tsx`

**Interfaces:**
- Consumes: `LocalTime` from Task 1 with complete ISO strings.
- Produces: token metadata using `variant="dateTime"`; tracker creation using `variant="date"`; tracker events using `variant="dateTime"` and their existing text class.

- [ ] **Step 1: Write failing token integration coverage**

Create `src/components/api-token-manager-local-time.test.tsx`. Mock `LocalTime` as a semantic spy, render a token with all four metadata timestamps populated, and assert each `<time>` has `data-variant="dateTime"` and its complete ISO `datetime` value:

```tsx
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ApiTokenManager, type ApiTokenSummary } from "@/components/api-token-manager";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/local-time", () => ({
  LocalTime: ({ value, variant }: { value: string; variant: string }) => (
    <time dateTime={value} data-variant={variant}>{value}</time>
  ),
}));

it("renders every populated token timestamp through local date-time presentation", () => {
  const token: ApiTokenSummary = {
    id: "token-1",
    name: "Automation",
    tokenPrefix: "isjobs_pat_abcd1234",
    scopes: ["tracker:read"],
    createdAt: "2026-07-15T00:30:00.000Z",
    expiresAt: "2099-07-15T00:30:00.000Z",
    lastUsedAt: "2026-07-15T00:45:00.000Z",
    revokedAt: "2026-07-15T01:00:00.000Z",
  };
  const { container } = render(<ApiTokenManager initialTokens={[token]} />);

  for (const value of [token.createdAt, token.expiresAt, token.lastUsedAt, token.revokedAt]) {
    expect(container.querySelector(`time[datetime="${value}"]`)).toHaveAttribute(
      "data-variant",
      "dateTime",
    );
  }
});
```

- [ ] **Step 2: Write failing tracker integration coverage**

Create `src/app/dashboard/tracker/[id]/page.test.tsx`. Mock authentication, queries, the update form, and `LocalTime`; render one application and one event. Require the complete `createdAt` value with `date`, and the complete `occurredAt` value with `dateTime`:

```tsx
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import TrackerDetailPage from "@/app/dashboard/tracker/[id]/page";

const application = {
  id: "application-1", userId: "user-1", jobId: null,
  externalTitle: "Faculty role", externalOrganization: "Example University",
  externalUrl: "", status: "interested", priority: "medium",
  deadline: "2026-10-01", notes: "", job: null,
  createdAt: "2026-07-15T00:30:00.000Z", updatedAt: "2026-07-15T00:30:00.000Z",
};
const event = {
  id: "event-1", applicationId: application.id, userId: "user-1",
  eventType: "note", body: "Followed up", occurredAt: "2026-07-15T00:45:00.000Z",
};

vi.mock("next/navigation", () => ({ notFound: vi.fn() }));
vi.mock("@/components/application-status-form", () => ({ ApplicationStatusForm: () => null }));
vi.mock("@/components/local-time", () => ({
  LocalTime: ({ value, variant }: { value: string; variant: string }) => (
    <time dateTime={value} data-testid={`local-${value}`} data-variant={variant}>{value}</time>
  ),
}));
vi.mock("@/lib/auth", () => ({ requirePageUser: vi.fn(async () => ({ id: "user-1" })) }));
vi.mock("@/lib/db/queries", () => ({
  getApplicationForUser: vi.fn(async () => application),
  listApplicationEvents: vi.fn(async () => [event]),
}));

describe("TrackerDetailPage local timestamps", () => {
  it("uses the full creation instant and local date-time timeline presentation", async () => {
    const { getByTestId } = render(
      await TrackerDetailPage({ params: Promise.resolve({ id: application.id }) }),
    );

    expect(getByTestId(`local-${application.createdAt}`)).toHaveAttribute("data-variant", "date");
    expect(getByTestId(`local-${event.occurredAt}`)).toHaveAttribute("data-variant", "dateTime");
  });
});
```

- [ ] **Step 3: Run both integration tests and verify RED**

Run:

```bash
npx vitest run src/components/api-token-manager-local-time.test.tsx 'src/app/dashboard/tracker/[id]/page.test.tsx'
```

Expected: FAIL because both surfaces still use their local formatter or a truncated date rather than the mocked shared component.

- [ ] **Step 4: Integrate token metadata minimally**

In `src/components/api-token-manager.tsx`, import `LocalTime`, replace the populated `TokenMetadata` branch with:

```tsx
<LocalTime value={value} variant="dateTime" />
```

Delete the private `formatTimestamp` function, including its `timeZone: "UTC"` option. Preserve `tokenStatus` and every unrelated scope/UI edit already present in the file.

- [ ] **Step 5: Integrate tracker creation and event timestamps minimally**

In `src/app/dashboard/tracker/[id]/page.tsx`, import `LocalTime` and `ReactNode`. Pass the complete timestamp into the creation detail:

```tsx
<Detail label="Created" value={<LocalTime value={application.createdAt} variant="date" />} />
```

Replace the event's formatter and wrapper with:

```tsx
<LocalTime
  value={event.occurredAt}
  variant="dateTime"
  className="mt-0.5 block text-xs text-muted-foreground"
/>
```

Change `Detail`'s `value` type from `string` to `ReactNode`.

- [ ] **Step 6: Run focused integration and existing regression tests**

Run:

```bash
npx vitest run src/components/local-time.test.tsx src/components/api-token-manager-local-time.test.tsx src/components/api-token-manager.test.tsx 'src/app/dashboard/tracker/[id]/page.test.tsx' src/lib/timeline.test.ts
```

Expected: all tests pass with no warnings.

- [ ] **Step 7: Commit only safely isolated Task 2 changes**

Stage the new tests and tracker files normally. Use patch staging for `src/components/api-token-manager.tsx`, splitting hunks as needed and rejecting every pre-existing scope/API hunk. Inspect the cached diff before committing:

```bash
git add src/components/api-token-manager-local-time.test.tsx 'src/app/dashboard/tracker/[id]/page.test.tsx' 'src/app/dashboard/tracker/[id]/page.tsx'
git add -p src/components/api-token-manager.tsx
git diff --cached --check
git diff --cached -- src/components/api-token-manager.tsx
git commit -m "fix: localize token and tracker timestamps"
```

Expected cached token-manager diff: one `LocalTime` import, one `TokenMetadata` replacement, and deletion of the private UTC formatter only.

### Task 3: Public Freshness And Submission Creation Dates

**Files:**
- Modify: `src/app/jobs/[slug]/page.test.tsx`
- Modify: `src/app/jobs/[slug]/page.tsx`
- Create: `src/app/dashboard/submissions/page.test.tsx`
- Modify: `src/app/dashboard/submissions/page.tsx`

**Interfaces:**
- Consumes: `LocalTime` from Task 1.
- Produces: public job freshness and submission creation dates using `variant="date"` with complete ISO values.

- [ ] **Step 1: Update the job detail test to require shared local-date presentation**

In `src/app/jobs/[slug]/page.test.tsx`, mock `LocalTime` as a semantic spy:

```tsx
vi.mock("@/components/local-time", () => ({
  LocalTime: ({ value, variant }: { value: string; variant: string }) => (
    <time dateTime={value} data-testid="job-updated-at" data-variant={variant}>{value}</time>
  ),
}));
```

Replace the hard-coded `Jul 9, 2026` assertion with:

```tsx
const updatedAt = screen.getByTestId("job-updated-at");
expect(updatedAt).toHaveAttribute("datetime", job.updatedAt);
expect(updatedAt).toHaveAttribute("data-variant", "date");
expect(updatedAt.parentElement).toHaveTextContent(`Updated ${job.updatedAt}`);
```

- [ ] **Step 2: Add submission-page coverage for complete timestamps**

Create `src/app/dashboard/submissions/page.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import SubmissionsPage from "@/app/dashboard/submissions/page";

const job = {
  id: "job-1",
  positionName: "Assistant Professor",
  status: "pending",
  deadline: "2026-10-01",
  createdAt: "2026-07-15T00:30:00.000Z",
};

vi.mock("@/components/local-time", () => ({
  LocalTime: ({ value, variant }: { value: string; variant: string }) => (
    <time dateTime={value} data-testid="submission-created-at" data-variant={variant}>
      {value}
    </time>
  ),
}));
vi.mock("@/lib/auth", () => ({
  requirePageUser: vi.fn(async () => ({ id: "user-1" })),
}));
vi.mock("@/lib/db/queries", () => ({
  listSubmittedJobsForUser: vi.fn(async () => [job]),
}));

describe("SubmissionsPage local timestamps", () => {
  it("passes the complete creation instant to both responsive date displays", async () => {
    render(await SubmissionsPage());

    const createdTimes = screen.getAllByTestId("submission-created-at");
    expect(createdTimes).toHaveLength(2);
    for (const time of createdTimes) {
      expect(time).toHaveAttribute("datetime", job.createdAt);
      expect(time).toHaveAttribute("data-variant", "date");
    }
  });
});
```

- [ ] **Step 3: Run both page tests and verify RED**

Run:

```bash
npx vitest run 'src/app/jobs/[slug]/page.test.tsx' src/app/dashboard/submissions/page.test.tsx
```

Expected: FAIL because job freshness still uses its forced-UTC function and submissions still call `formatDate(job.createdAt.slice(0, 10))`.

- [ ] **Step 4: Replace the public job freshness formatter**

In `src/app/jobs/[slug]/page.tsx`, import `LocalTime` and replace:

```tsx
<time dateTime={job.updatedAt}>{formatTimestamp(job.updatedAt)}</time>
```

with:

```tsx
<LocalTime value={job.updatedAt} variant="date" />
```

Delete the page-local `formatTimestamp` function and its forced UTC option.

- [ ] **Step 5: Replace submission creation-date truncation**

In both mobile and desktop branches of `src/app/dashboard/submissions/page.tsx`, replace the creation display with:

```tsx
<LocalTime value={job.createdAt} variant="date" />
```

Import `LocalTime`; keep deadline calls to `formatDate(job.deadline)` unchanged.

- [ ] **Step 6: Run focused page and component regressions**

Run:

```bash
npx vitest run 'src/app/jobs/[slug]/page.test.tsx' src/app/dashboard/submissions/page.test.tsx src/components/local-time.test.tsx
```

Expected: all tests pass.

- [ ] **Step 7: Commit Task 3**

```bash
git add 'src/app/jobs/[slug]/page.tsx' 'src/app/jobs/[slug]/page.test.tsx' src/app/dashboard/submissions/page.tsx src/app/dashboard/submissions/page.test.tsx
git diff --cached --check
git commit -m "fix: localize timestamp-derived dates"
```

### Task 4: Complete Timestamp Audit And Release Verification

**Files:**
- Verify only; modify a previously listed file only if a check exposes a local-time regression.

**Interfaces:**
- Consumes: all integrations from Tasks 1–3.
- Produces: evidence that every current user-facing instant is localized and all repository gates remain green.

- [ ] **Step 1: Audit for remaining forced UTC or server-local timestamp presentation**

Run:

```bash
rg -n --glob '*.tsx' "timeZone:\\s*['\\\"]UTC|toLocaleString\\(|createdAt\\.slice\\(0,\\s*10\\)|formatTimestamp" src
```

Expected: no user-facing timestamp formatter, forced UTC setting, or timestamp truncation remains. Investigate any match; deadline-only `formatDate` calls are valid and stay unchanged.

- [ ] **Step 2: Run all focused timezone and affected-surface tests**

Run:

```bash
npx vitest run src/components/local-time.test.tsx src/components/api-token-manager-local-time.test.tsx src/components/api-token-manager.test.tsx 'src/app/dashboard/tracker/[id]/page.test.tsx' 'src/app/jobs/[slug]/page.test.tsx' src/app/dashboard/submissions/page.test.tsx
```

Expected: all tests pass with zero failures and no React warnings.

- [ ] **Step 3: Run repository lint and TypeScript gates**

Run:

```bash
npm run lint
npm run typecheck
```

Expected: both commands exit 0.

- [ ] **Step 4: Run the complete test suite**

Run:

```bash
npm test
```

Expected: all Vitest files and tests pass.

- [ ] **Step 5: Run a production build**

Run:

```bash
npm run build
```

Expected: Next.js production compilation and static analysis exit 0.

- [ ] **Step 6: Inspect final scope and working-tree preservation**

Run:

```bash
git status --short
git log -4 --oneline --decorate
git show --stat --oneline HEAD
```

Expected: local-time commits contain only the files and staged hunks in this plan; all unrelated pre-existing working-tree changes remain present and unmodified.
