import type { ApplicationEventRecord } from "@/lib/db/types";
import { titleize } from "@/lib/utils";

export type TimelineEntry = ApplicationEventRecord & {
  note?: string;
};

const PAIRED_EVENT_WINDOW_MS = 5_000;

export function buildStatusChangeBody(fromStatus: string, toStatus: string, note: string): string {
  const statusChange = `${fromStatus} -> ${toStatus}`;
  const trimmedNote = note.trim();
  return trimmedNote ? `${statusChange}\n${trimmedNote}` : statusChange;
}

export function splitStatusChangeBody(body: string): { statusChange: string; label: string; note: string } {
  const [statusChange = "", ...noteLines] = body.split(/\r?\n/);
  const [fromStatus, toStatus] = statusChange.split(/\s*->\s*/, 2);
  return {
    statusChange,
    label:
      fromStatus && toStatus
        ? `Status changed from ${titleize(fromStatus)} to ${titleize(toStatus)}`
        : titleize(statusChange || "Status changed"),
    note: noteLines.join("\n").trim(),
  };
}

export function coalesceTimelineEvents(events: ApplicationEventRecord[]): TimelineEntry[] {
  const entries: TimelineEntry[] = [];
  const consumed = new Set<string>();

  for (let index = 0; index < events.length; index += 1) {
    const event = events[index];
    if (consumed.has(event.id)) {
      continue;
    }

    const adjacent = events[index + 1];
    const paired = findPairedStatusAndNote(event, adjacent);
    if (paired) {
      consumed.add(paired.note.id);
      consumed.add(paired.status.id);
      entries.push({
        ...paired.status,
        note: paired.note.body,
      });
      continue;
    }

    entries.push(event);
  }

  return entries;
}

/**
 * Builds one display page from a raw-event window that contains an optional
 * previous row, `pageSize` current rows, and up to two lookahead rows. The
 * overlap keeps a legacy status/note pair together when it straddles an
 * offset boundary without loading the full timeline.
 */
export function paginateTimelineEventRows({
  events,
  hasPreviousOverlap,
  pageSize,
}: {
  events: ApplicationEventRecord[];
  hasPreviousOverlap: boolean;
  pageSize: number;
}): { entries: TimelineEntry[]; hasNextPage: boolean } {
  const currentStart = hasPreviousOverlap ? 1 : 0;
  const currentRows = events.slice(currentStart, currentStart + pageSize);
  const firstLookahead = events[currentStart + pageSize];
  const secondLookahead = events[currentStart + pageSize + 1];
  const lastCurrent = currentRows.at(-1);
  const lookaheadPairsWithCurrent = Boolean(
    firstLookahead &&
      lastCurrent &&
      coalesceTimelineEvents([lastCurrent, firstLookahead]).length === 1,
  );
  const visibleWindow = [
    ...(hasPreviousOverlap && events[0] ? [events[0]] : []),
    ...currentRows,
    ...(firstLookahead ? [firstLookahead] : []),
  ];
  const entries = coalesceTimelineEvents(visibleWindow);

  if (hasPreviousOverlap && events[0]) {
    entries.shift();
  }
  if (firstLookahead && !lookaheadPairsWithCurrent) {
    entries.pop();
  }

  return {
    entries,
    hasNextPage: Boolean(
      firstLookahead && (!lookaheadPairsWithCurrent || secondLookahead),
    ),
  };
}

function findPairedStatusAndNote(
  first: ApplicationEventRecord,
  second: ApplicationEventRecord | undefined,
): { status: ApplicationEventRecord; note: ApplicationEventRecord } | undefined {
  if (!second || !occurredTogether(first, second)) {
    return undefined;
  }

  if (first.eventType === "status_changed" && second.eventType === "note") {
    return { status: first, note: second };
  }

  if (first.eventType === "note" && second.eventType === "status_changed") {
    return { status: second, note: first };
  }

  return undefined;
}

function occurredTogether(first: ApplicationEventRecord, second: ApplicationEventRecord): boolean {
  const firstTime = new Date(first.occurredAt).getTime();
  const secondTime = new Date(second.occurredAt).getTime();
  return Math.abs(firstTime - secondTime) <= PAIRED_EVENT_WINDOW_MS;
}
