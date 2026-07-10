# Tracker Kanban Board Design

Date: 2026-05-07

## Goal

Add a kanban board to the private tracker at `/dashboard/tracker` so users can manage job applications by workflow stage. The board should be the primary tracker experience while preserving the existing table for dense review, deadline scanning, and familiar fallback behavior.

## Current Context

The app is a Next.js App Router project with server-rendered dashboard routes and server actions for authenticated mutations. The tracker route currently fetches applications with `listApplicationsForUser(user.id)` and renders a table containing opportunity, status, priority, deadline, and notes. Application status changes are currently handled on the detail page through `updateApplicationStatusAction`, which calls domain validation that prevents non-terminal backward moves.

The new board must fit the existing restrained dashboard style: Tailwind CSS, shadcn-style UI primitives, Lucide icons, compact cards, 8px-or-smaller border radii, and no decorative dashboard treatment.

## Decisions

- Use a `Board / Table` segmented control on `/dashboard/tracker`.
- Make `Board` the primary view.
- Keep the existing table available as the `Table` view.
- Use grouped kanban lanes instead of one lane per exact application status.
- Display each card's exact application status inside its grouped lane.
- Support drag-and-drop between lanes.
- Allow backward moves for correction.
- Use optimistic UI updates and revert on persistence failure.
- Do not add first-pass inline editing for notes, priority, or application details.

## Lane Model

The board groups existing exact statuses into five workflow lanes:

| Lane | Exact statuses |
| --- | --- |
| Watch | `saved` |
| Prepare | `preparing` |
| Submitted | `applied`, `screening` |
| Interview | `interview`, `campus_visit`, `offer` |
| Closed | `accepted`, `rejected`, `withdrawn` |

Dropping into a lane with a single natural target status should persist that status:

| Target lane | Default target status |
| --- | --- |
| Watch | `saved` |
| Prepare | `preparing` |
| Submitted | `applied` |
| Interview | `interview` |

The `Closed` lane is ambiguous. Dropping a card into `Closed` must show a small confirmation chooser for `Accepted`, `Rejected`, or `Withdrawn` before saving. The board should not guess a terminal outcome.

## Architecture

`/dashboard/tracker` remains the server route and source of authenticated data loading:

1. `TrackerPage` calls `requireUser()`.
2. `TrackerPage` calls `listApplicationsForUser(user.id)`.
3. The page passes applications to a client-side tracker view component.
4. The client component manages board/table selection and transient drag state.
5. Status changes persist through a server action.

Proposed component split:

- `TrackerView`: owns the `Board / Table` segmented control and receives server-fetched applications.
- `TrackerBoard`: groups applications by lane, renders horizontally scrollable columns, and handles drag state.
- `TrackerCard`: renders a compact opportunity card with title, organization, source badge, exact status, priority, deadline, and truncated notes.
- `TrackerTable`: extracts the current table markup into a reusable table fallback.

## Interaction Details

The board renders all lanes, including empty lanes. Empty lanes show a concise empty state so the workflow remains understandable.

Each card should include:

- Opportunity title linking to `/dashboard/tracker/[id]`.
- Organization or external opportunity fallback.
- Source badge: public database or external.
- Exact status badge.
- Priority.
- Deadline.
- Truncated notes when present.

Drag-and-drop behavior:

1. User drags a card to another lane.
2. The card moves optimistically in local state.
3. If the target lane has a default target status, the board calls the status move action immediately.
4. If the target lane is `Closed`, the board asks the user to choose `accepted`, `rejected`, or `withdrawn`, then saves.
5. If saving fails, the card returns to its previous status/lane and an inline board error appears.

Clicking a card title opens the detail page. Notes and richer editing remain on the detail page in the first pass.

## Domain And Persistence

The existing strict transition behavior should remain available for flows that still need lifecycle enforcement. The board needs a correction-capable status update path that permits moving backward and still records the change.

The new action should:

- Require the current signed-in user.
- Validate `applicationId`.
- Validate the requested exact status.
- Confirm the application belongs to the user.
- Update `applications.status`.
- Update `applications.updated_at`.
- Add a `status_changed` application event.
- Add an audit log entry.
- Revalidate `/dashboard/tracker` and the application detail route.

The timeline should make correction moves visible the same way forward moves are visible.

## Error Handling

- Invalid status values return an action error.
- Missing or unauthorized applications return an action error.
- Failed persistence reverts optimistic local state.
- The `Closed` lane requires explicit terminal status selection before saving.
- Empty tracker state keeps the existing user guidance and should offer the same add/track actions.

## Testing

Add focused tests for:

- Lane/status grouping.
- Default drop-target status resolution.
- `Closed` lane terminal status selection requirement.
- Correction-capable transition behavior allowing backward moves.
- Existing strict transition behavior remaining intact where still used.
- Board/table toggle rendering.
- Card rendering for public and external opportunities.

Run:

```bash
npm run test
npm run typecheck
npm run lint
```

## Out Of Scope

- Inline editing for notes, priority, deadlines, or opportunity details.
- Custom ordering persisted within a lane.
- Saved board filters.
- Bulk status updates.
- Keyboard drag-and-drop enhancements beyond basic accessible controls available from the chosen implementation.
