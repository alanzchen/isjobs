"use client";

import { Columns3, TableProperties } from "lucide-react";
import { useState } from "react";

import type { MoveApplicationStatusResult } from "@/app/actions/applications";
import { TrackerBoard } from "@/components/tracker-board";
import { TrackerTable } from "@/components/tracker-table";
import { Button } from "@/components/ui/button";
import type { ApplicationRecord } from "@/lib/db/types";
import type { ApplicationStatus } from "@/lib/domain";

type TrackerViewMode = "board" | "table";

type MoveApplicationStatus = (
  applicationId: string,
  requestedStatus: ApplicationStatus,
) => Promise<MoveApplicationStatusResult>;

async function noopMoveStatus(): Promise<MoveApplicationStatusResult> {
  return { ok: true };
}

export function TrackerView({
  applications,
  onMoveStatus = noopMoveStatus,
}: {
  applications: ApplicationRecord[];
  onMoveStatus?: MoveApplicationStatus;
}) {
  const [mode, setMode] = useState<TrackerViewMode>("board");
  const boardStateKey = applications
    .map((application) => `${application.id}:${application.status}:${application.updatedAt}`)
    .join("|");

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
        <TrackerBoard key={boardStateKey} applications={applications} onMoveStatus={onMoveStatus} />
      ) : (
        <TrackerTable applications={applications} />
      )}
    </div>
  );
}
