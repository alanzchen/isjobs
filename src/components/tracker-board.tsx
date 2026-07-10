"use client";

import {
  DragDropProvider,
  DragOverlay,
  useDraggable,
  useDroppable,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/react";
import { AlertCircle } from "lucide-react";
import { useMemo, useState, useTransition } from "react";

import type { MoveApplicationStatusResult } from "@/app/actions/applications";
import { TrackerCard } from "@/components/tracker-card";
import { Button } from "@/components/ui/button";
import type { ApplicationRecord } from "@/lib/db/types";
import type { ApplicationStatus } from "@/lib/domain";
import {
  getApplicationTitle,
  getDefaultStatusForLane,
  getLaneForApplicationStatus,
  requiresTerminalStatusChoice,
  terminalApplicationStatuses,
  trackerLanes,
  type TrackerLaneId,
} from "@/lib/tracker-board";
import { cn, titleize } from "@/lib/utils";

type MoveApplicationStatus = (
  applicationId: string,
  requestedStatus: ApplicationStatus,
) => Promise<MoveApplicationStatusResult>;

type PendingTerminalMove = {
  application: ApplicationRecord;
};

const TRACKER_CARD_DND_TYPE = "tracker-card";

export function TrackerBoard({
  applications: initialApplications,
  onMoveStatus,
}: {
  applications: ApplicationRecord[];
  onMoveStatus: MoveApplicationStatus;
}) {
  const [applications, setApplications] = useState(initialApplications);
  const [activeApplicationId, setActiveApplicationId] = useState<string | null>(null);
  const [hoverLaneId, setHoverLaneId] = useState<TrackerLaneId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingTerminalMove, setPendingTerminalMove] = useState<PendingTerminalMove | null>(null);
  const [isPending, startTransition] = useTransition();

  const applicationsByLane = useMemo(() => {
    return trackerLanes.reduce<Record<TrackerLaneId, ApplicationRecord[]>>(
      (groups, lane) => {
        groups[lane.id] = applications.filter(
          (application) => getLaneForApplicationStatus(application.status).id === lane.id,
        );
        return groups;
      },
      {
        watch: [],
        prepare: [],
        submitted: [],
        interview: [],
        closed: [],
      },
    );
  }, [applications]);

  const activeApplication = activeApplicationId
    ? applications.find((application) => application.id === activeApplicationId) ?? null
    : null;

  function handleDragStart(event: DragStartEvent) {
    const applicationId = toApplicationId(event.operation.source?.id);
    if (applicationId) {
      setActiveApplicationId(applicationId);
    }
  }

  function handleDragOver(event: DragOverEvent) {
    setHoverLaneId(toLaneId(event.operation.target?.id));
  }

  function handleDragEnd(event: DragEndEvent) {
    const applicationId = toApplicationId(event.operation.source?.id);
    const laneId = toLaneId(event.operation.target?.id);

    if (!event.canceled && applicationId && laneId) {
      handleDrop(laneId, applicationId);
    }

    setActiveApplicationId(null);
    setHoverLaneId(null);
  }

  function handleDrop(laneId: TrackerLaneId, applicationId: string) {
    const application = applications.find((candidate) => candidate.id === applicationId);
    if (!application) {
      return;
    }

    const currentLane = getLaneForApplicationStatus(application.status).id;
    if (currentLane === laneId) {
      setActiveApplicationId(null);
      setHoverLaneId(null);
      return;
    }

    if (requiresTerminalStatusChoice(laneId)) {
      setPendingTerminalMove({ application });
      setActiveApplicationId(null);
      setHoverLaneId(null);
      return;
    }

    const requestedStatus = getDefaultStatusForLane(laneId);
    if (requestedStatus) {
      void commitMove(application.id, requestedStatus);
    }
    setActiveApplicationId(null);
    setHoverLaneId(null);
  }

  async function commitMove(applicationId: string, requestedStatus: ApplicationStatus) {
    const previousApplications = applications;
    const application = previousApplications.find((candidate) => candidate.id === applicationId);
    if (!application || application.status === requestedStatus) {
      return;
    }

    setError(null);
    setApplications((currentApplications) => {
      const movingApplication = currentApplications.find((candidate) => candidate.id === applicationId);
      if (!movingApplication) {
        return currentApplications;
      }
      return [
        { ...movingApplication, status: requestedStatus },
        ...currentApplications.filter((candidate) => candidate.id !== applicationId),
      ];
    });

    const result = await onMoveStatus(applicationId, requestedStatus);
    if (!result.ok) {
      setApplications(previousApplications);
      setError(result.message);
    }
  }

  function confirmTerminalMove(requestedStatus: ApplicationStatus) {
    const move = pendingTerminalMove;
    setPendingTerminalMove(null);
    if (move) {
      startTransition(() => {
        void commitMove(move.application.id, requestedStatus);
      });
    }
  }

  return (
    <div className="grid gap-3">
      {error ? (
        <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>{error}</p>
        </div>
      ) : null}

      {pendingTerminalMove ? (
        <div
          role="dialog"
          aria-labelledby="closed-status-title"
          className="rounded-md border bg-card p-3 shadow-sm"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 id="closed-status-title" className="text-sm font-semibold">
                Choose final status
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {getApplicationTitle(pendingTerminalMove.application)}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {terminalApplicationStatuses.map((status) => (
                <Button
                  key={status}
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isPending}
                  onClick={() => confirmTerminalMove(status)}
                >
                  {titleize(status)}
                </Button>
              ))}
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={isPending}
                onClick={() => setPendingTerminalMove(null)}
              >
                Cancel
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {applications.length === 0 ? (
        <div className="rounded-md border bg-card p-6 text-center text-sm text-muted-foreground">
          No tracked opportunities yet.
        </div>
      ) : null}

      <DragDropProvider onDragStart={handleDragStart} onDragOver={handleDragOver} onDragEnd={handleDragEnd}>
        <div className="overflow-x-auto pb-3">
          <div
            data-testid="tracker-lane-grid"
            className="grid w-max min-w-full grid-flow-col auto-cols-[19rem] gap-3"
          >
            {trackerLanes.map((lane) => (
              <TrackerLaneColumn
                key={lane.id}
                activeApplication={activeApplication}
                activeApplicationId={activeApplicationId}
                hoverLaneId={hoverLaneId}
                lane={lane}
                laneApplications={applicationsByLane[lane.id]}
              />
            ))}
          </div>
        </div>

        <DragOverlay className="w-[19rem]" dropAnimation={null}>
          {activeApplication ? <TrackerCard application={activeApplication} isDragging /> : null}
        </DragOverlay>
      </DragDropProvider>
    </div>
  );
}

function TrackerLaneColumn({
  activeApplication,
  activeApplicationId,
  hoverLaneId,
  lane,
  laneApplications,
}: {
  activeApplication: ApplicationRecord | null;
  activeApplicationId: string | null;
  hoverLaneId: TrackerLaneId | null;
  lane: (typeof trackerLanes)[number];
  laneApplications: ApplicationRecord[];
}) {
  const { isDropTarget, ref } = useDroppable({
    id: lane.id,
    accept: TRACKER_CARD_DND_TYPE,
  });
  const isDropPreviewVisible =
    hoverLaneId === lane.id &&
    activeApplication !== null &&
    getLaneForApplicationStatus(activeApplication.status).id !== lane.id;

  return (
    <section
      ref={ref}
      aria-labelledby={`tracker-lane-${lane.id}`}
      className={cn(
        "grid min-h-[340px] content-start gap-3 rounded-md border bg-muted/25 p-3",
        (isDropTarget || hoverLaneId === lane.id) && activeApplicationId && "border-primary/50 bg-primary/5",
      )}
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <h2 id={`tracker-lane-${lane.id}`} className="text-sm font-semibold">
            {lane.title}
          </h2>
          <span className="rounded-md border bg-background px-2 py-0.5 text-xs text-muted-foreground">
            {laneApplications.length}
          </span>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">{lane.description}</p>
      </div>

      <div className="grid gap-2">
        {isDropPreviewVisible ? (
          <div
            data-testid={`drop-preview-${lane.id}`}
            className="rounded-md border border-dashed border-primary/50 bg-primary/10 p-3 text-center text-xs font-medium text-primary shadow-inner"
          >
            Drop card here
          </div>
        ) : null}
        {laneApplications.map((application) => (
          <DraggableTrackerCard
            key={application.id}
            activeApplicationId={activeApplicationId}
            application={application}
          />
        ))}
        {laneApplications.length === 0 && !isDropPreviewVisible ? (
          <div className="rounded-md border border-dashed bg-background/60 p-3 text-center text-xs text-muted-foreground">
            No cards
          </div>
        ) : null}
      </div>
    </section>
  );
}

function DraggableTrackerCard({
  activeApplicationId,
  application,
}: {
  activeApplicationId: string | null;
  application: ApplicationRecord;
}) {
  const { isDragSource, ref } = useDraggable({
    id: application.id,
    type: TRACKER_CARD_DND_TYPE,
  });

  return (
    <TrackerCard
      ref={ref}
      application={application}
      isDragging={isDragSource || activeApplicationId === application.id}
    />
  );
}

function toApplicationId(id: unknown): string | null {
  if (id === null || id === undefined) {
    return null;
  }
  return String(id);
}

function toLaneId(id: unknown): TrackerLaneId | null {
  if (id === null || id === undefined) {
    return null;
  }
  const laneId = String(id);
  return trackerLanes.some((lane) => lane.id === laneId) ? (laneId as TrackerLaneId) : null;
}
