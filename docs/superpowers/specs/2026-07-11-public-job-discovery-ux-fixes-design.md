# Public Job Discovery UX And Accessibility Fixes

Date: 2026-07-11

## Goal

Fix the confirmed interaction, clarity, and accessibility problems in the public browse → filter → job detail → sign-in journey without redesigning the product or duplicating the newly committed season-pagination work.

The primary outcome is a stable, progressively enhanced job-search flow that keeps navigation at the top of the destination, lets users stage filters without losing focus, reports accurate paginated results, and preserves the product's restrained visual language.

## Current Evidence

The screenshot-backed audit captured the flow at 1440 × 1000 and 430 × 932. Browser checks confirmed two behavioral defects:

- App Router navigation focuses the destination `main` with the legacy scroll handler, leaving the page at `scrollY=57` and placing the 57px header above the viewport.
- Changing a filter checkbox triggers `router.push`; the route commit remounts the checkbox and moves focus from the input to `main`. The new result count is not announced.

The committed pagination work now supplies `jobs`, `totalCount`, `page`, and `publicJobsPageSize` to the season route. This pass must consume those values rather than add another count query.

## Selected Approach

Use one cohesive, low-risk pass:

1. Select Next's replacement App Router scroll handler.
2. Replace checkbox-triggered client navigation with one native GET filter form.
3. Use the committed pagination totals for visible live summaries and one contextual empty state.
4. Apply bounded semantic, copy, and control-contrast fixes across the same public journey.

This keeps URL-addressable filters and server rendering while removing timing-dependent focus restoration.

## Considered Alternatives

### Preserve instant filtering

Keep `router.push`, make inputs optimistic, track pending navigation, restore focus after each route commit, and announce the result. This preserves the current instant interaction but is fragile under rapid toggles and ties correctness to React/Next timing.

### Responsive filter sheet

Move mobile filters into a focus-trapped sheet with sticky Apply and Clear actions. This could provide the strongest mobile layout, but it adds portal, focus-trap, responsive-state, and visual-design work beyond the confirmed fixes.

Both alternatives are out of scope for this pass.

## Navigation And Scroll Behavior

Set `experimental.appNewScrollHandler: true` in `next.config.ts`. The installed Next version documents the legacy handler defect in its own router source, and the replacement handler was verified to keep the destination at `scrollY=0`.

Acceptance behavior:

- Mobile drawer navigation closes the dialog, removes body scroll locking, and opens the destination at the top.
- Desktop client navigation also opens the destination at the top.
- The header's top edge remains at `y=0`; the page `main` begins immediately below it.
- Focus is not retained in removed dialog content.
- Browser Back restores the exact scroll position recorded on the prior page.
- Hash links place the target below the header rather than underneath it.

No page-level `window.scrollTo`, native-anchor fallback, or per-route scroll-margin workaround will be added.

## Filter Interaction

`JobFilters` will keep its disclosure button and active-filter preview. The expanded panel will contain one native form:

```text
method: GET
action: current season base path
fields: q, repeated type, repeated region
submit: Show results
```

Requirements:

- Search and checkboxes submit together.
- Checkboxes use `defaultChecked` from normalized server props and do not trigger navigation when toggled.
- Choosing options preserves focus naturally until explicit submission.
- The form does not include `page`, so every filter submission returns to page 1.
- The visible filter count and active chips continue to describe the currently applied URL filters, not unsaved draft selections.
- The mobile option grid uses two columns from the base breakpoint and one 44px minimum-height label target per option; desktop retains the existing wider grid.
- The submit label is `Show results` on every viewport.
- Saved-filter actions and sign-in-to-save behavior remain unchanged.

## Result Summary And Empty State

The season summary will be a polite atomic status region using the committed paginated values.

Exact copy:

- Unfiltered, non-empty: `Showing {first}–{last} of {total} public openings for this season.`
- Filtered, non-empty: `Showing {first}–{last} of {total} openings matching your filters.`
- Unfiltered, empty: `No public openings for this season.`
- Filtered, empty: `No openings match your filters.`

Filters are active when normalized `q`, `types`, or `regions` contain a value. `page` alone does not make the result filtered.

`JobTable` will render one empty state before its responsive mobile/desktop branches, eliminating the duplicate hidden empty-state markup. It will accept `caption?: string` and this explicit empty-state shape:

```ts
type JobTableEmptyState = {
  title: string;
  guidance?: string;
  action?: { label: string; href: string };
};
```

The empty-state input therefore contains:

- required title;
- optional guidance;
- optional action link.

Season pages with active filters will use:

- title: `No openings match your filters.`
- guidance: `Try removing one or more filters to broaden your search.`
- action: `Clear all filters` linking to the season base path.

An unfiltered empty season will use `No public openings for this season.` without a clear action. The home-page preview will use `No current-season openings yet.`

Pagination remains absent whenever `totalCount` fits on one page, including zero results.

## Semantics And Copy

Apply these bounded improvements:

- Rename `Past Seasons` to `Seasons` in desktop and mobile navigation. Routing and active-state rules do not change.
- Rename unauthenticated job-card/table actions from `Sign in` to `Sign in to track`.
- Give each mobile job-card title heading semantics.
- Give the desktop jobs table a visually hidden caption. `JobTable` accepts a contextual caption with `Job openings` as its default.
- Add visually hidden `(opens in a new tab)` text to both job-detail links that use `target="_blank"`.
- Change sign-in introduction copy to: `Sign in to save jobs and manage your private application tracker. You’ll return to the page you were viewing.`
- Preserve `returnTo` through sign-up exactly as today. A job-specific authentication lookup, password-reset flow, and richer job metadata are deferred.

## Control Contrast

Keep the subtle shared `--border` token unchanged. Raise only `--input`, which supplies visible control boundaries:

- light: `214 18% 58%`;
- dark: `218 12% 44%`.

These values provide at least 3:1 contrast against both the relevant page background and card surface:

- light: 3.08:1 against the warm background and 3.20:1 against white;
- dark: 3.38:1 against the page background and 3.13:1 against cards.

Primary colors, card borders, radii, shadows, and typography remain unchanged.

## Error Handling And Progressive Enhancement

- Native GET submission works without client JavaScript.
- Existing filter normalization continues discarding unsupported types/regions and normalizing query text.
- Search/filter submissions omit `page`, preventing out-of-range pagination after criteria change.
- The existing not-found behavior remains for explicitly requested pages beyond the available result set.
- The clear-filter link returns to the season base path.
- No new database queries, actions, dependencies, or migrations are introduced.

## Testing

Development follows red-green-refactor cycles.

### Unit and component coverage

- `job-filters.test.tsx`: checkboxes do not call router navigation, focus remains on a changed checkbox, the form submits `q`, repeated `type`, and repeated `region`, the action is the season base path, `page` is absent, and the submit label is `Show results`.
- `page.test.tsx`: assert all four summary variants, `role="status"`, `aria-live="polite"`, `aria-atomic="true"`, and contextual empty-state props using `totalCount`.
- `job-table.test.tsx`: assert one empty state, clear-filter action behavior, contextual caption, mobile title headings, and `Sign in to track`.
- `site-header.test.tsx`: assert the `Seasons` label in desktop/mobile navigation and dialog closure after navigation.
- `jobs/[slug]/page.test.tsx`: assert accessible new-tab disclosure on both external links.
- Sign-in page coverage: assert the approved private-tracker and return copy.
- CSS token coverage: read the declared input tokens and verify computed contrast remains at least 3:1 against light/dark background and card tokens.
- Next-config coverage: assert the replacement scroll handler remains enabled.

### Browser regression coverage

Run the authorized local Chromium runner against sample data and check:

- mobile drawer navigation at 430 × 932;
- desktop navigation at 1440 × 1000;
- browser Back scroll behavior;
- the season-maintainer hash link;
- filter checkbox focus before form submission;
- filter submission URL and page-1 reset;
- empty-state recovery;
- mobile and desktop screenshots after the fixes.

### Repository gates

Run:

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

All commands must exit successfully before handoff.

## Out Of Scope

- A mobile filter sheet or drawer.
- Instant filtering or optimistic filter state.
- Job-specific content on authentication pages.
- Password reset or new authentication providers.
- New job-detail fields or data-model changes.
- Dashboard, tracker, submission, or moderation redesigns.
- Changes to pagination size, database queries, exports, or migrations.
