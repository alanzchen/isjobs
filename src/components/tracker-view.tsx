"use client";

import Link from "next/link";
import {
  BriefcaseBusiness,
  ChevronDown,
  Columns3,
  List,
  Plus,
  Search,
  SlidersHorizontal,
  TableProperties,
} from "lucide-react";
import {
  lazy,
  Suspense,
  useCallback,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";

import type {
  MoveApplicationStatusResult,
  UpdateTrackerTitlePreferenceResult,
} from "@/app/actions/applications";
import { TrackerTable } from "@/components/tracker-table";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { ApplicationRecord } from "@/lib/db/types";
import type { ApplicationStatus, TrackerTitlePreference } from "@/lib/domain-values";
import { cn } from "@/lib/utils";

type TrackerViewMode = "board" | "table";

const trackerViewModePreferenceKeyPrefix = "isjobs:tracker-view-mode:v1";
const trackerViewModePreferenceListeners = new Map<string, Set<() => void>>();

export function getTrackerViewModePreferenceKey(userId: string) {
  return `${trackerViewModePreferenceKeyPrefix}:${userId}`;
}

function readTrackerViewModePreference(storageKey: string): TrackerViewMode {
  try {
    const storedMode = window.localStorage.getItem(storageKey);
    return storedMode === "table" || storedMode === "board" ? storedMode : "board";
  } catch {
    return "board";
  }
}

function subscribeToTrackerViewModePreference(
  storageKey: string,
  onStoreChange: () => void,
) {
  const listeners = trackerViewModePreferenceListeners.get(storageKey) ?? new Set();
  listeners.add(onStoreChange);
  trackerViewModePreferenceListeners.set(storageKey, listeners);

  function handleStorage(event: StorageEvent) {
    if (event.key === storageKey || event.key === null) {
      onStoreChange();
    }
  }

  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener("storage", handleStorage);
    listeners.delete(onStoreChange);
    if (listeners.size === 0) {
      trackerViewModePreferenceListeners.delete(storageKey);
    }
  };
}

function persistTrackerViewModePreference(
  storageKey: string,
  mode: TrackerViewMode,
) {
  try {
    window.localStorage.setItem(storageKey, mode);
    for (const listener of trackerViewModePreferenceListeners.get(storageKey) ?? []) {
      listener();
    }
    return true;
  } catch {
    return false;
  }
}

function getDefaultTrackerViewMode(): TrackerViewMode {
  return "board";
}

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
  userId,
  initialTitlePreference,
  onMoveStatus,
  onTitlePreferenceChange,
}: {
  applications: ApplicationRecord[];
  seasonLabel: string;
  seasonSlug: string;
  userId: string;
  initialTitlePreference: TrackerTitlePreference;
  onMoveStatus: MoveApplicationStatus;
  onTitlePreferenceChange: UpdateTrackerTitlePreference;
}) {
  const viewModePreferenceKey = getTrackerViewModePreferenceKey(userId);
  const subscribeToViewModePreference = useCallback(
    (onStoreChange: () => void) =>
      subscribeToTrackerViewModePreference(viewModePreferenceKey, onStoreChange),
    [viewModePreferenceKey],
  );
  const getViewModePreferenceSnapshot = useCallback(
    () => readTrackerViewModePreference(viewModePreferenceKey),
    [viewModePreferenceKey],
  );
  const storedMode = useSyncExternalStore(
    subscribeToViewModePreference,
    getViewModePreferenceSnapshot,
    getDefaultTrackerViewMode,
  );
  const [volatileMode, setVolatileMode] = useState<{
    storageKey: string;
    mode: TrackerViewMode;
  } | null>(null);
  const mode = volatileMode?.storageKey === viewModePreferenceKey
    ? volatileMode.mode
    : storedMode;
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

  function changeMode(nextMode: TrackerViewMode) {
    if (nextMode === mode) {
      return;
    }

    if (persistTrackerViewModePreference(viewModePreferenceKey, nextMode)) {
      setVolatileMode(null);
      return;
    }

    setVolatileMode({ storageKey: viewModePreferenceKey, mode: nextMode });
  }

  if (applications.length === 0) {
    return (
      <section
        aria-labelledby="empty-tracker-title"
        className="rounded-md border bg-card px-5 py-8 text-center sm:p-10"
      >
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border-2 border-muted-foreground/50 text-muted-foreground">
          <BriefcaseBusiness className="h-8 w-8" aria-hidden="true" />
        </div>
        <h2 id="empty-tracker-title" className="mt-5 text-xl font-semibold">
          No applications yet
        </h2>
        <p className="mx-auto mt-2 max-w-xs text-sm leading-6 text-muted-foreground sm:text-base">
          Start with a public job or add one privately.
        </p>
        <div className="mx-auto mt-6 grid max-w-sm gap-2 sm:grid-cols-2">
          <Button asChild className="h-11 text-base sm:h-9 sm:text-sm">
            <Link href={`/seasons/${seasonSlug}`}>
              <Search className="h-4 w-4" />
              Browse public jobs
            </Link>
          </Button>
          <Button asChild variant="outline" className="h-11 text-base sm:h-9 sm:text-sm">
            <Link href={`/dashboard/jobs/new?private=true&season=${seasonSlug}`}>
              <Plus className="h-4 w-4" />
              Add private application
            </Link>
          </Button>
        </div>
      </section>
    );
  }

  return (
    <div className="grid gap-4">
      <div className="flex items-stretch justify-between gap-3 sm:items-start">
        <div
          role="group"
          aria-label="Tracker view"
          className="grid min-w-0 flex-1 grid-cols-2 rounded-md border bg-card p-1 sm:inline-grid sm:w-auto sm:flex-none"
        >
          <Button
            type="button"
            size="sm"
            variant="ghost"
            aria-pressed={mode === "board"}
            className={cn(
              "h-11 sm:h-8",
              mode === "board" &&
                "bg-muted text-foreground shadow-sm hover:bg-muted sm:bg-primary sm:text-primary-foreground sm:hover:bg-primary/90",
            )}
            onClick={() => changeMode("board")}
          >
            <Columns3 className="h-4 w-4" />
            Board
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            aria-pressed={mode === "table"}
            className={cn(
              "h-11 sm:h-8",
              mode === "table" &&
                "bg-muted text-foreground shadow-sm hover:bg-muted sm:bg-primary sm:text-primary-foreground sm:hover:bg-primary/90",
            )}
            onClick={() => changeMode("table")}
          >
            <List className="h-4 w-4 sm:hidden" aria-hidden="true" />
            <TableProperties className="hidden h-4 w-4 sm:block" aria-hidden="true" />
            <span className="sm:hidden">List</span>
            <span className="hidden sm:inline">Table</span>
          </Button>
        </div>

        <details className="group relative shrink-0 sm:hidden">
          <summary className="flex h-full min-h-11 cursor-pointer list-none items-center gap-2 rounded-md border bg-background px-3 text-sm font-medium transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            Display
            <ChevronDown
              className="h-4 w-4 transition-transform group-open:rotate-180"
              aria-hidden="true"
            />
          </summary>
          <div className="absolute right-0 z-20 mt-2 w-56 rounded-md border bg-card p-3 shadow-lg">
            <Label htmlFor="tracker-title-preference-mobile">Show first</Label>
            <Select
              id="tracker-title-preference-mobile"
              value={titlePreference}
              disabled={isTitlePreferencePending}
              aria-busy={isTitlePreferencePending}
              className="mt-2 h-11 text-base"
              onChange={(event) => {
                changeTitlePreference(event.currentTarget.value as TrackerTitlePreference);
              }}
            >
              <option value="job">Job title</option>
              <option value="university">University</option>
            </Select>
          </div>
        </details>

        <div className="hidden items-center gap-3 sm:flex sm:w-auto sm:justify-start">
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
