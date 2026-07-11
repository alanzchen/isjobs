# Season Loading Performance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reduce initial season loads from 583–620 jobs to 50 URL-addressable results while preserving filters and complete exports.

**Architecture:** Add pure pagination URL helpers and a server-rendered navigation component, add one PostgreSQL window-count page query, then switch only the interactive season route to that query. Existing complete JSON and CSV reads remain unchanged.

**Tech Stack:** Next.js 16 App Router, React 19 Server Components, TypeScript 5.9, Postgres.js, Vitest 4, Testing Library.

## Global Constraints

- Interactive season pages render exactly 50 jobs per page at most.
- Pagination preserves normalized `q`, repeated `type`, and repeated `region` parameters.
- Generated page-1 links omit `page=1`; filter changes continue resetting to page 1.
- JSON and CSV exports remain complete and continue using the existing 1,000-job maximum.
- A requested page greater than 1 with no rows returns the existing not-found experience.
- No client-side pagination state, infinite scrolling, virtualization, caching, or responsive-table redesign.
- Preserve unrelated workspace changes and do not modify migrations or dependencies.

---

### Task 1: Pagination URL Rules and Navigation

**Files:**
- Modify: `src/lib/job-filter-utils.ts`
- Modify: `src/lib/job-filter-utils.test.ts`
- Create: `src/components/job-pagination.tsx`
- Create: `src/components/job-pagination.test.tsx`

**Interfaces:**
- Produces: `normalizeJobPage(value: SearchParamValue): number`
- Produces: `buildJobPageHref(filters: NormalizedJobFilters, page: number, basePath?: string): string`
- Produces: `JobPagination({ basePath, filters, currentPage, totalCount, pageSize }): ReactNode`

- [ ] **Step 1: Add failing URL utility tests**

Extend the imports and add tests covering absent/invalid values, repeated values, page 1, and filter preservation:

```ts
expect(normalizeJobPage(undefined)).toBe(1);
expect(normalizeJobPage(["2", "9"])).toBe(2);
for (const value of ["0", "-1", "1.5", "abc", "9007199254740992"]) {
  expect(normalizeJobPage(value)).toBe(1);
}

expect(buildJobPageHref(filters, 1, "/seasons/2023")).toBe(
  "/seasons/2023?q=ai&type=Assistant+Professor&region=Europe",
);
expect(buildJobPageHref(filters, 3, "/seasons/2023")).toBe(
  "/seasons/2023?q=ai&type=Assistant+Professor&region=Europe&page=3",
);
```

- [ ] **Step 2: Run the URL tests and verify RED**

Run: `npm test -- src/lib/job-filter-utils.test.ts`

Expected: FAIL because `normalizeJobPage` and `buildJobPageHref` are not exported.

- [ ] **Step 3: Implement the pure URL helpers**

Add:

```ts
export function normalizeJobPage(value: SearchParamValue): number {
  const candidate = firstParam(value);
  if (!/^\d+$/.test(candidate)) return 1;
  const page = Number(candidate);
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
}

export function buildJobPageHref(
  filters: NormalizedJobFilters,
  page: number,
  basePath = "/jobs",
): string {
  const filterHref = buildJobFilterHref(filters, basePath);
  if (!Number.isSafeInteger(page) || page <= 1) return filterHref;
  return `${filterHref}${filterHref.includes("?") ? "&" : "?"}page=${page}`;
}
```

- [ ] **Step 4: Run the URL tests and verify GREEN**

Run: `npm test -- src/lib/job-filter-utils.test.ts`

Expected: all URL utility tests pass with pristine output.

- [ ] **Step 5: Add failing pagination component tests**

Create tests that render `JobPagination` with page size 50 and assert:

```tsx
render(
  <JobPagination
    basePath="/seasons/2023"
    filters={{ q: "ai", types: ["Assistant Professor"], regions: ["Europe"] }}
    currentPage={2}
    totalCount={620}
    pageSize={50}
  />,
);

expect(screen.getByRole("navigation", { name: "Job results pages" })).toBeInTheDocument();
expect(screen.getByText("Page 2 of 13")).toBeInTheDocument();
expect(screen.getByRole("link", { name: "Previous" })).toHaveAttribute(
  "href",
  "/seasons/2023?q=ai&type=Assistant+Professor&region=Europe",
);
expect(screen.getByRole("link", { name: "Next" })).toHaveAttribute(
  "href",
  "/seasons/2023?q=ai&type=Assistant+Professor&region=Europe&page=3",
);
```

Also assert a 50-result page renders no navigation, page 1 has no Previous link, and the last page has no Next link.

- [ ] **Step 6: Run the component test and verify RED**

Run: `npm test -- src/components/job-pagination.test.tsx`

Expected: FAIL because the component does not exist.

- [ ] **Step 7: Implement `JobPagination`**

Create a server-compatible component that computes `Math.ceil(totalCount / pageSize)`, returns `null` for one or fewer pages, and renders:

```tsx
<nav aria-label="Job results pages" className="mt-4 flex items-center justify-between gap-3">
  <div>{currentPage > 1 ? <Button asChild variant="outline" size="sm"><Link href={previousHref} rel="prev">Previous</Link></Button> : null}</div>
  <p className="text-sm text-muted-foreground">Page {currentPage} of {totalPages}</p>
  <div>{currentPage < totalPages ? <Button asChild variant="outline" size="sm"><Link href={nextHref} rel="next">Next</Link></Button> : null}</div>
</nav>
```

Use `buildJobPageHref` for both links and guard `pageSize <= 0` by returning `null`.

- [ ] **Step 8: Run focused tests and commit**

Run: `npm test -- src/lib/job-filter-utils.test.ts src/components/job-pagination.test.tsx`

Expected: all focused tests pass.

Commit:

```bash
git add src/lib/job-filter-utils.ts src/lib/job-filter-utils.test.ts src/components/job-pagination.tsx src/components/job-pagination.test.tsx
git commit -m "feat: add season pagination navigation"
```

### Task 2: Paginated Season Query

**Files:**
- Modify: `src/lib/db/queries.ts`
- Modify: `src/lib/db/queries.test.ts`

**Interfaces:**
- Produces: `publicJobsPageSize = 50`
- Produces: `PublishedJobsPage = { jobs: PublicJobRecord[]; totalCount: number }`
- Produces: `listPublishedJobsPageForSeason(seasonSlug, filters, page): Promise<PublishedJobsPage>`
- Consumes: existing `filterPublishedJobs`, `mapJob`, and `toPublicJobRecord`

- [ ] **Step 1: Add a failing database query test**

Queue one mapped row with `total_count: 620`, call page 2 with all filters, then assert:

```ts
await expect(
  listPublishedJobsPageForSeason(
    "2023",
    { q: "information systems", types: ["Assistant Professor"], regions: ["Europe"] },
    2,
  ),
).resolves.toMatchObject({ totalCount: 620, jobs: [{ id: "job_1" }] });

expect(call.query).toContain("count(*) over()");
expect(call.query).toContain("limit");
expect(call.query).toContain("offset");
expect(call.values.slice(-2)).toEqual([50, 50]);
```

Make sample mode selectable in this test module by adding `useSampleData: false` to the hoisted `db` state, returning it from the mocked `shouldUseSampleData`, and resetting it in `beforeEach`. Add this assertion to prove sample mode counts before slicing and performs no SQL:

```ts
db.useSampleData = true;
await expect(
  listPublishedJobsPageForSeason("2026", { regions: ["Europe"] }, 1),
).resolves.toMatchObject({ totalCount: 1, jobs: [{ id: "sample_3" }] });
expect(db.calls).toEqual([]);
```

- [ ] **Step 2: Run the query test and verify RED**

Run: `npm test -- src/lib/db/queries.test.ts`

Expected: FAIL because `listPublishedJobsPageForSeason` is not exported.

- [ ] **Step 3: Implement the paginated query**

Add the public type and constant:

```ts
export const publicJobsPageSize = 50;
export type PublishedJobsPage = { jobs: PublicJobRecord[]; totalCount: number };
```

Implement sample mode by filtering the whole sample set, then slicing the requested 50-row window. Implement database mode with the same joins, predicates, and ordering as `listPublishedJobs`, plus:

```sql
count(*) over()::integer as total_count
limit ${publicJobsPageSize}
offset ${(page - 1) * publicJobsPageSize}
```

Return:

```ts
return {
  jobs: rows.map(mapJob).map(toPublicJobRecord),
  totalCount: Number(rows[0]?.total_count ?? 0),
};
```

The caller supplies a normalized positive page. Do not change `listPublishedJobs` or the export limit.

- [ ] **Step 4: Run focused query and export tests**

Run: `npm test -- src/lib/db/queries.test.ts 'src/app/api/seasons/[year]/jobs/route.test.ts' 'src/app/api/seasons/[year]/jobs.csv/route.test.ts'`

Expected: query tests pass and complete-export assertions remain green.

- [ ] **Step 5: Commit**

```bash
git add src/lib/db/queries.ts src/lib/db/queries.test.ts
git commit -m "feat: query season jobs by page"
```

### Task 3: Season Route Integration and Structural Verification

**Files:**
- Modify: `src/app/seasons/[year]/page.tsx`
- Modify: `src/app/seasons/[year]/page.test.tsx`

**Interfaces:**
- Consumes: `normalizeJobPage`, `listPublishedJobsPageForSeason`, `publicJobsPageSize`, and `JobPagination`
- Preserves: current auth, tracked-application, saved-filter, metadata, and export behavior

- [ ] **Step 1: Rewrite the season-page fixture as a failing pagination test**

Mock `listPublishedJobsPageForSeason` to return `{ jobs: jobs.slice(0, 50), totalCount: 620 }`. Make the mocked `JobTable` expose its job count and the mocked pagination component expose received props. Assert page 2 produces:

```ts
expect(screen.getByText("Showing 51–100 of 620 public openings for this season.")).toBeInTheDocument();
expect(screen.getByTestId("job-table")).toHaveAttribute("data-job-count", "50");
expect(queries.listPublishedJobsPageForSeason).toHaveBeenCalledWith(
  "2026",
  { q: "assistant", types: ["Assistant Professor"], regions: ["North America"] },
  2,
);
```

Add a page-1 zero-result assertion and an out-of-range page assertion that observes the Next not-found error.

- [ ] **Step 2: Run the route test and verify RED**

Run: `npm test -- 'src/app/seasons/[year]/page.test.tsx'`

Expected: FAIL because the route still calls the complete-list query and renders the old summary.

- [ ] **Step 3: Integrate pagination into the route**

Replace the complete-list call with:

```ts
const filters = normalizeJobFilters(rawSearchParams);
const page = normalizeJobPage(rawSearchParams.page);
const [{ jobs, totalCount }, currentUser] = await Promise.all([
  listPublishedJobsPageForSeason(season.slug, filters, page),
  getCurrentUser(),
]);
if (page > 1 && jobs.length === 0) notFound();
```

For non-empty results compute `firstResult = (page - 1) * publicJobsPageSize + 1` and `lastResult = firstResult + jobs.length - 1`. Render `0 public openings for this season.` for zero results and the exact range summary otherwise. Render `JobPagination` below `JobTable` with all five props.

- [ ] **Step 4: Run focused route and pagination tests**

Run: `npm test -- 'src/app/seasons/[year]/page.test.tsx' src/components/job-pagination.test.tsx src/lib/job-filter-utils.test.ts src/lib/db/queries.test.ts`

Expected: all focused tests pass.

- [ ] **Step 5: Run structural performance measurement**

Use Vite SSR plus `renderToStaticMarkup` against the real archived 620-row snapshot, passing only the first 50 jobs to `JobTable`. Record raw markup bytes and opening-tag count. Expected: no more than about 220 KB and 2,400 elements, at least 90% fewer elements than the measured 24,065-element full-season baseline.

- [ ] **Step 6: Run repository verification**

Run:

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

Expected: all commands exit 0; Vitest reports 0 failures; the production build completes.

- [ ] **Step 7: Commit**

```bash
git add 'src/app/seasons/[year]/page.tsx' 'src/app/seasons/[year]/page.test.tsx'
git commit -m "perf: paginate job market seasons"
```
