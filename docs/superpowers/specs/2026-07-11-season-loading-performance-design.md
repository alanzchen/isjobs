# Season Loading Performance Design

Date: 2026-07-11

## Goal

Make every job-market season feel fast to open and filter without removing historical jobs or changing the complete JSON and CSV exports.

## Current Evidence

The historical archive contains 43, 620, 612, and 583 source rows for the four imported seasons. Commit `b06b8fc` changed the season page from the 500-row default to the 1,000-row maximum so the larger seasons would render completely.

The resulting page cost is dominated by rendering rather than an N+1 database query:

- `JobTable` renders the entire jobs array once as mobile cards and again as a desktop table. CSS hides one branch, but the server and browser still construct both.
- A read-only server-render measurement using the actual 620-row 2023 snapshot produced about 2.41 MB of job-table markup and 24,065 elements. Rendering only 50 rows produced about 197 KB and 1,967 elements.
- The jobs query is a single joined query with relevant season/status indexes. Repeated season and authentication queries add latency, but they do not explain the cardinality-driven jump after complete historical seasons were enabled.

## Considered Approaches

### 1. Server-side URL pagination — selected

Render 50 jobs at a time and store the page number alongside the existing filters in the URL. This directly reduces database result transfer, server rendering, response size, browser parsing, and DOM construction while keeping navigation shareable and progressively enhanced.

### 2. Client-side virtualization or incremental loading

Keep a single scrolling surface and mount only visible rows. This can reduce DOM size, but it adds client JavaScript and focus/scroll complexity. If all jobs remain in the initial response, it also leaves database transfer and server serialization largely unchanged; fetching increments client-side would create a second API/state system for behavior the App Router already handles.

### 3. Cache the complete season response

Cache season data or rendered output. This could reduce repeat database and server work, but the route is personalized for signed-in users and filterable through query parameters. More importantly, caching would not reduce the 620-row response, duplicate responsive markup, parsing work, or DOM size on the client.

Server-side pagination is the smallest change that attacks every measured stage of the dominant bottleneck.

## User Experience

- A season page displays at most 50 matching jobs.
- The summary states the visible range and total matches, for example, `Showing 51–100 of 620 public openings for this season.`
- An accessible pagination navigation appears below the job table when more than one page exists. It provides Previous and Next links and a `Page 2 of 13` status.
- Pagination links preserve the normalized `q`, repeated `type`, and repeated `region` parameters.
- Filter changes and saved-filter navigation intentionally omit `page`, returning the visitor to page 1 for the new result set.
- Page 1 remains canonical and omits `page=1` from generated links.
- JSON and CSV export links continue returning the complete season, up to the existing 1,000-job export maximum.

## Architecture

### URL normalization

`src/lib/job-filter-utils.ts` will gain:

- `normalizeJobPage(value: SearchParamValue): number`, accepting positive safe base-10 integers and returning 1 for absent or invalid input.
- `buildJobPageHref(filters, page, basePath): string`, preserving normalized filters and adding `page` only when it is greater than 1.

These functions keep URL rules independent of React components and make them directly testable.

### Paginated database read

`src/lib/db/queries.ts` will expose a page-specific read with a fixed exported page size of 50:

```ts
type PublishedJobsPage = {
  jobs: PublicJobRecord[];
  totalCount: number;
};

listPublishedJobsPageForSeason(
  seasonSlug: string,
  filters: Omit<JobFilters, "seasonSlug" | "limit">,
  page: number,
): Promise<PublishedJobsPage>
```

The query will apply the existing season, search, job-type, and region predicates in PostgreSQL. It will use `count(*) over()` to return the total filtered count with the page rows, order identically to the current listing, and apply `limit 50 offset ((page - 1) * 50)`.

The existing complete-list query remains unchanged for JSON and CSV exports. This separates interactive page size from export completeness.

### Season route

`src/app/seasons/[year]/page.tsx` will:

1. Normalize filters and the `page` search parameter.
2. Request one paginated result instead of the 1,000-row maximum.
3. Return not found for a page greater than 1 that has no rows.
4. Render the visible range from `page`, page size, returned row count, and `totalCount`.
5. Pass only the current 50 jobs into `JobTable`.
6. Render the pagination navigation with the normalized filters and base season path.

Authenticated tracker and saved-filter behavior remains unchanged. The tracked-application query may still return entries for jobs outside the visible page; changing that is not required to remove the measured rendering bottleneck.

### Pagination component

`src/components/job-pagination.tsx` will be a server-renderable presentational component. It will receive `basePath`, normalized filters, current page, and total count. It will render nothing for zero or one page and otherwise provide semantic `<nav aria-label="Job results pages">` markup with Previous/Next links and the current-page status.

## Error Handling

- Missing, non-numeric, fractional, negative, zero, repeated-first-invalid, or unsafe page values normalize to page 1.
- A valid page number beyond the available result set returns the existing not-found experience instead of displaying a misleading empty table.
- A valid filter set with zero matches on page 1 keeps the existing empty state and reports zero results.
- Export behavior and unknown-season handling are unchanged.

## Testing

Development follows red-green-refactor cycles:

1. Add URL utility tests for page normalization, page-1 canonicalization, repeated filter preservation, and invalid input.
2. Add query tests proving a requested page uses the fixed limit and correct offset, maps the window total, and preserves all filters.
3. Update the season-page test to prove a 620-result season passes only 50 jobs to the table, reports the correct range/total, and reads `page` from the URL.
4. Add pagination component tests for Previous/Next boundaries, page status, filter preservation, and the single-page no-op.
5. Keep the JSON and CSV tests asserting that complete exports use the 1,000-job maximum.
6. Run focused tests, then lint, type checking, the full Vitest suite, and the production build.

Timing assertions will not be placed in normal CI because shared-runner timing is noisy. Verification will instead include a repeatable server-render measurement against the archived 620-row fixture. The target structural result is:

- no more than 50 jobs supplied to `JobTable` on an unfiltered season page;
- no more than 100 responsive job representations in initial markup;
- at least a 90% reduction from the measured 24,065 job-table elements for the 620-row season;
- complete 620-result access through 13 URL-addressable pages;
- unchanged complete JSON and CSV exports.

## Out of Scope

- Client-side infinite scrolling or virtualization.
- Redesigning the mobile cards or desktop table into one responsive markup tree.
- Cross-request caching and invalidation.
- Deduplicating the root-layout season/authentication reads.
- Changing the 1,000-job JSON/CSV export ceiling.
