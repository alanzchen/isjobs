"use client";

import * as Dialog from "@radix-ui/react-dialog";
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
import type { ApplicationStatus, TrackerTitlePreference } from "@/lib/domain-values";
import {
  getApplicationDisplayTitles,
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
  seasonLabel,
  seasonSlug,
  titlePreference,
}: {
  applications: ApplicationRecord[];
  onMoveStatus: MoveApplicationStatus;
  seasonLabel: string;
  seasonSlug: string;
  titlePreference: TrackerTitlePreference;
}) {
  const [applications, setApplications] = useState(initialApplications);
  const [sourceApplications, setSourceApplications] = useState(initialApplications);
  const [activeApplicationId, setActiveApplicationId] = useState<string | null>(null);
  const [hoverLaneId, setHoverLaneId] = useState<TrackerLaneId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingTerminalMove, setPendingTerminalMove] = useState<PendingTerminalMove | null>(null);
  const [pendingApplicationIds, setPendingApplicationIds] = useState<Set<string>>(() => new Set());
  const [isPending, startTransition] = useTransition();

  if (!haveSameApplicationVersions(sourceApplications, initialApplications)) {
    setSourceApplications(initialApplications);
    setApplications(initialApplications);
  }

  const applicationsByLane = useMemo(() => {
    const groups: Record<TrackerLaneId, ApplicationRecord[]> = {
      watch: [],
      submitted: [],
      interview: [],
      campus_visit: [],
      closed: [],
    };
    for (const application of applications) {
      groups[getLaneForApplicationStatus(application.status).id].push(application);
    }
    return groups;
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
    const application = applications.find((candidate) => candidate.id === applicationId);
    if (!application || application.status === requestedStatus || pendingApplicationIds.has(applicationId)) {
      return;
    }
    const previousStatus = application.status;

    setError(null);
    setPendingApplicationIds((current) => new Set(current).add(applicationId));
    setApplications((currentApplications) => {
      return currentApplications.map((candidate) =>
        candidate.id === applicationId ? { ...candidate, status: requestedStatus } : candidate,
      );
    });

    try {
      const result = await onMoveStatus(applicationId, requestedStatus);
      if (!result.ok) {
        setApplications((currentApplications) =>
          currentApplications.map((candidate) =>
            candidate.id === applicationId ? { ...candidate, status: previousStatus } : candidate,
          ),
        );
        setError(result.message);
      }
    } catch {
      setApplications((currentApplications) =>
        currentApplications.map((candidate) =>
          candidate.id === applicationId ? { ...candidate, status: previousStatus } : candidate,
        ),
      );
      setError("Unable to update application status. Try again.");
    } finally {
      setPendingApplicationIds((current) => {
        const next = new Set(current);
        next.delete(applicationId);
        return next;
      });
    }
  }

  function confirmTerminalMove(requestedStatus: ApplicationStatus) {
    const move = pendingTerminalMove;
    setPendingTerminalMove(null);
    if (move) {
      startTransition(async () => {
        await commitMove(move.application.id, requestedStatus);
      });
    }
  }

  return (
    <div className="grid gap-3">
      {error ? (
        <div role="alert" aria-live="assertive" className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>{error}</p>
        </div>
      ) : null}

      <Dialog.Root
        open={Boolean(pendingTerminalMove)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setPendingTerminalMove(null);
          }
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-foreground/20" />
          <Dialog.Content
            aria-describedby="closed-status-description"
            className="fixed left-1/2 top-1/2 z-50 w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-md border bg-card p-4 shadow-xl"
          >
            <Dialog.Title className="text-base font-semibold">Choose final status</Dialog.Title>
            <Dialog.Description id="closed-status-description" className="mt-1 text-sm text-muted-foreground">
              {pendingTerminalMove
                ? getApplicationDisplayTitles(
                    pendingTerminalMove.application,
                    titlePreference,
                  ).primaryTitle
                : "Choose how this application closed."}
            </Dialog.Description>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {terminalApplicationStatuses.map((status) => (
                <Button
                  key={status}
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-11 text-sm sm:h-8 sm:text-xs"
                  disabled={isPending}
                  onClick={() => confirmTerminalMove(status)}
                >
                  {titleize(status)}
                </Button>
              ))}
              <Dialog.Close asChild>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-11 text-sm sm:h-8 sm:text-xs"
                  disabled={isPending}
                >
                  Cancel
                </Button>
              </Dialog.Close>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {applications.length === 0 ? (
        <div className="rounded-md border bg-card p-6 text-center text-sm text-muted-foreground">
          No opportunities in your {seasonLabel} tracker yet.
        </div>
      ) : null}

      <DragDropProvider onDragStart={handleDragStart} onDragOver={handleDragOver} onDragEnd={handleDragEnd}>
        <div
          aria-label={`${seasonLabel} application tracker board`}
          className="snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-md pb-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          role="region"
          tabIndex={0}
        >
          <div
            data-testid="tracker-lane-grid"
            className="grid w-max min-w-full grid-flow-col auto-cols-[19rem] gap-3 2xl:w-full 2xl:grid-flow-row 2xl:grid-cols-5"
          >
            {trackerLanes.map((lane) => (
              <TrackerLaneColumn
                key={lane.id}
                activeApplication={activeApplication}
                activeApplicationId={activeApplicationId}
                hoverLaneId={hoverLaneId}
                lane={lane}
                laneApplications={applicationsByLane[lane.id]}
                onMoveStatus={(applicationId, status) => void commitMove(applicationId, status)}
                pendingApplicationIds={pendingApplicationIds}
                seasonSlug={seasonSlug}
                titlePreference={titlePreference}
              />
            ))}
          </div>
        </div>

        <DragOverlay className="w-[19rem]" dropAnimation={null}>
          {activeApplication ? (
            <TrackerCard
              application={activeApplication}
              isDragPreview
              isDragging
              seasonSlug={seasonSlug}
              titlePreference={titlePreference}
            />
          ) : null}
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
  onMoveStatus,
  pendingApplicationIds,
  seasonSlug,
  titlePreference,
}: {
  activeApplication: ApplicationRecord | null;
  activeApplicationId: string | null;
  hoverLaneId: TrackerLaneId | null;
  lane: (typeof trackerLanes)[number];
  laneApplications: ApplicationRecord[];
  onMoveStatus: (applicationId: string, status: ApplicationStatus) => void;
  pendingApplicationIds: Set<string>;
  seasonSlug: string;
  titlePreference: TrackerTitlePreference;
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
        "grid min-h-[340px] snap-start content-start gap-3 rounded-md border bg-muted/25 p-3",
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
            isPending={pendingApplicationIds.has(application.id)}
            onMoveStatus={onMoveStatus}
            seasonSlug={seasonSlug}
            titlePreference={titlePreference}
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
  isPending,
  onMoveStatus,
  seasonSlug,
  titlePreference,
}: {
  activeApplicationId: string | null;
  application: ApplicationRecord;
  isPending: boolean;
  onMoveStatus: (applicationId: string, status: ApplicationStatus) => void;
  seasonSlug: string;
  titlePreference: TrackerTitlePreference;
}) {
  const { handleRef, isDragSource, ref } = useDraggable({
    id: application.id,
    type: TRACKER_CARD_DND_TYPE,
    disabled: isPending,
  });

  return (
    <TrackerCard
      ref={ref}
      application={application}
      dragHandleRef={handleRef}
      isDragging={isDragSource || activeApplicationId === application.id}
      isPending={isPending}
      onStatusChange={(status) => onMoveStatus(application.id, status)}
      statusDisabled={isPending}
      seasonSlug={seasonSlug}
      titlePreference={titlePreference}
    />
  );
}

function toApplicationId(id: unknown): string | null {
  if (id === null || id === undefined) {
    return null;
  }
  return String(id);
}

function haveSameApplicationVersions(
  currentApplications: ApplicationRecord[],
  nextApplications: ApplicationRecord[],
): boolean {
  return (
    currentApplications.length === nextApplications.length &&
    currentApplications.every((application, index) => {
      const nextApplication = nextApplications[index];
      return (
        nextApplication?.id === application.id &&
        nextApplication.status === application.status &&
        nextApplication.updatedAt === application.updatedAt
      );
    })
  );
}

function toLaneId(id: unknown): TrackerLaneId | null {
  if (id === null || id === undefined) {
    return null;
  }
  const laneId = String(id);
  return trackerLanes.some((lane) => lane.id === laneId) ? (laneId as TrackerLaneId) : null;
}
