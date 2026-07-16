# Standard Season Slug Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep season identifiers as four-digit starting years such as `2026` while automatically displaying the academic-year label `2026-27`.

**Architecture:** `src/lib/seasons.ts` owns validation and formatting. Request schemas and lookups reject noncanonical slugs, database/public record mapping derives every season display name from the canonical slug, and a forward PostgreSQL migration normalizes existing rows before enforcing the invariant.

**Tech Stack:** TypeScript, Zod 4, Next.js App Router, PostgreSQL, Vitest

## Global Constraints

- The canonical internal slug is exactly four decimal digits, such as `2026`.
- Routes and filters continue using `/seasons/2026` and `season=2026`.
- Public labels are derived as `2026-27`; full titles are derived as `2026-27 Job Market`.
- Do not add route aliases or redirects.
- Add a forward migration that derives stored slugs from `starts_on`, aborts on ambiguous duplicate starting years, and enforces both exactly four digits and equality with the starting year in PostgreSQL.
- Preserve all unrelated pre-existing worktree changes and do not stage them with this feature.
- Do not create implementation commits from overlapping dirty files; leave the verified feature changes unstaged for user review.

---

### Task 1: Season slug contract and formatters

**Files:**
- Modify: `src/lib/seasons.ts`
- Test: `src/lib/seasons.test.ts`

**Interfaces:**
- Produces: `seasonSlugPattern: RegExp`
- Produces: `isSeasonSlug(value: string): boolean`
- Produces: `formatSeasonLabel(slug: string): string`
- Produces: `formatSeasonName(slug: string): string`

- [ ] **Step 1: Write failing contract tests**

Add these imports and tests to `src/lib/seasons.test.ts`:

```ts
import {
  formatSeasonLabel,
  formatSeasonName,
  isSeasonSlug,
} from "@/lib/seasons";

describe("season slug contract", () => {
  it("accepts a four-digit starting year and derives its display labels", () => {
    expect(isSeasonSlug("2026")).toBe(true);
    expect(formatSeasonLabel("2026")).toBe("2026-27");
    expect(formatSeasonName("2026")).toBe("2026-27 Job Market");
  });

  it.each(["2026-27", "26", " 2026 ", "+2026", "abcd"])(
    "rejects the noncanonical slug %j",
    (slug) => {
      expect(isSeasonSlug(slug)).toBe(false);
      expect(() => formatSeasonLabel(slug)).toThrow("Season slug must be exactly four digits");
    },
  );
});
```

- [ ] **Step 2: Run the tests and confirm the new exports are missing**

Run: `npx vitest run src/lib/seasons.test.ts`

Expected: FAIL because `formatSeasonLabel`, `formatSeasonName`, and `isSeasonSlug` are not exported.

- [ ] **Step 3: Implement the minimal shared contract**

Add near the top of `src/lib/seasons.ts`:

```ts
export const seasonSlugPattern = /^\d{4}$/;

export function isSeasonSlug(value: string): boolean {
  return seasonSlugPattern.test(value);
}

export function formatSeasonLabel(slug: string): string {
  if (!isSeasonSlug(slug)) {
    throw new Error("Season slug must be exactly four digits");
  }
  const endingYear = String((Number(slug) + 1) % 100).padStart(2, "0");
  return `${slug}-${endingYear}`;
}

export function formatSeasonName(slug: string): string {
  return `${formatSeasonLabel(slug)} Job Market`;
}
```

- [ ] **Step 4: Run the focused tests**

Run: `npx vitest run src/lib/seasons.test.ts`

Expected: PASS.

---

### Task 2: Validate external season inputs

**Files:**
- Modify: `src/lib/domain.ts`
- Modify: `src/lib/db/queries.ts`
- Modify: `src/lib/openapi.ts`
- Test: `src/lib/domain.test.ts`
- Test: `src/lib/db/queries.test.ts`
- Test: `src/lib/openapi.test.ts`

**Interfaces:**
- Consumes: `seasonSlugPattern` and `isSeasonSlug` from Task 1.
- Produces: `apiJobFiltersSchema` rejects non-four-digit `seasonSlug` values.
- Produces: `getSeasonBySlug(slug)` returns `undefined` without reading storage for invalid slugs.

- [ ] **Step 1: Write failing validation tests**

Add to the `form validation` suite in `src/lib/domain.test.ts`:

```ts
it("requires a four-digit season slug in job-search filters", () => {
  expect(apiJobFiltersSchema.parse({ seasonSlug: "2026" }).seasonSlug).toBe("2026");
  for (const seasonSlug of ["2026-27", "26", " 2026 ", "+2026", "abcd"]) {
    expect(apiJobFiltersSchema.safeParse({ seasonSlug }).success).toBe(false);
  }
});
```

Add to `src/lib/db/queries.test.ts`:

```ts
it("rejects a noncanonical season lookup before reading storage", async () => {
  const { getSeasonBySlug } = await import("@/lib/db/queries");

  await expect(getSeasonBySlug("2026-27")).resolves.toBeUndefined();
  expect(db.calls).toHaveLength(0);
});
```

Add this test to `src/lib/openapi.test.ts`:

```ts
it("documents the canonical four-digit season slug", () => {
  const document = getOpenApiDocument();
  const searchSeasonParameter = document.paths["/api/v1/jobs"].get.parameters.find(
    (parameter) => parameter.name === "season",
  );
  const job = document.components.schemas.Job as unknown as {
    properties: Record<string, unknown>;
  };

  expect(searchSeasonParameter?.schema).toMatchObject({
    type: "string",
    minLength: 4,
    maxLength: 4,
    pattern: "^\\d{4}$",
  });
  expect(job.properties.seasonSlug).toMatchObject({
    type: "string",
    pattern: "^\\d{4}$",
  });
});
```

- [ ] **Step 2: Run the focused tests and verify rejection is not implemented**

Run: `npx vitest run src/lib/domain.test.ts src/lib/db/queries.test.ts src/lib/openapi.test.ts`

Expected: FAIL because the filter accepts arbitrary strings, invalid lookups call `listSeasons`, and OpenAPI has no four-digit pattern.

- [ ] **Step 3: Apply the shared validator at each external boundary**

In `src/lib/domain.ts`, import the shared pattern and replace the `seasonSlug` property:

```ts
import { seasonSlugPattern } from "@/lib/seasons";

seasonSlug: z
  .string()
  .length(4, "Season must be a four-digit starting year")
  .regex(seasonSlugPattern, "Season must be a four-digit starting year")
  .optional(),
```

In `src/lib/db/queries.ts`, import `isSeasonSlug` and guard the lookup:

```ts
export async function getSeasonBySlug(slug: string): Promise<SeasonRecord | undefined> {
  if (!isSeasonSlug(slug)) {
    return undefined;
  }
  const seasons = await listSeasons();
  return seasons.find((season) => season.slug === slug);
}
```

In `src/lib/openapi.ts`, define the search parameter and response property with the canonical pattern:

```ts
queryParameter("season", "Four-digit season starting year, such as 2026.", {
  type: "string",
  minLength: 4,
  maxLength: 4,
  pattern: "^\\d{4}$",
})

seasonSlug: { type: "string", pattern: "^\\d{4}$" }
```

- [ ] **Step 4: Run the focused validation tests**

Run: `npx vitest run src/lib/domain.test.ts src/lib/db/queries.test.ts src/lib/openapi.test.ts`

Expected: PASS.

---

### Task 3: Derive all public season names from the slug

**Files:**
- Modify: `src/lib/public-records.ts`
- Modify: `src/lib/db/queries.ts`
- Modify: `src/lib/db/sample-data.ts`
- Test: `src/lib/public-records.test.ts`
- Test: `src/lib/db/queries.test.ts`

**Interfaces:**
- Consumes: `formatSeasonName(slug)` from Task 1.
- Produces: every mapped `SeasonRecord.name`, `JobRecord.seasonName`, `PublicSeasonRecord.name`, and `PublicJobRecord.seasonName` uses the derived full name.

- [ ] **Step 1: Write failing mapping tests**

In `src/lib/public-records.test.ts`, change the expected job name and add an explicit stale-name assertion:

```ts
expect(toPublicJobRecord(makeJob({ seasonName: "Stored label" })).seasonName)
  .toBe("2026-27 Job Market");
expect(toPublicSeasonRecord({ ...makeSeason(), name: "Stored label" }).name)
  .toBe("2026-27 Job Market");
```

Add a database mapping test to `src/lib/db/queries.test.ts`:

```ts
it("derives season display names from the canonical slug", async () => {
  db.rowQueue = [
    [{
      id: "season_2026",
      slug: "2026",
      name: "Stored label",
      starts_on: "2026-06-01",
      ends_on: "2027-05-31",
      description: "",
      archive_note: "",
      created_at: "2026-05-01T00:00:00.000Z",
      updated_at: "2026-05-01T00:00:00.000Z",
    }],
    [],
  ];
  const { listSeasons, listPublishedJobs } = await import("@/lib/db/queries");

  await expect(listSeasons()).resolves.toMatchObject([
    { slug: "2026", name: "2026-27 Job Market" },
  ]);

  db.rowQueue = [[makeJobRow({ season_name: "Stored label" })]];
  await expect(listPublishedJobs()).resolves.toMatchObject([
    { seasonSlug: "2026", seasonName: "2026-27 Job Market" },
  ]);
});
```

- [ ] **Step 2: Run the mapping tests and verify stored names still leak through**

Run: `npx vitest run src/lib/public-records.test.ts src/lib/db/queries.test.ts`

Expected: FAIL with received names such as `Stored label` or `2026 Job Market`.

- [ ] **Step 3: Derive names at database and public boundaries**

In `src/lib/public-records.ts`, import `formatSeasonName` and replace the mapped names:

```ts
seasonName: job.seasonSlug ? formatSeasonName(job.seasonSlug) : "Unassigned season",
```

```ts
name: formatSeasonName(season.slug),
```

In `src/lib/db/queries.ts`, import `formatSeasonName`, bind each slug once in `mapSeason` and `mapJob`, and map:

```ts
const slug = String(row.slug);
// SeasonRecord
slug,
name: formatSeasonName(slug),
```

```ts
const seasonSlug = String(row.season_slug ?? "");
// JobRecord
seasonSlug,
seasonName: seasonSlug ? formatSeasonName(seasonSlug) : "Unassigned season",
```

In `src/lib/db/sample-data.ts`, import `formatSeasonName` and replace sample season/job labels with calls such as:

```ts
name: formatSeasonName("2026"),
seasonName: formatSeasonName("2026"),
```

- [ ] **Step 4: Run the mapping tests**

Run: `npx vitest run src/lib/public-records.test.ts src/lib/db/queries.test.ts`

Expected: PASS.

---

### Task 4: Migrate and constrain stored season slugs

**Files:**
- Create: `src/lib/db/migrations/0011_standard_season_slug.sql`
- Modify: `scripts/migrate.mjs`
- Modify: `scripts/lib/migrations.test.mjs`
- Modify: `src/lib/db/queries.integration.test.ts`

**Interfaces:**
- Produces: existing season slugs derived from each row's `starts_on` year.
- Produces: database checks reject future non-four-digit slugs and slugs that disagree with `starts_on`.
- Produces: migration compatibility frontier `0011`.

- [ ] **Step 1: Add failing migration contract tests**

Verify the migration backfills from `starts_on`, rejects duplicate starting years, adds the named check constraint as `not valid`, and validates it after the backfill.

- [ ] **Step 2: Add the forward migration**

Use short lock and statement timeouts, preflight ambiguous rows, update legacy slugs transactionally, and validate both the format and starting-year constraints.

- [ ] **Step 3: Update database integration fixtures and coverage**

Use canonical four-digit fixture slugs and prove PostgreSQL rejects `2026-27`.

- [ ] **Step 4: Verify migration history**

Run: `npm run db:migrations:check`

Expected: migration versions `0001` through `0011` are valid and checksummed.

---

### Task 5: Regression verification

**Files:**
- No planned file changes.

**Interfaces:**
- Consumes all behavior from Tasks 1–3.
- Produces a repository-wide verified implementation without changing route shapes.

- [ ] **Step 1: Run focused static checks**

Run: `npm run lint && npm run typecheck`

Expected: both commands exit 0.

- [ ] **Step 2: Run full verification**

Run: `npm test && npm run build`

Expected: the complete Vitest suite passes and the production build exits 0.

- [ ] **Step 3: Review the final diff for scope and whitespace errors**

Run: `git diff --check && git status --short && git diff -- src/lib/seasons.ts src/lib/seasons.test.ts src/lib/domain.ts src/lib/domain.test.ts src/lib/db/queries.ts src/lib/db/queries.test.ts src/lib/openapi.ts src/lib/openapi.test.ts src/lib/public-records.ts src/lib/public-records.test.ts src/lib/db/sample-data.ts`

Expected: no whitespace errors; only season-contract hunks are attributable to this feature, with unrelated pre-existing hunks left intact and unstaged.
