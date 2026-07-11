# Public Job Discovery UX Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the confirmed navigation, filtering, result-state, semantic, copy, and control-contrast issues in the public job-discovery journey.

**Architecture:** Keep the committed server pagination and URL model. Select Next's replacement scroll handler, turn filters into one native GET form, derive result messaging from existing pagination totals, render one contextual empty state, and apply bounded semantic/copy/token fixes. Add a reusable Playwright-core browser verification script alongside unit/component coverage.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript 5.9, Tailwind CSS 3, Vitest 4, Testing Library, Playwright Core 1.59.

## Global Constraints

- Preserve the committed 50-job server pagination, page URLs, complete JSON/CSV exports, and out-of-range not-found behavior.
- Do not add database queries, server actions, dependencies, migrations, or new product routes.
- Set `experimental.appNewScrollHandler: true`; do not add `window.scrollTo`, native-anchor fallbacks, or route-specific scroll hacks.
- Filter submission is one native GET form containing `q`, repeated `type`, and repeated `region`; it must omit `page`.
- Applied-filter chips/counts describe URL state, not unsaved form selections.
- Use the exact result-summary and empty-state copy from the approved spec.
- Keep `--border` unchanged; set light `--input` to `214 18% 58%` and dark `--input` to `218 12% 44%`.
- Preserve the existing visual system, authentication return path, saved filters, and tracker behavior.
- Follow red-green-refactor for every production change and commit each completed task independently.

---

### Task 1: Navigation Scroll And Labels

**Files:**
- Create: `next.config.test.ts`
- Create: `scripts/verify-public-ux.mjs`
- Modify: `next.config.ts:24-34`
- Modify: `package.json:8-25`
- Modify: `src/components/site-header.tsx:28-43`
- Modify: `src/components/mobile-site-menu.tsx:65-71`
- Modify: `src/components/site-header.test.tsx:18-95`

**Interfaces:**
- Produces: `npm run verify:ux`, which requires `BROWSER_EXECUTABLE_PATH` and accepts `NEXT_PUBLIC_APP_URL`.
- Produces: app-wide replacement scroll behavior through `nextConfig.experimental.appNewScrollHandler`.
- Preserves: `ActiveLink` routing, `aria-current`, Radix dialog focus containment, and all hrefs.

- [ ] **Step 1: Add failing configuration and navigation tests**

Create `next.config.test.ts`:

```ts
import { describe, expect, it } from "vitest";

import nextConfig from "./next.config";

describe("Next configuration", () => {
  it("uses the replacement App Router scroll handler", () => {
    expect(nextConfig.experimental?.appNewScrollHandler).toBe(true);
  });
});
```

Update `src/components/site-header.test.tsx` assertions from `Past Seasons` to `Seasons`, and add this behavior to the mobile-menu test after the initial focus assertion:

```tsx
const seasonLink = within(menu).getByRole("link", { name: "2025 Jobs" });
fireEvent.click(seasonLink);
expect(screen.queryByRole("dialog", { name: "Site menu" })).not.toBeInTheDocument();
```

Keep the existing explicit-close test as a separate reopen/close assertion so trigger-focus restoration remains covered.

- [ ] **Step 2: Run unit tests and verify RED**

Run:

```bash
npm test -- next.config.test.ts src/components/site-header.test.tsx
```

Expected: FAIL because `appNewScrollHandler` is absent and the rendered label is still `Past Seasons`.

- [ ] **Step 3: Add the failing real-browser regression**

Add `verify:ux` to `package.json`:

```json
"verify:ux": "node scripts/verify-public-ux.mjs"
```

Create `scripts/verify-public-ux.mjs` with this navigation-only implementation:

```js
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";

import { chromium } from "playwright-core";

const appUrl = new URL(process.env.NEXT_PUBLIC_APP_URL || "http://127.0.0.1:3100");
const browserExecutablePath = process.env.BROWSER_EXECUTABLE_PATH || "";
const allowedHosts = new Set(["127.0.0.1", "localhost", "::1"]);
assert.ok(allowedHosts.has(appUrl.hostname), "UX verification only runs against loopback URLs");
assert.ok(browserExecutablePath, "BROWSER_EXECUTABLE_PATH is required");

const outputDir = path.resolve("tmp/public-ux-verification");
await mkdir(outputDir, { recursive: true });
const browser = await chromium.launch({ executablePath: browserExecutablePath, headless: true });

try {
  await verifyMobileNavigation();
  await verifyDesktopNavigationAndHistory();
  await verifyHashNavigation();
  console.log(`Public UX verification passed; screenshots saved in ${outputDir}`);
} finally {
  await browser.close();
}

async function verifyMobileNavigation() {
  const context = await browser.newContext({ viewport: { width: 430, height: 932 } });
  const page = await context.newPage();
  await visit(page, "/");
  const seasonHref = await page.getByRole("link", { name: /Browse current season/i }).getAttribute("href");
  assert.ok(seasonHref);
  await page.getByRole("button", { name: "Open menu" }).click();
  const dialog = page.getByRole("dialog", { name: "Site menu" });
  const seasonLink = dialog.locator(`a[href="${seasonHref}"]`);
  await Promise.all([page.waitForURL((url) => url.pathname === seasonHref), seasonLink.click()]);
  await settle(page);
  assert.equal(await page.evaluate(() => window.scrollY), 0);
  assert.equal(await dialog.count(), 0);
  assert.equal(await page.locator("body").getAttribute("data-scroll-locked"), null);
  assert.equal(
    await page.evaluate(() => document.activeElement?.closest('[role="dialog"]') !== null),
    false,
  );
  const header = await page.locator("header").boundingBox();
  const main = await page.locator("main").boundingBox();
  assert.ok(header && Math.abs(header.y) < 1);
  assert.ok(main && main.y >= header.height - 1);
  await page.screenshot({ path: path.join(outputDir, "mobile-season.png"), animations: "disabled" });
  await context.close();
}

async function verifyDesktopNavigationAndHistory() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  await visit(page, "/");
  await page.evaluate(() => window.scrollTo(0, 240));
  const previousScrollY = await page.evaluate(() => window.scrollY);
  const viewAll = page.getByRole("link", { name: "View all" });
  const seasonHref = await viewAll.getAttribute("href");
  assert.ok(seasonHref);
  await Promise.all([page.waitForURL((url) => url.pathname === seasonHref), viewAll.click()]);
  await settle(page);
  assert.equal(await page.evaluate(() => window.scrollY), 0);
  await page.screenshot({ path: path.join(outputDir, "desktop-season.png"), animations: "disabled" });
  await page.goBack({ waitUntil: "networkidle" });
  await settle(page);
  assert.ok(Math.abs((await page.evaluate(() => window.scrollY)) - previousScrollY) <= 1);
  await context.close();
}

async function verifyHashNavigation() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  await visit(page, "/");
  const seasonHref = await page.getByRole("link", { name: "View all" }).getAttribute("href");
  assert.ok(seasonHref);
  await visit(page, seasonHref);
  const jobHref = await page.locator('main a[href^="/jobs/"]').first().getAttribute("href");
  assert.ok(jobHref);
  await visit(page, jobHref);
  await Promise.all([
    page.waitForURL((url) => url.pathname === seasonHref && url.hash === "#maintainers"),
    page.getByRole("link", { name: /season maintainers/i }).click(),
  ]);
  await settle(page);
  const target = await page.locator("#maintainers").boundingBox();
  assert.ok(target && target.y >= 57, "Hash target must remain below the header");
  await context.close();
}

async function visit(page, pathname) {
  await page.goto(new URL(pathname, appUrl).toString(), { waitUntil: "networkidle" });
  await settle(page);
}

async function settle(page) {
  await page.waitForLoadState("networkidle");
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => resolve()));
    await new Promise((resolve) => requestAnimationFrame(() => resolve()));
  });
}
```

Start the sample-data server:

```bash
env DATABASE_URL= npm run dev -- --hostname 127.0.0.1 --port 3100
```

In another shell run:

```bash
BROWSER_EXECUTABLE_PATH=/home/ubuntu/.cache/ms-playwright/chromium_headless_shell-1208/chrome-linux/headless_shell NEXT_PUBLIC_APP_URL=http://127.0.0.1:3100 npm run verify:ux
```

Expected: FAIL because mobile/desktop destination navigation reports `scrollY=57` instead of `0`.

- [ ] **Step 4: Implement the minimal navigation changes**

Add the experimental config without changing headers:

```ts
const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    appNewScrollHandler: true,
  },
  async headers() {
    // existing return value unchanged
  },
};
```

Change both desktop and mobile navigation text from `Past Seasons` to `Seasons`. Do not change hrefs or `exact` behavior.

- [ ] **Step 5: Verify unit and browser GREEN**

Run:

```bash
npm test -- next.config.test.ts src/components/site-header.test.tsx
BROWSER_EXECUTABLE_PATH=/home/ubuntu/.cache/ms-playwright/chromium_headless_shell-1208/chrome-linux/headless_shell NEXT_PUBLIC_APP_URL=http://127.0.0.1:3100 npm run verify:ux
```

Expected: both commands PASS; the browser script saves `mobile-season.png` and restores the prior desktop scroll position after Back.

- [ ] **Step 6: Commit**

```bash
git add next.config.ts next.config.test.ts package.json scripts/verify-public-ux.mjs src/components/site-header.tsx src/components/mobile-site-menu.tsx src/components/site-header.test.tsx
git commit -m "fix: stabilize public navigation"
```

---

### Task 2: Progressive-Enhancement Filter Form

**Files:**
- Modify: `src/components/job-filters.test.tsx`
- Modify: `src/components/job-filters.tsx`
- Modify: `scripts/verify-public-ux.mjs`

**Interfaces:**
- Consumes: `basePath`, normalized `q`, `types`, and `regions` props.
- Produces: one native `<form method="get" action={basePath}>` containing `q`, repeated `type`, and repeated `region` controls.
- Preserves: disclosure state, applied-filter chips/count, saved-filter actions, and sign-in-to-save link.

- [ ] **Step 1: Write failing component tests**

Hoist a router spy in `job-filters.test.tsx`:

```ts
const navigation = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: navigation.push }),
}));
```

Add this test:

```tsx
it("stages search and checkbox filters in one GET form without navigating", () => {
  render(
    <JobFilters
      basePath="/seasons/2025"
      q="systems"
      types={["Assistant Professor"]}
      regions={["Europe"]}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: /Filters/ }));
  const checkbox = screen.getByRole("checkbox", { name: "Associate Professor" });
  checkbox.focus();
  fireEvent.click(checkbox);
  expect(checkbox).toHaveFocus();
  expect(navigation.push).not.toHaveBeenCalled();

  const form = screen.getByRole("searchbox", { name: "Search jobs" }).closest("form");
  expect(form).toHaveAttribute("method", "get");
  expect(form).toHaveAttribute("action", "/seasons/2025");
  expect(form?.querySelector('[name="page"]')).not.toBeInTheDocument();
  const data = new FormData(form!);
  expect(data.get("q")).toBe("systems");
  expect(data.getAll("type")).toEqual(["Assistant Professor", "Associate Professor"]);
  expect(data.getAll("region")).toEqual(["Europe"]);
  expect(screen.getByRole("button", { name: "Show results" })).toBeInTheDocument();
});
```

- [ ] **Step 2: Run the focused test and verify RED**

Run:

```bash
npm test -- src/components/job-filters.test.tsx
```

Expected: FAIL because checkbox clicks call `router.push`, focus is lost after prop-key remount behavior, and there is no `Show results` button.

- [ ] **Step 3: Extend browser verification and verify RED**

Add `await verifyFilterStaging();` after the navigation checks in `scripts/verify-public-ux.mjs`, then add:

```js
async function verifyFilterStaging() {
  const context = await browser.newContext({ viewport: { width: 430, height: 932 } });
  const page = await context.newPage();
  await visit(page, "/");
  const seasonHref = await page.getByRole("link", { name: /Browse current season/i }).getAttribute("href");
  assert.ok(seasonHref);
  await visit(page, seasonHref);
  await page.getByRole("button", { name: /^Filters/ }).click();
  const checkbox = page.getByRole("checkbox", { name: "Assistant Professor" });
  await checkbox.focus();
  const urlBefore = page.url();
  await checkbox.click();
  assert.equal(page.url(), urlBefore);
  assert.equal(await checkbox.evaluate((element) => document.activeElement === element), true);
  await page.screenshot({ path: path.join(outputDir, "mobile-filters.png"), animations: "disabled" });
  await page.getByRole("searchbox", { name: "Search jobs" }).fill("zzzz-unmatched");
  await Promise.all([
    page.waitForURL((url) => url.searchParams.get("q") === "zzzz-unmatched"),
    page.getByRole("button", { name: "Show results" }).click(),
  ]);
  assert.equal(new URL(page.url()).searchParams.has("page"), false);
  await context.close();
}
```

Run `npm run verify:ux` with the Task 1 command.

Expected: FAIL because the current checkbox changes the URL immediately and `Show results` does not exist.

- [ ] **Step 4: Implement one native GET form**

Remove `useRouter`, `JobType`, `Region`, `applyFilters`, `toggleType`, `toggleRegion`, and local checkbox state from `job-filters.tsx`. Keep `useState` only for the disclosure.

Replace the expanded-panel contents with:

```tsx
<div id="job-filter-panel" hidden={!open} className="border-t">
  <form action={basePath} method="get" className="grid gap-3 px-3 py-3">
    <div className="grid gap-2 lg:grid-cols-[1fr_auto] lg:items-start">
      <div className="relative">
        <label htmlFor="job-search" className="sr-only">Search jobs</label>
        <Search className="pointer-events-none absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          id="job-search"
          type="search"
          name="q"
          defaultValue={q}
          placeholder="Search position, university, department..."
          className="pl-8"
        />
      </div>
      <Button type="submit" className="w-full lg:w-auto">Show results</Button>
    </div>
    <div className="grid gap-3 lg:grid-cols-2">
      <FilterGroup title="Types">
        {jobTypes.map((jobType) => (
          <CheckboxOption
            key={jobType}
            name="type"
            value={jobType}
            defaultChecked={filters.types.includes(jobType)}
          />
        ))}
      </FilterGroup>
      <FilterGroup title="Locations">
        {regions.map((jobRegion) => (
          <CheckboxOption
            key={jobRegion}
            name="region"
            value={jobRegion}
            defaultChecked={filters.regions.includes(jobRegion)}
          />
        ))}
      </FilterGroup>
    </div>
  </form>
</div>
```

Use these exact helpers:

```tsx
function FilterGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="rounded-md border bg-background p-3">
      <legend className="px-1 text-xs font-semibold uppercase text-muted-foreground">{title}</legend>
      <div className="mt-1 grid grid-cols-2 gap-2 xl:grid-cols-3">{children}</div>
    </fieldset>
  );
}

function CheckboxOption({
  name,
  value,
  defaultChecked,
}: {
  name: "type" | "region";
  value: string;
  defaultChecked: boolean;
}) {
  return (
    <label className="flex min-h-11 items-center gap-2 text-sm">
      <input
        type="checkbox"
        name={name}
        value={value}
        defaultChecked={defaultChecked}
        className="h-4 w-4 rounded border-input"
      />
      <span>{value}</span>
    </label>
  );
}
```

- [ ] **Step 5: Verify component and browser GREEN**

Run:

```bash
npm test -- src/components/job-filters.test.tsx
BROWSER_EXECUTABLE_PATH=/home/ubuntu/.cache/ms-playwright/chromium_headless_shell-1208/chrome-linux/headless_shell NEXT_PUBLIC_APP_URL=http://127.0.0.1:3100 npm run verify:ux
```

Expected: PASS; checkbox focus remains stable before explicit submission and the submitted URL omits `page`.

- [ ] **Step 6: Commit**

```bash
git add src/components/job-filters.tsx src/components/job-filters.test.tsx scripts/verify-public-ux.mjs
git commit -m "fix: stage public job filters"
```

---

### Task 3: Result Summaries, Empty States, And Job Semantics

**Files:**
- Modify: `src/app/seasons/[year]/page.tsx:58-133`
- Modify: `src/app/seasons/[year]/page.test.tsx:88-170`
- Modify: `src/app/page.tsx:70-86`
- Modify: `src/app/page.test.tsx:7-47`
- Modify: `src/components/job-table.tsx:19-229`
- Modify: `src/components/job-table.test.tsx:73-113`
- Modify: `scripts/verify-public-ux.mjs`

**Interfaces:**
- Produces: `export type JobTableEmptyState = { title: string; guidance?: string; action?: { label: string; href: string } }`.
- Extends: `JobTable` props with `caption?: string` and `emptyState?: JobTableEmptyState`.
- Consumes: committed `jobs`, `totalCount`, `page`, `publicJobsPageSize`, and normalized filters.

- [ ] **Step 1: Write failing `JobTable` and home-page tests**

Add tests that assert:

```tsx
render(
  <JobTable
    jobs={[]}
    caption="2026 Job Market openings"
    emptyState={{
      title: "No openings match your filters.",
      guidance: "Try removing one or more filters to broaden your search.",
      action: { label: "Clear all filters", href: "/seasons/2026" },
    }}
  />,
);
expect(screen.getAllByText("No openings match your filters.")).toHaveLength(1);
expect(screen.getByRole("link", { name: "Clear all filters" })).toHaveAttribute("href", "/seasons/2026");
expect(screen.queryByTestId("mobile-job-list")).not.toBeInTheDocument();
expect(screen.queryByTestId("desktop-job-table")).not.toBeInTheDocument();
```

For a populated table assert:

```tsx
expect(screen.getByRole("table", { name: "Job openings" })).toBeInTheDocument();
expect(within(screen.getByTestId("mobile-job-card-job_1")).getByRole("heading", {
  level: 3,
  name: "Assistant Professor in Information Systems",
})).toBeInTheDocument();
```

Render an unauthenticated table and assert `Sign in to track` is the link name.

Change the home-page `JobTable` mock to capture props, then assert:

```tsx
expect(screen.getByTestId("job-table")).toHaveAttribute("data-caption", "Recent openings");
expect(screen.getByTestId("job-table")).toHaveAttribute("data-empty-title", "No current-season openings yet.");
```

- [ ] **Step 2: Write failing season-summary tests**

Update the mocked `JobTable` to expose `caption` and `emptyState.title/action.href`. Add four route cases:

```tsx
expect(screen.getByRole("status")).toHaveTextContent(
  "Showing 51–100 of 620 public openings for this season.",
);
expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite");
expect(screen.getByRole("status")).toHaveAttribute("aria-atomic", "true");
```

Filtered non-empty expected copy:

```text
Showing 1–50 of 124 openings matching your filters.
```

Unfiltered empty expected copy:

```text
No public openings for this season.
```

Filtered empty expected copy and props:

```text
No openings match your filters.
Clear all filters → /seasons/2026
```

- [ ] **Step 3: Run focused tests and verify RED**

Run:

```bash
npm test -- src/components/job-table.test.tsx src/app/page.test.tsx 'src/app/seasons/[year]/page.test.tsx'
```

Expected: FAIL because the new props, summary variants, status semantics, heading/caption semantics, and single empty state do not exist.

- [ ] **Step 4: Extend browser empty-state regression and verify RED**

After filter submission in `verifyFilterStaging`, add:

```js
const status = page.getByRole("status");
await status.waitFor({ state: "visible" });
assert.equal((await status.textContent())?.trim(), "No openings match your filters.");
const clearFilters = page.getByRole("link", { name: "Clear all filters" });
assert.equal(await clearFilters.getAttribute("href"), seasonHref);
await page.screenshot({ path: path.join(outputDir, "mobile-empty-results.png"), animations: "disabled" });
```

Run `npm run verify:ux` with the established command.

Expected: FAIL because the current summary says `0 public openings for this season.` and no prominent clear action exists.

- [ ] **Step 5: Implement `JobTable` interfaces and semantics**

Add:

```ts
export type JobTableEmptyState = {
  title: string;
  guidance?: string;
  action?: { label: string; href: string };
};
```

Extend props and defaults:

```ts
type JobTableProps = {
  jobs: PublicJobRecord[];
  currentUser?: PublicUser;
  trackedApplications?: Array<{ jobId: string; applicationId: string }>;
  showTrackerAction?: boolean;
  caption?: string;
  emptyState?: JobTableEmptyState;
};

export function JobTable({
  jobs,
  currentUser,
  trackedApplications = [],
  showTrackerAction = true,
  caption = "Job openings",
  emptyState = { title: "No jobs available." },
}: JobTableProps) {
```

Before the populated-table return, add one early empty return:

```tsx
if (jobs.length === 0) {
  return (
    <div className="rounded-md border bg-card px-4 py-10 text-center">
      <h2 className="text-base font-semibold">{emptyState.title}</h2>
      {emptyState.guidance ? (
        <p className="mt-1 text-sm text-muted-foreground">{emptyState.guidance}</p>
      ) : null}
      {emptyState.action ? (
        <Button asChild variant="outline" size="sm" className="mt-4">
          <Link href={emptyState.action.href}>{emptyState.action.label}</Link>
        </Button>
      ) : null}
    </div>
  );
}
```

Remove both existing empty branches. Wrap each mobile title link in `<h3>`. Add this as the first child of `<Table>`:

```tsx
<caption className="sr-only">{caption}</caption>
```

Change the unauthenticated tracker text to `Sign in to track`.

- [ ] **Step 6: Implement contextual route props and summary**

In the season route derive:

```ts
const hasActiveFilters = Boolean(filters.q || filters.types.length || filters.regions.length);
const resultSummary = jobs.length === 0
  ? hasActiveFilters
    ? "No openings match your filters."
    : "No public openings for this season."
  : hasActiveFilters
    ? `Showing ${firstResult}–${lastResult} of ${totalCount} openings matching your filters.`
    : `Showing ${firstResult}–${lastResult} of ${totalCount} public openings for this season.`;

const emptyState = hasActiveFilters
  ? {
      title: "No openings match your filters.",
      guidance: "Try removing one or more filters to broaden your search.",
      action: { label: "Clear all filters", href: basePath },
    }
  : { title: "No public openings for this season." };
```

Render:

```tsx
<p
  role="status"
  aria-live="polite"
  aria-atomic="true"
  className="mt-1 text-sm text-muted-foreground"
>
  {resultSummary}
</p>
```

Pass `caption={`${season.name} openings`}` and `emptyState` to `JobTable`.

On the home page pass:

```tsx
caption="Recent openings"
emptyState={{ title: "No current-season openings yet." }}
```

- [ ] **Step 7: Verify focused tests and browser GREEN**

Run:

```bash
npm test -- src/components/job-table.test.tsx src/app/page.test.tsx 'src/app/seasons/[year]/page.test.tsx'
BROWSER_EXECUTABLE_PATH=/home/ubuntu/.cache/ms-playwright/chromium_headless_shell-1208/chrome-linux/headless_shell NEXT_PUBLIC_APP_URL=http://127.0.0.1:3100 npm run verify:ux
```

Expected: PASS; only one empty state renders and the browser script finds the live status and clear action.

- [ ] **Step 8: Commit**

```bash
git add src/components/job-table.tsx src/components/job-table.test.tsx src/app/page.tsx src/app/page.test.tsx 'src/app/seasons/[year]/page.tsx' 'src/app/seasons/[year]/page.test.tsx' scripts/verify-public-ux.mjs
git commit -m "fix: clarify public job results"
```

---

### Task 4: Contrast, External-Link Disclosure, And Sign-In Copy

**Files:**
- Create: `src/app/globals.test.ts`
- Create: `src/app/sign-in/page.test.tsx`
- Modify: `src/app/globals.css:21-44`
- Modify: `src/app/jobs/[slug]/page.tsx:62-96`
- Modify: `src/app/jobs/[slug]/page.test.tsx:44-69`
- Modify: `src/app/sign-in/page.tsx:17-25`

**Interfaces:**
- Produces: input-border contrast of at least 3:1 against light/dark page and card surfaces.
- Preserves: visible external-link labels, hrefs, target behavior, `rel="noreferrer"`, auth actions, and `returnTo`.

- [ ] **Step 1: Write failing external-link and sign-in tests**

Update the job-detail test:

```tsx
expect(screen.getByRole("link", { name: /Open posting \(opens in a new tab\)/i })).toHaveAttribute(
  "href",
  job.url,
);
expect(screen.getByRole("link", { name: /Original posting \(opens in a new tab\)/i })).toHaveAttribute(
  "href",
  job.url,
);
```

Create `src/app/sign-in/page.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import SignInPage from "@/app/sign-in/page";

vi.mock("@/components/auth-form", () => ({
  AuthForm: ({ returnTo }: { returnTo: string }) => <div data-testid="auth-form" data-return-to={returnTo} />,
}));

describe("SignInPage", () => {
  it("reassures users about their private tracker and return path", async () => {
    render(
      await SignInPage({
        searchParams: Promise.resolve({ returnTo: "/jobs/example" }),
      }),
    );
    expect(screen.getByText(
      "Sign in to save jobs and manage your private application tracker. You’ll return to the page you were viewing.",
    )).toBeInTheDocument();
    expect(screen.getByTestId("auth-form")).toHaveAttribute("data-return-to", "/jobs/example");
  });
});
```

- [ ] **Step 2: Write the failing contrast test**

Create `src/app/globals.test.ts`:

```ts
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./globals.css", import.meta.url), "utf8");

describe("global control contrast", () => {
  it("keeps input boundaries at least 3:1 against page and card surfaces", () => {
    const lightInput = token(":root", "input");
    const darkInput = token(".dark", "input");
    const lightBackground = token(":root", "background");
    const lightCard = token(":root", "card");
    const darkBackground = token(".dark", "background");
    const darkCard = token(".dark", "card");

    expect(contrast(lightInput, lightBackground)).toBeGreaterThanOrEqual(3);
    expect(contrast(lightInput, lightCard)).toBeGreaterThanOrEqual(3);
    expect(contrast(darkInput, darkBackground)).toBeGreaterThanOrEqual(3);
    expect(contrast(darkInput, darkCard)).toBeGreaterThanOrEqual(3);
  });
});

function token(scope: ":root" | ".dark", name: string): [number, number, number] {
  const block = css.match(new RegExp(`\\${scope}\\s*\\{([\\s\\S]*?)\\}`))?.[1];
  const value = block?.match(new RegExp(`--${name}:\\s*(\\d+(?:\\.\\d+)?)\\s+(\\d+(?:\\.\\d+)?)%\\s+(\\d+(?:\\.\\d+)?)%`));
  if (!value) throw new Error(`Missing --${name} in ${scope}`);
  return [Number(value[1]), Number(value[2]), Number(value[3])];
}

function contrast(a: [number, number, number], b: [number, number, number]): number {
  const first = luminance(hslToRgb(...a));
  const second = luminance(hslToRgb(...b));
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const saturation = s / 100;
  const lightness = l / 100;
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const x = chroma * (1 - Math.abs((h / 60) % 2 - 1));
  const offset = lightness - chroma / 2;
  const [r, g, b] = h < 60 ? [chroma, x, 0]
    : h < 120 ? [x, chroma, 0]
      : h < 180 ? [0, chroma, x]
        : h < 240 ? [0, x, chroma]
          : h < 300 ? [x, 0, chroma]
            : [chroma, 0, x];
  return [r + offset, g + offset, b + offset];
}

function luminance(rgb: [number, number, number]): number {
  const [r, g, b] = rgb.map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
```

- [ ] **Step 3: Run focused tests and verify RED**

Run:

```bash
npm test -- src/app/globals.test.ts 'src/app/jobs/[slug]/page.test.tsx' src/app/sign-in/page.test.tsx
```

Expected: FAIL because input contrast is below 3:1, external accessible names omit the disclosure, and sign-in copy differs.

- [ ] **Step 4: Implement the minimal presentation changes**

In `globals.css` change only:

```css
:root {
  --input: 214 18% 58%;
}

.dark {
  --input: 218 12% 44%;
}
```

Inside both job-detail external links add, after the visible label:

```tsx
<span className="sr-only"> (opens in a new tab)</span>
```

Keep the external-link icon on `Open posting` and do not add visible disclosure text.

Replace the sign-in introduction with:

```tsx
<p className="mt-1 text-sm text-muted-foreground">
  Sign in to save jobs and manage your private application tracker. You’ll return to the page you were viewing.
</p>
```

- [ ] **Step 5: Verify focused tests GREEN**

Run:

```bash
npm test -- src/app/globals.test.ts 'src/app/jobs/[slug]/page.test.tsx' src/app/sign-in/page.test.tsx
```

Expected: PASS; computed contrast is at least 3:1 for all four surface comparisons.

- [ ] **Step 6: Commit**

```bash
git add src/app/globals.css src/app/globals.test.ts 'src/app/jobs/[slug]/page.tsx' 'src/app/jobs/[slug]/page.test.tsx' src/app/sign-in/page.tsx src/app/sign-in/page.test.tsx
git commit -m "fix: improve public flow accessibility"
```

---

### Task 5: Full Verification And Visual Acceptance

**Files:**
- Verify: all files changed in Tasks 1–4
- Output only: `tmp/public-ux-verification/*.png`

**Interfaces:**
- Consumes: `npm run verify:ux` from Task 1.
- Produces: fresh test/build/browser evidence; no production code unless a verified failure requires a fix.

- [ ] **Step 1: Run formatting and repository integrity checks**

Run:

```bash
git diff --check
npm run lint
npm run typecheck
```

Expected: every command exits 0 with no errors.

- [ ] **Step 2: Run the complete unit/component suite**

Run:

```bash
npm test
```

Expected: Vitest reports zero failed test files and zero failed tests.

- [ ] **Step 3: Run the production build**

Run:

```bash
npm run build
```

Expected: Next compiles, type-checks, generates route data, and exits 0.

- [ ] **Step 4: Run the complete browser regression**

Start or reuse the sample-data server:

```bash
env DATABASE_URL= npm run dev -- --hostname 127.0.0.1 --port 3100
```

Run:

```bash
BROWSER_EXECUTABLE_PATH=/home/ubuntu/.cache/ms-playwright/chromium_headless_shell-1208/chrome-linux/headless_shell NEXT_PUBLIC_APP_URL=http://127.0.0.1:3100 npm run verify:ux
```

Expected: PASS with mobile navigation, desktop history, filter focus, page reset, live empty-state, and clear-filter assertions; fresh screenshots exist under `tmp/public-ux-verification/`.

- [ ] **Step 5: Inspect visual output**

Open every PNG in `tmp/public-ux-verification/` and reject any blank, loading, error, cropped, or wrong-state capture. Confirm:

- the mobile season header is visible after drawer navigation;
- expanded mobile filters use two columns and do not overflow horizontally;
- the empty state contains guidance and a visible Clear action;
- input boundaries remain visually compatible with the existing design system.

- [ ] **Step 6: Review final scope and status**

Run:

```bash
git status --short
git log -6 --oneline
```

Expected: only intentional task commits and no unrelated workspace changes. If verification required a fix, commit only that fix with its covering test before handoff.
