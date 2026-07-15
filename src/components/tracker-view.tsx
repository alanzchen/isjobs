"use client";

import { Columns3, TableProperties } from "lucide-react";
import { lazy, Suspense, useState } from "react";

import type { MoveApplicationStatusResult } from "@/app/actions/applications";
import { TrackerTable } from "@/components/tracker-table";
import { Button } from "@/components/ui/button";
import type { ApplicationRecord } from "@/lib/db/types";
import type { ApplicationStatus } from "@/lib/domain-values";

type TrackerViewMode = "board" | "table";

const LazyTrackerBoard = lazy(() =>
  import("@/components/tracker-board").then((module) => ({ default: module.TrackerBoard })),
);

type MoveApplicationStatus = (
  applicationId: string,
  requestedStatus: ApplicationStatus,
) => Promise<MoveApplicationStatusResult>;

export function TrackerView({
  applications,
  onMoveStatus,
}: {
  applications: ApplicationRecord[];
  onMoveStatus: MoveApplicationStatus;
}) {
  const [mode, setMode] = useState<TrackerViewMode>("table");

  return (
    <div className="grid gap-4">
      <div className="flex justify-start">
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
      </div>

      {mode === "board" ? (
        <Suspense
          fallback={(
            <div role="status" className="rounded-md border bg-card p-6 text-center text-sm text-muted-foreground">
              Loading board…
            </div>
          )}
        >
          <LazyTrackerBoard applications={applications} onMoveStatus={onMoveStatus} />
        </Suspense>
      ) : (
        <TrackerTable applications={applications} />
      )}
    </div>
  );
}
