# University Autocomplete Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the static university datalist with a complete accessible async combobox, then publish and verify it in production.

**Architecture:** A focused client component owns input state, local fallback filtering, debounced API search, stale-request cancellation, popup state, and keyboard/mouse selection. The existing API and database query remain the server boundary; the SQL gains deterministic relevance ordering while submission continues posting the canonical or free-text `university` field.

**Tech Stack:** Next.js 16, React 19, TypeScript, Tailwind CSS, PostgreSQL, Vitest, Testing Library, GitHub Actions, Coolify.

## Global Constraints

- Preserve free-text entry for institutions not present in the database.
- Search canonical names, aliases, city, state/province, and country with a 20-result maximum.
- Debounce requests by 250 milliseconds and never allow stale responses to replace newer results.
- Follow the ARIA combobox/listbox pattern with complete keyboard interaction.
- Add no new runtime dependency and require no schema migration.
- Deploy only after the full local gate and exact-commit CI pass.

---

### Task 1: Accessible async university combobox

**Files:**
- Create: `src/components/university-combobox.test.tsx`
- Create: `src/components/university-combobox.tsx`
- Modify: `src/components/job-submission-form.tsx:17-108`
- Modify: `src/components/job-submission-form.test.tsx:1-90`

**Interfaces:**
- Consumes: `UniversityOption`, the existing `Input` primitive, `/api/universities?q=...`, and standard university input attributes.
- Produces: `UniversityCombobox({ initialOptions, ...inputProps })`, which renders a form-associated text input named `university` and an ARIA listbox.

- [ ] **Step 1: Write failing component behavior tests**

Create tests using `vi.useFakeTimers()`, a stubbed global `fetch`, and Testing Library events. Cover all agreed behavior with assertions equivalent to:

```tsx
fireEvent.change(input, { target: { value: "minn" } });
expect(fetchMock).not.toHaveBeenCalled();
await act(() => vi.advanceTimersByTimeAsync(250));
expect(fetchMock).toHaveBeenCalledWith(
  "/api/universities?q=minn",
  expect.objectContaining({ signal: expect.any(AbortSignal) }),
);
expect(await screen.findByRole("option", { name: /University of Minnesota/ })).toBeVisible();
```

Separate tests must assert short-query suppression, loading/result metadata, mouse selection, Arrow Up/Down plus Enter selection without form submission, Escape dismissal, aborting stale requests, empty results, network failure with intact free text, and standard form attributes.

- [ ] **Step 2: Run the component tests and verify RED**

Run:

```bash
npx vitest run src/components/university-combobox.test.tsx
```

Expected: FAIL because `@/components/university-combobox` does not exist.

- [ ] **Step 3: Implement the minimal combobox**

Create a client component with this public type:

```tsx
type UniversityComboboxProps = Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "list" | "type" | "value" | "onChange"
> & {
  initialOptions?: UniversityOption[];
};

export function UniversityCombobox({
  initialOptions = [],
  defaultValue,
  id = "university",
  ...inputProps
}: UniversityComboboxProps) { /* controlled text input and async listbox */ }
```

Implement local filtering across university name, location, region, and matched alias. For trimmed queries of two or more characters, debounce 250 ms, request the encoded endpoint with an `AbortController`, validate `response.ok` and `{ universities: UniversityOption[] }`, and ignore cleanup-cancelled results. Render explicit `Searching universities…`, no-match, and temporary-failure messages. Render each option's canonical name, location/region, and matched alias.

Implement `role="combobox"`, `aria-autocomplete="list"`, `aria-expanded`, `aria-controls`, and active-descendant state. Arrow keys wrap through results, Enter selects without submitting, Escape closes, focus opens, and pointer-down selection prevents premature blur.

- [ ] **Step 4: Run the component tests and verify GREEN**

Run:

```bash
npx vitest run src/components/university-combobox.test.tsx
```

Expected: all autocomplete tests pass with no unhandled React warnings.

- [ ] **Step 5: Integrate the combobox into the form test-first**

Add a form test supplying an initial university and assert that the labeled field is a combobox with `name="university"`, `required`, `minlength="2"`, `maxlength="200"`, and the existing description/error linkage. Verify the old `datalist` is absent.

Run:

```bash
npx vitest run src/components/job-submission-form.test.tsx
```

Expected: FAIL while the native datalist remains.

Replace the university `Input` plus `datalist` with:

```tsx
<UniversityCombobox
  id="university"
  name="university"
  initialOptions={universities}
  placeholder="University of Minnesota"
  defaultValue={values.university}
  minLength={2}
  maxLength={200}
  required
  aria-invalid={Boolean(fieldErrors.university)}
  aria-describedby={`university-guidance${fieldErrors.university ? " university-error" : ""}`}
/>
```

Run both focused component test files and expect PASS.

---

### Task 2: Deterministic relevant server search

**Files:**
- Modify: `src/lib/db/queries.test.ts:1-120`
- Modify: `src/lib/db/queries.ts:200-240`

**Interfaces:**
- Consumes: `listUniversityOptions(query: string)` and existing `UniversityOption` mapping.
- Produces: the same function signature, with exact/prefix/name/alias/location relevance ordering and deterministic empty-query ordering.

- [ ] **Step 1: Write the failing SQL contract test**

Queue a university row, call `listUniversityOptions("Minn")`, and assert the generated SQL contains a lateral alias lookup, explicit `case` relevance ranking, `lower(universities.name)`, deterministic `lower(universities.name)` ordering, and `limit 20`. Assert query values include `Minn`, `Minn%`, and `%Minn%`.

- [ ] **Step 2: Run the query test and verify RED**

Run:

```bash
npx vitest run src/lib/db/queries.test.ts -t "orders university autocomplete"
```

Expected: FAIL because the current query orders by UUID and has no relevance ranking.

- [ ] **Step 3: Implement relevance ordering**

Replace `distinct on` with one canonical university row and a lateral subquery selecting the best matching alias. Order results with a `case`: empty query, exact canonical name, canonical prefix, canonical substring, alias, then location; break ties with `lower(universities.name)`. Preserve the existing fields and 20-row bound.

- [ ] **Step 4: Run university and query tests**

Run:

```bash
npx vitest run src/lib/universities.test.ts src/lib/db/queries.test.ts src/app/api/universities/route.test.ts
```

If the route has no focused test file, add `src/app/api/universities/route.test.ts` first and assert that `q` is forwarded and results are returned as `{ universities }`.

Expected: all relevant matching, SQL, and route tests pass.

---

### Task 3: Full verification and local browser QA

**Files:**
- Modify only if a verified issue is found in the changed feature.

**Interfaces:**
- Consumes: completed Tasks 1 and 2.
- Produces: fresh automated and rendered evidence that the complete feature is releasable.

- [ ] **Step 1: Run the complete project gate**

Run:

```bash
npm run check
```

Expected: lint, typecheck, all tests, production build, and high-severity audit complete with exit code 0.

- [ ] **Step 2: Run local browser verification**

Start the app with sample data if the local PostgreSQL tunnel remains unavailable. At `1440x900` and `390x844`, verify focus, local suggestions, debounced remote-result rendering through a controlled route response, mouse selection, full keyboard selection, free text, no results, visible focus treatment, and no horizontal overflow. Save screenshots under `tmp/university-autocomplete-local/`.

- [ ] **Step 3: Review the release diff and commit**

Run `git diff --check`, inspect every changed file, confirm no secrets or unrelated edits, then commit the implementation and plan with:

```bash
git add docs/superpowers/plans/2026-07-13-university-autocomplete.md \
  src/components/university-combobox.tsx \
  src/components/university-combobox.test.tsx \
  src/components/job-submission-form.tsx \
  src/components/job-submission-form.test.tsx \
  src/lib/db/queries.ts \
  src/lib/db/queries.test.ts \
  src/app/api/universities/route.test.ts
git commit -m "feat: add university autocomplete"
```

Expected: one focused implementation commit after the previously committed design.

---

### Task 4: Publish, deploy, and verify production

**Files:**
- Modify: `/home/ubuntu/sys_admin/docs/services/ISJOBS_COOLIFY_SETUP.md`
- Modify: `/home/ubuntu/sys_admin/docs/history/AGENTS_COOLIFY_HISTORY.md`

**Interfaces:**
- Consumes: verified local `main`, private GitHub repository `alanzchen/isjobs`, and Coolify application `wo0kskc840k00k0ssskkkkg8`.
- Produces: exact-commit green CI, terminal healthy Coolify deployment, live autocomplete evidence, and non-secret release records.

- [ ] **Step 1: Push and wait for exact-commit CI**

Run:

```bash
git push origin main
commit=$(git rev-parse HEAD)
run_id=$(gh run list --commit "$commit" --workflow CI --limit 1 --json databaseId --jq '.[0].databaseId')
gh run watch "$run_id" --exit-status
```

Expected: CI succeeds for the exact pushed commit.

- [ ] **Step 2: Deploy the verified commit**

Deploy Coolify application `wo0kskc840k00k0ssskkkkg8` with `force=false`, wait up to 300 seconds, and confirm the terminal deployment references the exact pushed commit and reports `finished`/healthy.

- [ ] **Step 3: Verify production behavior**

Verify `/api/health`, `/jobs/new`, and `/api/universities?q=minn`. In Chromium at desktop and mobile widths, search a university not in the former initial 20, select with mouse and keyboard, inspect alias/location/region metadata, confirm arbitrary free text remains, and check browser errors and horizontal overflow. Save screenshots under `tmp/university-autocomplete-production/`.

- [ ] **Step 4: Record and verify the release**

Append the commit, CI run, Coolify deployment UUID/duration, health, routes, browser checks, rollback commit, and artifact paths to both control-plane documents without secrets. Re-read the records and run final health/search probes before reporting completion.
