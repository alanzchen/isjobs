"use client";

import { Columns3, TableProperties } from "lucide-react";
import { lazy, Suspense, useState, useTransition } from "react";

import type {
  MoveApplicationStatusResult,
  UpdateTrackerTitlePreferenceResult,
} from "@/app/actions/applications";
import { TrackerTable } from "@/components/tracker-table";
import { Button } from "@/components/ui/button";
import type { ApplicationRecord } from "@/lib/db/types";
import type { ApplicationStatus, TrackerTitlePreference } from "@/lib/domain-values";

type TrackerViewMode = "board" | "table";

const LazyTrackerBoard = lazy(() =>
  import("@/components/tracker-board").then((module) => ({ default: module.TrackerBoard })),
);

type MoveApplicationStatus = (
  applicationId: string,
  requestedStatus: ApplicationStatus,
) => Promise<MoveApplicationStatusResult>;

type UpdateTrackerTitlePreference = (
  preference: TrackerTitlePreference,
) => Promise<UpdateTrackerTitlePreferenceResult>;

export function TrackerView({
  applications,
  seasonLabel,
  seasonSlug,
  initialTitlePreference,
  onMoveStatus,
  onTitlePreferenceChange,
}: {
  applications: ApplicationRecord[];
  seasonLabel: string;
  seasonSlug: string;
  initialTitlePreference: TrackerTitlePreference;
  onMoveStatus: MoveApplicationStatus;
  onTitlePreferenceChange: UpdateTrackerTitlePreference;
}) {
  const [mode, setMode] = useState<TrackerViewMode>("table");
  const [sourceTitlePreference, setSourceTitlePreference] = useState(initialTitlePreference);
  const [titlePreference, setTitlePreference] = useState(initialTitlePreference);
  const [titlePreferenceError, setTitlePreferenceError] = useState<string | null>(null);
  const [isTitlePreferencePending, startTitlePreferenceTransition] = useTransition();

  if (sourceTitlePreference !== initialTitlePreference) {
    setSourceTitlePreference(initialTitlePreference);
    setTitlePreference(initialTitlePreference);
    setTitlePreferenceError(null);
  }

  function changeTitlePreference(nextPreference: TrackerTitlePreference) {
    if (nextPreference === titlePreference || isTitlePreferencePending) {
      return;
    }

    const previousPreference = titlePreference;
    setTitlePreference(nextPreference);
    setTitlePreferenceError(null);
    startTitlePreferenceTransition(async () => {
      try {
        const result = await onTitlePreferenceChange(nextPreference);
        if (!result.ok) {
          setTitlePreference(previousPreference);
          setTitlePreferenceError(result.message);
        }
      } catch {
        setTitlePreference(previousPreference);
        setTitlePreferenceError("Unable to save title preference. Try again.");
      }
    });
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="grid w-full grid-cols-2 rounded-md border bg-card p-1 sm:inline-grid sm:w-auto">
          <Button
            type="button"
            size="sm"
            variant={mode === "board" ? "default" : "ghost"}
            aria-pressed={mode === "board"}
            onClick={() => setMode("board")}
          >
            <Columns3 className="h-4 w-4" />
            Board
          </Button>
          <Button
            type="button"
            size="sm"
            variant={mode === "table" ? "default" : "ghost"}
            aria-pressed={mode === "table"}
            onClick={() => setMode("table")}
          >
            <TableProperties className="h-4 w-4" />
            Table
          </Button>
        </div>
        <div className="flex w-full items-center justify-between gap-3 sm:w-auto sm:justify-start">
          <span className="text-sm font-medium text-muted-foreground">Main title</span>
          <div
            role="group"
            aria-label="Main title"
            className="grid grid-cols-2 rounded-md border bg-card p-1"
          >
            <Button
              type="button"
              size="sm"
              variant={titlePreference === "job" ? "default" : "ghost"}
              aria-pressed={titlePreference === "job"}
              disabled={isTitlePreferencePending}
              onClick={() => changeTitlePreference("job")}
            >
              Job title
            </Button>
            <Button
              type="button"
              size="sm"
              variant={titlePreference === "university" ? "default" : "ghost"}
              aria-pressed={titlePreference === "university"}
              disabled={isTitlePreferencePending}
              onClick={() => changeTitlePreference("university")}
            >
              University
            </Button>
          </div>
        </div>
      </div>

      {titlePreferenceError ? (
        <p
          role="alert"
          aria-live="assertive"
          className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
        >
          {titlePreferenceError}
        </p>
      ) : null}

      {mode === "board" ? (
        <Suspense
          fallback={(
            <div role="status" className="rounded-md border bg-card p-6 text-center text-sm text-muted-foreground">
              Loading board…
            </div>
          )}
        >
          <LazyTrackerBoard
            key={seasonSlug}
            applications={applications}
            onMoveStatus={onMoveStatus}
            seasonLabel={seasonLabel}
            seasonSlug={seasonSlug}
            titlePreference={titlePreference}
          />
        </Suspense>
      ) : (
        <TrackerTable
          applications={applications}
          seasonLabel={seasonLabel}
          seasonSlug={seasonSlug}
          titlePreference={titlePreference}
        />
      )}
    </div>
  );
}
