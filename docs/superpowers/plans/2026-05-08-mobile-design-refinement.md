# Mobile Design Refinement Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the IS Jobs app usable on phone widths without sideways scrolling on core pages, except for the Kanban board.

**Architecture:** Keep existing routes, queries, and desktop tables. Add mobile render paths to data-heavy components and tighten app-shell, filter, form, and detail layouts with responsive Tailwind classes.

**Tech Stack:** Next.js App Router, React 19, Tailwind CSS, Vitest, Testing Library, Playwright CLI screenshot checks.

---

### Task 1: Responsive Job Listings

**Files:**
- Modify: `src/components/job-table.tsx`
- Test: `src/components/job-table.test.tsx`

- [ ] Add tests proving `JobTable` renders both a desktop table and mobile job cards, preserves tracker actions, and keeps the empty state available.
- [ ] Implement a `sm:hidden` mobile list inside `JobTable` with compact rows for title, institution, department, type badges, region, track, deadline, and tracker action.
- [ ] Keep the existing desktop table visible from `sm` upward.

### Task 2: Responsive Tracker Table

**Files:**
- Modify: `src/components/tracker-table.tsx`
- Test: `src/components/tracker-view.test.tsx`

- [ ] Add a test proving table mode exposes mobile application cards as well as the desktop table.
- [ ] Implement a mobile list for tracker table mode with opportunity, organization, source badge, status, priority, deadline, notes, and public-post link.
- [ ] Keep Kanban horizontally scrollable and leave its column grid intact.

### Task 3: Dashboard And Moderation Lists

**Files:**
- Modify: `src/app/dashboard/submissions/page.tsx`
- Modify: `src/app/moderation/jobs/page.tsx`

- [ ] Replace phone-width table dependence with mobile list rows for submissions and moderation jobs.
- [ ] Keep desktop tables from `sm` upward.
- [ ] Make action clusters full-width or wrapping on phones.

### Task 4: Shell, Filters, Forms, And Detail Polish

**Files:**
- Modify: `src/components/site-header.tsx`
- Modify: `src/components/dashboard-shell.tsx`
- Modify: `src/components/job-filters.tsx`
- Modify: `src/components/job-submission-form.tsx`
- Modify: `src/components/public-job-tracker-form.tsx`
- Modify: `src/app/page.tsx`
- Modify: `src/app/seasons/[year]/page.tsx`
- Modify: `src/app/seasons/page.tsx`
- Modify: `src/app/dashboard/page.tsx`
- Modify: `src/app/dashboard/tracker/page.tsx`
- Modify: `src/app/dashboard/tracker/[id]/page.tsx`
- Modify: `src/app/jobs/[slug]/page.tsx`

- [ ] Tighten mobile page padding, title sizes, and stacked action buttons.
- [ ] Make header navigation wrap cleanly on phones without clipping.
- [ ] Make filter controls and active chips wrap in a compact, non-overflowing panel.
- [ ] Make form submit buttons and detail-page actions full-width on phones.

### Task 5: Verification

**Commands:**
- `npm run test`
- `npm run typecheck`
- `npm run lint`

**Visual checks:**
- Capture phone screenshots for `/`, `/seasons/2025`, `/seasons/2025` with filters open, `/seasons`, `/dashboard`, `/dashboard/tracker`, `/dashboard/submissions`, `/dashboard/jobs/new`, a tracker detail, a job detail, and `/moderation/jobs`.
- Run a phone-width overflow probe for core routes and allow horizontal overflow only on `/dashboard/tracker` when the Kanban board is visible.
