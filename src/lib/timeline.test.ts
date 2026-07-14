import { describe, expect, it } from "vitest";

import type { ApplicationEventRecord } from "@/lib/db/types";
import {
  buildStatusChangeBody,
  coalesceTimelineEvents,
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
