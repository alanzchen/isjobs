# Tracker Kanban Board Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a kanban-first tracker view with grouped workflow lanes, drag-and-drop status updates, correction-friendly status moves, and the existing table as a fallback.

**Architecture:** Keep `/dashboard/tracker` as the server data-loading route. Move tracker rendering into focused client and display components, with pure lane/status helpers in `src/lib/tracker-board.ts` and persistence through a non-redirecting server action.

**Tech Stack:** Next.js App Router, React 19, TypeScript, Tailwind CSS, Vitest, Testing Library, native HTML drag-and-drop.

---

## File Structure

- Create `src/lib/tracker-board.ts`: lane definitions, lane lookup, default drop status, card title/organization helpers.
- Create `src/lib/tracker-board.test.ts`: pure tests for lane mapping and drop status behavior.
- Modify `src/lib/domain.ts`: add correction-capable status transition helper while keeping `nextApplicationStatus` strict.
- Modify `src/lib/domain.test.ts`: prove backward correction moves are allowed only through the new helper.
- Modify `src/lib/db/queries.ts`: add `moveApplicationStatus` that permits correction moves and logs events.
- Modify `src/app/actions/applications.ts`: add `moveApplicationStatusAction` that returns a result object and does not redirect.
- Create `src/components/tracker-table.tsx`: extracted current table fallback.
- Create `src/components/tracker-card.tsx`: compact card for board lanes.
- Create `src/components/tracker-board.tsx`: native drag-and-drop board with optimistic state and Closed confirmation.
- Create `src/components/tracker-view.tsx`: client Board/Table segmented control.
- Create `src/components/tracker-view.test.tsx`: render tests for board/table toggle and public/external cards.
- Modify `src/app/dashboard/tracker/page.tsx`: pass applications to `TrackerView`.

## Task 1: Pure Lane And Correction Helpers

**Files:**
- Create: `src/lib/tracker-board.test.ts`
- Create: `src/lib/tracker-board.ts`
- Modify: `src/lib/domain.ts`
- Modify: `src/lib/domain.test.ts`

- [ ] **Step 1: Write failing lane tests**

```ts
import { describe, expect, it } from "vitest";

import {
  getDefaultStatusForLane,
  getLaneForApplicationStatus,
  requiresTerminalStatusChoice,
  trackerLanes,
} from "@/lib/tracker-board";

describe("tracker board lanes", () => {
  it("groups exact application statuses into workflow lanes", () => {
    expect(getLaneForApplicationStatus("saved").id).toBe("watch");
    expect(getLaneForApplicationStatus("preparing").id).toBe("prepare");
    expect(getLaneForApplicationStatus("applied").id).toBe("submitted");
    expect(getLaneForApplicationStatus("screening").id).toBe("submitted");
    expect(getLaneForApplicationStatus("interview").id).toBe("interview");
    expect(getLaneForApplicationStatus("campus_visit").id).toBe("interview");
    expect(getLaneForApplicationStatus("offer").id).toBe("interview");
    expect(getLaneForApplicationStatus("accepted").id).toBe("closed");
    expect(getLaneForApplicationStatus("rejected").id).toBe("closed");
    expect(getLaneForApplicationStatus("withdrawn").id).toBe("closed");
  });

  it("resolves default statuses for non-terminal drop targets", () => {
    expect(getDefaultStatusForLane("watch")).toBe("saved");
    expect(getDefaultStatusForLane("prepare")).toBe("preparing");
    expect(getDefaultStatusForLane("submitted")).toBe("applied");
    expect(getDefaultStatusForLane("interview")).toBe("interview");
    expect(getDefaultStatusForLane("closed")).toBeUndefined();
  });

  it("marks only the closed lane as requiring a terminal status choice", () => {
    expect(requiresTerminalStatusChoice("closed")).toBe(true);
    expect(requiresTerminalStatusChoice("interview")).toBe(false);
    expect(trackerLanes.map((lane) => lane.id)).toEqual([
      "watch",
      "prepare",
      "submitted",
      "interview",
      "closed",
    ]);
  });
});
```

- [ ] **Step 2: Write failing correction test**

Add this test to `src/lib/domain.test.ts` inside `describe("application lifecycle", ...)`:

```ts
it("allows tracker correction moves without changing the strict lifecycle rule", () => {
  expect(correctApplicationStatus("interview", "applied")).toBe("applied");
  expect(correctApplicationStatus("accepted", "saved")).toBe("saved");
  expect(() => nextApplicationStatus("interview", "applied")).toThrow(
    "Cannot move an application from interview back to applied",
  );
});
```

Also import `correctApplicationStatus` from `@/lib/domain`.

- [ ] **Step 3: Run focused tests and verify RED**

Run: `npm run test -- src/lib/tracker-board.test.ts src/lib/domain.test.ts`

Expected: FAIL because `@/lib/tracker-board` and `correctApplicationStatus` do not exist.

- [ ] **Step 4: Implement pure helpers**

Add `src/lib/tracker-board.ts`:

```ts
import type { ApplicationRecord } from "@/lib/db/types";
import type { ApplicationStatus } from "@/lib/domain";

export type TrackerLaneId = "watch" | "prepare" | "submitted" | "interview" | "closed";

export type TrackerLane = {
  id: TrackerLaneId;
  title: string;
  description: string;
  statuses: ApplicationStatus[];
  defaultStatus?: ApplicationStatus;
};

export const terminalApplicationStatuses = ["accepted", "rejected", "withdrawn"] as const;

export const trackerLanes: TrackerLane[] = [
  { id: "watch", title: "Watch", description: "Saved opportunities", statuses: ["saved"], defaultStatus: "saved" },
  { id: "prepare", title: "Prepare", description: "Materials in progress", statuses: ["preparing"], defaultStatus: "preparing" },
  { id: "submitted", title: "Submitted", description: "Applications sent or under screen", statuses: ["applied", "screening"], defaultStatus: "applied" },
  { id: "interview", title: "Interview", description: "Active interview pipeline", statuses: ["interview", "campus_visit", "offer"], defaultStatus: "interview" },
  { id: "closed", title: "Closed", description: "Final outcomes", statuses: ["accepted", "rejected", "withdrawn"] },
];

export function getLaneForApplicationStatus(status: ApplicationStatus): TrackerLane {
  const lane = trackerLanes.find((candidate) => candidate.statuses.includes(status));
  if (!lane) {
    throw new Error(`Unsupported application status: ${status}`);
  }
  return lane;
}

export function getDefaultStatusForLane(laneId: TrackerLaneId): ApplicationStatus | undefined {
  return trackerLanes.find((lane) => lane.id === laneId)?.defaultStatus;
}

export function requiresTerminalStatusChoice(laneId: TrackerLaneId): boolean {
  return laneId === "closed";
}

export function getApplicationTitle(application: ApplicationRecord): string {
  return application.job?.positionName || application.externalTitle || "Untitled opportunity";
}

export function getApplicationOrganization(application: ApplicationRecord): string {
  return application.job?.university || application.externalOrganization || "External opportunity";
}
```

Add to `src/lib/domain.ts`:

```ts
export function correctApplicationStatus(
  _current: ApplicationStatus,
  requested: ApplicationStatus,
): ApplicationStatus {
  return requested;
}
```

- [ ] **Step 5: Run focused tests and verify GREEN**

Run: `npm run test -- src/lib/tracker-board.test.ts src/lib/domain.test.ts`

Expected: PASS.

## Task 2: Correction-Capable Persistence

**Files:**
- Modify: `src/lib/db/queries.ts`
- Modify: `src/app/actions/applications.ts`

- [ ] **Step 1: Add persistence function**

In `src/lib/db/queries.ts`, import `correctApplicationStatus` from `@/lib/domain` and add:

```ts
export async function moveApplicationStatus({
  applicationId,
  userId,
  requestedStatus,
  note = "",
}: {
  applicationId: string;
  userId: string;
  requestedStatus: ApplicationStatus;
  note?: string;
}): Promise<void> {
  const application = await getApplicationForUser(applicationId, userId);
  if (!application) {
    throw new Error("Application not found");
  }

  const status = correctApplicationStatus(application.status, requestedStatus);
  if (status === application.status && !note.trim()) {
    return;
  }

  const sql = getSql();
  await sql`
    update applications
    set status = ${status}, notes = coalesce(nullif(${note}, ''), notes), updated_at = now()
    where id = ${applicationId}
      and user_id = ${userId}
  `;
  await addApplicationEvent(
    applicationId,
    userId,
    "status_changed",
    buildStatusChangeBody(application.status, status, note),
  );
  await addAuditLog(userId, "application.status_moved", "application", applicationId, {
    from: application.status,
    to: status,
    correctionAllowed: true,
  });
}
```

- [ ] **Step 2: Add non-redirecting server action**

In `src/app/actions/applications.ts`, import `moveApplicationStatus`, add an exported result type, and add:

```ts
export type MoveApplicationStatusResult =
  | { ok: true }
  | { ok: false; message: string };

export async function moveApplicationStatusAction(
  applicationId: string,
  requestedStatus: (typeof applicationStatuses)[number],
): Promise<MoveApplicationStatusResult> {
  const user = await requireUser();
  if (!applicationStatuses.includes(requestedStatus)) {
    return { ok: false, message: "Invalid application status" };
  }

  try {
    await moveApplicationStatus({
      applicationId,
      userId: user.id,
      requestedStatus,
    });
    revalidatePath(`/dashboard/tracker/${applicationId}`);
    revalidatePath("/dashboard/tracker");
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Unable to move application status",
    };
  }
}
```

- [ ] **Step 3: Run typecheck for persistence code**

Run: `npm run typecheck`

Expected: PASS.

## Task 3: Tracker UI Components

**Files:**
- Create: `src/components/tracker-table.tsx`
- Create: `src/components/tracker-card.tsx`
- Create: `src/components/tracker-board.tsx`
- Create: `src/components/tracker-view.tsx`
- Modify: `src/app/dashboard/tracker/page.tsx`

- [ ] **Step 1: Write failing render tests**

Create `src/components/tracker-view.test.tsx` with tests that render `TrackerView`, assert lane headings, assert exact status badges, click `Table`, and assert the fallback table headers.

- [ ] **Step 2: Run render tests and verify RED**

Run: `npm run test -- src/components/tracker-view.test.tsx`

Expected: FAIL because `TrackerView` does not exist.

- [ ] **Step 3: Extract table fallback**

Create `src/components/tracker-table.tsx` by moving the existing table markup out of `src/app/dashboard/tracker/page.tsx`. Export `TrackerTable({ applications })`.

- [ ] **Step 4: Add compact card component**

Create `src/components/tracker-card.tsx`. It receives one `ApplicationRecord`, renders title, organization, source badge, exact status, priority, deadline, and truncated notes. It accepts drag props from the board.

- [ ] **Step 5: Add board component**

Create `src/components/tracker-board.tsx` as a client component. It groups local application state by `trackerLanes`, uses native `draggable`, handles drop targets, shows a terminal status chooser for `closed`, calls `moveApplicationStatusAction`, and reverts state on action failure.

- [ ] **Step 6: Add view switcher**

Create `src/components/tracker-view.tsx` as a client component with `Board` and `Table` buttons. Default state is `board`.

- [ ] **Step 7: Wire the route**

Update `src/app/dashboard/tracker/page.tsx` so it imports `TrackerView`, keeps the header and action buttons, and renders `<TrackerView applications={applications} />`.

- [ ] **Step 8: Run render tests and verify GREEN**

Run: `npm run test -- src/components/tracker-view.test.tsx`

Expected: PASS.

## Task 4: Verification And Cleanup

**Files:**
- Review all touched files.

- [ ] **Step 1: Run all tests**

Run: `npm run test`

Expected: PASS.

- [ ] **Step 2: Run typecheck**

Run: `npm run typecheck`

Expected: PASS.

- [ ] **Step 3: Run lint**

Run: `npm run lint`

Expected: PASS.

- [ ] **Step 4: Build**

Run: `npm run build`

Expected: PASS.

- [ ] **Step 5: Manual browser smoke**

Run: `npm run dev`, open `/dashboard/tracker`, verify Board is the default, Table toggle works, cards render in grouped lanes, and dragging into Closed requires selecting Accepted, Rejected, or Withdrawn.

## Plan Self-Review

- Spec coverage: Board/Table toggle, grouped lanes, exact status badges, drag-and-drop, backward corrections, Closed chooser, optimistic revert, server action persistence, and tests are covered.
- Placeholder scan: No placeholder tasks are present.
- Type consistency: `TrackerLaneId`, `ApplicationStatus`, `ApplicationRecord`, and action result names are introduced before use and match the implementation tasks.
- Repository state: `/Users/alan/Developer/isjobs` is not a git repository, so this plan omits commit commands.
