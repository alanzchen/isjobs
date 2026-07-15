import { describe, expect, it } from "vitest";

import type { ApplicationEventRecord } from "@/lib/db/types";
import {
  buildStatusChangeBody,
  coalesceTimelineEvents,
  paginateTimelineEventRows,
  splitStatusChangeBody,
} from "@/lib/timeline";

describe("application timeline display", () => {
  it("combines a status change with the note submitted at the same time", () => {
    const entries = coalesceTimelineEvents([
      event("note-1", "note", "Accepted offer!", "2026-05-07T02:32:58.200Z"),
      event("status-1", "status_changed", "interview -> accepted", "2026-05-07T02:32:58.000Z"),
      event("note-2", "note", "Earlier standalone note", "2026-05-07T01:00:00.000Z"),
    ]);

    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      id: "status-1",
      eventType: "status_changed",
      body: "interview -> accepted",
      note: "Accepted offer!",
    });
    expect(entries[1]).toMatchObject({
      id: "note-2",
      eventType: "note",
      body: "Earlier standalone note",
    });
  });

  it("keeps a note embedded in a status event for new timeline updates", () => {
    const body = buildStatusChangeBody("offer", "accepted", "Accepted offer!");

    expect(splitStatusChangeBody(body)).toEqual({
      statusChange: "offer -> accepted",
      label: "Status changed from Offer to Accepted",
      note: "Accepted offer!",
    });
  });

  it("turns archived status transitions into readable timeline copy", () => {
    expect(splitStatusChangeBody("campus_visit -> offer")).toMatchObject({
      label: "Status changed from Campus Visit to Offer",
    });
  });

  it("keeps a legacy pair on the earlier page when it crosses a raw-row boundary", () => {
    const first = event("first", "note", "First", "2026-05-07T03:00:00.000Z");
    const status = event("status", "status_changed", "interview -> offer", "2026-05-07T02:00:00.000Z");
    const note = event("note", "note", "Offer details", "2026-05-07T01:59:59.900Z");

    const firstPage = paginateTimelineEventRows({
      events: [first, status, note],
      hasPreviousOverlap: false,
      pageSize: 2,
    });
    const secondPage = paginateTimelineEventRows({
      events: [status, note],
      hasPreviousOverlap: true,
      pageSize: 2,
    });

    expect(firstPage).toMatchObject({
      entries: [expect.objectContaining({ id: "first" }), expect.objectContaining({ id: "status", note: "Offer details" })],
      hasNextPage: false,
    });
    expect(secondPage).toEqual({ entries: [], hasNextPage: false });
  });

  it("keeps an unpaired lookahead row for the next page", () => {
    const first = event("first", "note", "First", "2026-05-07T03:00:00.000Z");
    const second = event("second", "note", "Second", "2026-05-07T02:00:00.000Z");
    const third = event("third", "note", "Third", "2026-05-07T01:00:00.000Z");

    expect(paginateTimelineEventRows({
      events: [first, second, third],
      hasPreviousOverlap: false,
      pageSize: 2,
    })).toEqual({ entries: [first, second], hasNextPage: true });
    expect(paginateTimelineEventRows({
      events: [second, third],
      hasPreviousOverlap: true,
      pageSize: 2,
    })).toEqual({ entries: [third], hasNextPage: false });
  });
});

function event(
  id: string,
  eventType: string,
  body: string,
  occurredAt: string,
): ApplicationEventRecord {
  return {
    id,
    applicationId: "application-1",
    userId: "user-1",
    eventType,
    body,
    occurredAt,
  };
}
