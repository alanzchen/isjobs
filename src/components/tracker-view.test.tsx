import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Suspense, startTransition, useEffect, useState, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TrackerView } from "@/components/tracker-view";
import type { ApplicationRecord } from "@/lib/db/types";

const dndKit = vi.hoisted(() => ({
  mountCount: 0,
  providerProps: [] as Array<{
    onDragStart?: (event: DndKitEvent) => void;
    onDragOver?: (event: DndKitEvent) => void;
    onDragEnd?: (event: DndKitEvent) => void;
  }>,
}));

vi.mock("@dnd-kit/react", () => ({
  DragDropProvider: ({
    children,
    onDragStart,
    onDragOver,
    onDragEnd,
  }: {
    children: ReactNode;
    onDragStart?: (event: DndKitEvent) => void;
    onDragOver?: (event: DndKitEvent) => void;
    onDragEnd?: (event: DndKitEvent) => void;
  }) => {
    useEffect(() => {
      dndKit.mountCount += 1;
    }, []);
    dndKit.providerProps.push({ onDragStart, onDragOver, onDragEnd });
    return <div data-testid="dnd-kit-provider">{children}</div>;
  },
  DragOverlay: ({ children }: { children: ReactNode }) => <div data-testid="dnd-kit-overlay">{children}</div>,
  useDraggable: () => ({
    draggable: {},
    handleRef: vi.fn(),
    isDragging: false,
    isDropping: false,
    isDragSource: false,
    ref: vi.fn(),
  }),
  useDroppable: () => ({
    droppable: {},
    isDropTarget: false,
    ref: vi.fn(),
  }),
}));

const applications: ApplicationRecord[] = [
  {
    id: "app_public",
    userId: "user_1",
    jobId: "job_1",
    seasonSlug: "2026",
    seasonName: "2026-27 Job Market",
    externalTitle: "",
    externalOrganization: "",
    externalUrl: "",
    status: "saved",
    priority: "high",
    deadline: "2026-10-01",
    notes: "Ask advisor about fit.",
    job: {
      slug: "assistant-professor-information-systems",
      positionName: "Assistant Professor in Information Systems",
      university: "University of Minnesota",
      region: "North America",
      status: "published",
    },
    createdAt: "2026-05-01T00:00:00.000Z",
    updatedAt: "2026-05-01T00:00:00.000Z",
  },
  {
    id: "app_external",
    userId: "user_1",
    jobId: null,
    seasonSlug: "2026",
    seasonName: "2026-27 Job Market",
    externalTitle: "Open Rank Faculty in AI",
    externalOrganization: "Private Tech Institute",
    externalUrl: "https://example.edu/jobs/private",
    status: "campus_visit",
    priority: "medium",
    deadline: "",
    notes: "",
    job: null,
    createdAt: "2026-05-02T00:00:00.000Z",
    updatedAt: "2026-05-02T00:00:00.000Z",
  },
];

const successfulMove = vi.fn(async () => ({ ok: true as const }));
const successfulTitlePreferenceChange = vi.fn(async () => ({ ok: true as const }));

function trackerViewElement(
  overrides: Partial<Parameters<typeof TrackerView>[0]> = {},
) {
  return (
    <TrackerView
      applications={applications}
      seasonLabel="2026-27"
      seasonSlug="2026"
      initialTitlePreference="job"
      onMoveStatus={successfulMove}
      onTitlePreferenceChange={successfulTitlePreferenceChange}
      {...overrides}
    />
  );
}

describe("TrackerView", () => {
  beforeEach(() => {
    dndKit.mountCount = 0;
    dndKit.providerProps.length = 0;
    successfulMove.mockClear();
    successfulTitlePreferenceChange.mockClear();
  });

  it("renders the lightweight table by default without loading drag and drop", () => {
    render(trackerViewElement());

    expect(screen.getByRole("button", { name: /List\s*Table/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Board" })).toHaveAttribute("aria-pressed", "false");
    const viewGroup = screen.getByRole("group", { name: "Tracker view" });
    expect(viewGroup.parentElement).toHaveClass("flex", "items-stretch", "sm:items-start");
    const displayDetails = screen.getByText("Display").closest("details");
    expect(displayDetails?.querySelector("summary")).toHaveClass("h-full", "min-h-11");
    expect(screen.getByText("Display")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Main title" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Job title" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "University" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.getByTestId("tracker-table")).toBeInTheDocument();
    expect(screen.queryByTestId("dnd-kit-provider")).not.toBeInTheDocument();
    expect(dndKit.mountCount).toBe(0);
  });

  it("loads the kanban board on demand with grouped lanes and exact status badges", async () => {
    render(trackerViewElement());

    expect(screen.queryByTestId("dnd-kit-provider")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Board" }));
    expect(await screen.findByTestId("dnd-kit-provider")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Board" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("heading", { name: "Watch & Prepare" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Prepare" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Submitted" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Interview" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Campus Visit" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Closed" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "2026-27 application tracker board" })).toHaveAttribute(
      "tabindex",
      "0",
    );
    expect(screen.getByTestId("tracker-lane-grid")).toHaveClass(
      "grid-flow-col",
      "auto-cols-[19rem]",
      "2xl:w-full",
      "2xl:grid-flow-row",
      "2xl:grid-cols-5",
    );

    const publicCard = screen.getByTestId("tracker-card-app_public");
    expect(publicCard).toHaveClass("min-w-0");
    expect(within(publicCard).getByText("Assistant Professor in Information Systems")).toBeInTheDocument();
    expect(within(publicCard).getByText("University of Minnesota")).toBeInTheDocument();
    expect(within(publicCard).getByText("Public database")).toBeInTheDocument();
    expect(within(publicCard).getAllByText("Saved")[0]).toBeInTheDocument();
    expect(within(publicCard).getByRole("button", { name: /Move Assistant Professor in Information Systems/i })).toBeInTheDocument();
    expect(within(publicCard).getByRole("combobox", { name: /Change status for Assistant Professor in Information Systems/i })).toBeInTheDocument();

    const externalCard = screen.getByTestId("tracker-card-app_external");
    expect(
      within(screen.getByRole("region", { name: "Campus Visit" })).getByTestId(
        "tracker-card-app_external",
      ),
    ).toBe(externalCard);
    expect(within(externalCard).getByText("Open Rank Faculty in AI")).toBeInTheDocument();
    expect(within(externalCard).getByText("Private Tech Institute")).toBeInTheDocument();
    expect(within(externalCard).getByText("External")).toBeInTheDocument();
    expect(within(externalCard).getAllByText("Campus Visit")[0]).toBeInTheDocument();
  });

  it("preserves the drag handle and status control in the lifted card preview", async () => {
    render(trackerViewElement());
    fireEvent.click(screen.getByRole("button", { name: "Board" }));
    await screen.findByTestId("dnd-kit-provider");

    act(() => {
      dndKit.providerProps[0]?.onDragStart?.(createDndKitEvent("app_public"));
    });

    const overlay = screen.getByTestId("dnd-kit-overlay");
    const preview = within(overlay).getByTestId(
      "tracker-card-app_public-drag-preview",
    );
    expect(preview).toHaveAttribute("aria-hidden", "true");
    expect(preview).toHaveAttribute("inert");
    expect(
      within(preview).getByRole("button", {
        hidden: true,
        name: "Move Assistant Professor in Information Systems",
      }),
    ).toBeInTheDocument();
    const statusSelect = within(preview).getByRole("combobox", {
      hidden: true,
      name: "Change status for Assistant Professor in Information Systems",
    });
    expect(statusSelect).toBeDisabled();
    expect(statusSelect).toHaveValue("saved");
    expect(statusSelect).toHaveAttribute(
      "id",
      "tracker-status-app_public-drag-preview",
    );
  });

  it("switches back to the table view", async () => {
    render(trackerViewElement());

    fireEvent.click(screen.getByRole("button", { name: "Board" }));
    await screen.findByTestId("dnd-kit-provider");
    fireEvent.click(screen.getByRole("button", { name: /List\s*Table/ }));

    expect(screen.getByRole("button", { name: /List\s*Table/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("columnheader", { name: "Opportunity" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Deadline" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Priority:High" })).toBeInTheDocument();

    const trackerTable = screen.getByTestId("tracker-table");
    expect(trackerTable).toHaveClass("block", "sm:table");
    const publicCard = within(trackerTable).getByTestId("tracker-table-row-app_public");
    expect(within(publicCard).getByRole("link", { name: "Assistant Professor in Information Systems" })).toHaveAttribute(
      "href",
      "/dashboard/tracker/app_public?season=2026",
    );
    expect(within(publicCard).getByText("University of Minnesota")).toBeInTheDocument();
    expect(within(publicCard).getByText("Public database")).toBeInTheDocument();
    expect(within(publicCard).getAllByText("Saved").length).toBeGreaterThan(0);
    expect(within(publicCard).getByText("High")).toBeInTheDocument();
    expect(within(publicCard).getByText("Oct 1, 2026")).toBeInTheDocument();
    expect(within(publicCard).getByRole("link", { name: "Public post" })).toHaveAttribute(
      "href",
      "/jobs/assistant-professor-information-systems",
    );

    const mobileSummary = within(publicCard).getByTestId("tracker-mobile-summary-app_public");
    expect(mobileSummary).toHaveClass("sm:hidden");
    expect(within(mobileSummary).getByText("Saved")).toBeInTheDocument();
    expect(within(mobileSummary).getByText("High priority")).toBeInTheDocument();
    expect(within(mobileSummary).getByText("Oct 1")).toBeInTheDocument();
    expect(mobileSummary).toHaveTextContent("Status: Saved");
    expect(mobileSummary).toHaveTextContent("Deadline: Oct 1");
  });

  it("changes the show-first preference from the compact mobile display control", async () => {
    const onTitlePreferenceChange = vi.fn().mockResolvedValue({ ok: true });
    render(trackerViewElement({ onTitlePreferenceChange }));

    const preferenceSelect = screen.getByLabelText("Show first");
    expect(preferenceSelect).toHaveClass("h-11", "text-base");
    fireEvent.change(preferenceSelect, { target: { value: "university" } });

    await waitFor(() => {
      expect(onTitlePreferenceChange).toHaveBeenCalledWith("university");
    });
    expect(
      within(screen.getByTestId("tracker-table-row-app_public")).getByRole("link", {
        name: "University of Minnesota",
      }),
    ).toBeInTheDocument();
  });

  it("reconciles refreshed application props without remounting the board", async () => {
    const { rerender } = render(trackerViewElement());
    fireEvent.click(screen.getByRole("button", { name: "Board" }));
    await screen.findByTestId("dnd-kit-provider");
    expect(dndKit.mountCount).toBe(1);

    const refreshedApplications = applications.map((application) =>
      application.id === "app_public"
        ? {
            ...application,
            status: "applied" as const,
            updatedAt: "2026-05-03T00:00:00.000Z",
          }
        : application,
    );
    rerender(trackerViewElement({ applications: refreshedApplications }));

    await waitFor(() => {
      expect(
        screen.getByRole("combobox", {
          name: /Change status for Assistant Professor in Information Systems/i,
        }),
      ).toHaveValue("applied");
    });
    expect(dndKit.mountCount).toBe(1);
  });

  it("refreshes joined public-job fields without an application version change", async () => {
    const { rerender } = render(trackerViewElement());
    fireEvent.click(screen.getByRole("button", { name: "Board" }));
    await screen.findByTestId("dnd-kit-provider");

    const refreshedApplications = applications.map((application) =>
      application.id === "app_public"
        ? {
            ...application,
            job: {
              ...application.job!,
              positionName: "Revised faculty title",
              university: "Revised University",
              status: "archived" as const,
            },
          }
        : application,
    );
    rerender(trackerViewElement({ applications: refreshedApplications }));

    const card = screen.getByTestId("tracker-card-app_public");
    expect(within(card).getByRole("link", { name: "Revised faculty title" })).toBeInTheDocument();
    expect(within(card).getByText("Revised University")).toBeInTheDocument();
    expect(within(card).getByText("Listing unpublished")).toBeInTheDocument();
    expect(within(card).queryByText("Assistant Professor in Information Systems")).not.toBeInTheDocument();
    expect(dndKit.mountCount).toBe(1);
  });

  it.each(["failure result", "exception"])(
    "preserves independent pending moves and refreshed records after a %s",
    async (failure) => {
      let failPublicMove: (() => void) | undefined;
      let finishExternalMove: (() => void) | undefined;
      const onMoveStatus = vi.fn((applicationId: string) =>
        new Promise<{ ok: true } | { ok: false; message: string }>((resolve, reject) => {
          if (applicationId === "app_public") {
            failPublicMove = () => failure === "exception"
              ? reject(new Error("network detail"))
              : resolve({ ok: false, message: "The status could not be saved." });
          } else {
            finishExternalMove = () => resolve({ ok: true });
          }
        }),
      );
      const { rerender } = render(trackerViewElement({ onMoveStatus }));
      fireEvent.click(screen.getByRole("button", { name: "Board" }));
      await screen.findByTestId("dnd-kit-provider");

      fireEvent.change(
        screen.getByRole("combobox", { name: /Change status for Assistant Professor/i }),
        { target: { value: "applied" } },
      );
      fireEvent.change(
        screen.getByRole("combobox", { name: /Change status for Open Rank Faculty/i }),
        { target: { value: "interview" } },
      );

      // A refresh can include another client's status correction and a public
      // listing edit while both of this board's saves are still outstanding.
      const refreshedApplications = applications.map((application) =>
        application.id === "app_public"
          ? {
              ...application,
              status: "screening" as const,
              updatedAt: "2026-05-03T00:00:00.000Z",
              job: { ...application.job!, positionName: "Refreshed faculty title" },
            }
          : application,
      );
      rerender(trackerViewElement({ applications: refreshedApplications, onMoveStatus }));

      const publicStatus = screen.getByRole("combobox", { name: /Change status for Refreshed faculty/i });
      const externalStatus = screen.getByRole("combobox", { name: /Change status for Open Rank Faculty/i });
      expect(publicStatus).toHaveValue("applied");
      expect(externalStatus).toHaveValue("interview");
      expect(externalStatus).toBeDisabled();

      await act(async () => failPublicMove?.());

      expect(publicStatus).toHaveValue("screening");
      expect(publicStatus).not.toBeDisabled();
      expect(screen.getByRole("alert")).toHaveTextContent(
        failure === "exception" ? "Unable to update application status" : "The status could not be saved.",
      );
      expect(externalStatus).toHaveValue("interview");
      expect(externalStatus).toBeDisabled();

      rerender(trackerViewElement({
        applications: refreshedApplications.map((application) =>
          application.id === "app_external" ? { ...application, status: "interview" } : application,
        ),
        onMoveStatus,
      }));
      await act(async () => finishExternalMove?.());

      expect(externalStatus).toHaveValue("interview");
      expect(externalStatus).not.toBeDisabled();
    },
  );

  it("labels archived database jobs as unpublished in table and board views", async () => {
    const archived = {
      ...applications[0],
      id: "app_archived",
      job: { ...applications[0].job!, status: "archived" as const },
    };
    render(trackerViewElement({ applications: [archived] }));

    expect(screen.queryByRole("link", { name: "Public post" })).not.toBeInTheDocument();
    expect(screen.getAllByText("Public database").length).toBeGreaterThan(0);
    const archivedRow = screen.getByTestId("tracker-table-row-app_archived");
    expect(within(archivedRow).getAllByText("Listing unpublished")).toHaveLength(2);
    expect(
      within(screen.getByTestId("tracker-mobile-summary-app_archived")).getByText(
        "Listing unpublished",
      ),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Board" }));

    const archivedCard = await screen.findByTestId("tracker-card-app_archived");
    expect(within(archivedCard).getByText("Listing unpublished")).toBeInTheDocument();
  });

  it("requires an explicit terminal status when a card is dropped into Closed", async () => {
    const onMoveStatus = vi.fn().mockResolvedValue({ ok: true });
    render(trackerViewElement({ onMoveStatus }));
    fireEvent.click(screen.getByRole("button", { name: "Board" }));
    await screen.findByTestId("dnd-kit-provider");

    act(() => {
      dndKit.providerProps[0]?.onDragStart?.(createDndKitEvent("app_public"));
      dndKit.providerProps[0]?.onDragEnd?.(createDndKitEvent("app_public", "closed"));
    });

    expect(screen.getByRole("dialog", { name: "Choose final status" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Rejected" })).toHaveClass("h-11");
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveClass("h-11");
    expect(onMoveStatus).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Rejected" }));

    await waitFor(() => {
      expect(onMoveStatus).toHaveBeenCalledWith("app_public", "rejected");
    });
  });

  it("shows a shadow drop preview while hovering a card over another lane", async () => {
    render(trackerViewElement());
    fireEvent.click(screen.getByRole("button", { name: "Board" }));
    await screen.findByTestId("dnd-kit-provider");

    act(() => {
      dndKit.providerProps[0]?.onDragStart?.(createDndKitEvent("app_public"));
    });

    expect(screen.queryByTestId("drop-preview-submitted")).not.toBeInTheDocument();

    act(() => {
      dndKit.providerProps[0]?.onDragOver?.(createDndKitEvent("app_public", "submitted"));
    });

    const submittedLane = screen.getByRole("region", { name: "Submitted" });
    expect(within(submittedLane).getByTestId("drop-preview-submitted")).toBeInTheDocument();
    expect(screen.getByText("Drop card here")).toBeInTheDocument();
    expect(within(submittedLane).queryByText("No cards")).not.toBeInTheDocument();
  });

  it("keeps a successful move pending until revalidated server props commit", async () => {
    let resolveMove: ((result: { ok: true }) => void) | undefined;
    const moveResult = new Promise<{ ok: true }>((resolve) => {
      resolveMove = resolve;
    });
    let finishRevalidation: (() => void) | undefined;
    let revalidated = false;
    const revalidation = new Promise<void>((resolve) => {
      finishRevalidation = () => {
        revalidated = true;
        resolve();
      };
    });

    function TrackerWithDelayedRevalidation() {
      const [refreshStarted, setRefreshStarted] = useState(false);
      if (refreshStarted && !revalidated) throw revalidation;
      return trackerViewElement({
        applications: refreshStarted
          ? applications.map((application) =>
              application.id === "app_public" ? { ...application, status: "applied" } : application,
            )
          : applications,
        onMoveStatus: async () => {
          const result = await moveResult;
          // Next can resolve the action result while its RSC navigation still
          // suspends. The old route remains visible until that refresh commits.
          startTransition(() => setRefreshStarted(true));
          return result;
        },
      });
    }

    render(
      <Suspense fallback={<div>Refreshing tracker…</div>}>
        <TrackerWithDelayedRevalidation />
      </Suspense>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Board" }));
    await screen.findByTestId("dnd-kit-provider");

    act(() => {
      dndKit.providerProps[0]?.onDragStart?.(createDndKitEvent("app_public"));
      dndKit.providerProps[0]?.onDragEnd?.(
        createDndKitEvent("app_public", "submitted"),
      );
    });

    expect(
      within(screen.getByRole("region", { name: "Watch & Prepare" })).queryByTestId(
        "tracker-card-app_public",
      ),
    ).not.toBeInTheDocument();

    const movedCard = within(
      screen.getByRole("region", { name: "Submitted" }),
    ).getByTestId("tracker-card-app_public");
    expect(movedCard).toHaveAttribute("aria-busy", "true");
    expect(movedCard).toHaveClass(
      "animate-tracker-card-pending",
      "motion-reduce:animate-none",
      "motion-reduce:opacity-70",
    );
    expect(
      within(movedCard).getByRole("combobox", {
        name: /Change status for Assistant Professor in Information Systems/i,
      }),
    ).toBeDisabled();
    expect(
      within(movedCard).getByRole("button", {
        name: /Move Assistant Professor in Information Systems/i,
      }),
    ).toBeDisabled();

    await act(async () => {
      resolveMove?.({ ok: true });
      await moveResult;
    });

    const pendingCard = within(screen.getByRole("region", { name: "Submitted" }))
      .getByTestId("tracker-card-app_public");
    expect(pendingCard).toHaveAttribute("aria-busy", "true");
    expect(within(pendingCard).getByRole("combobox")).toHaveValue("applied");
    expect(within(pendingCard).getByRole("combobox")).toBeDisabled();
    expect(screen.queryByText("Refreshing tracker…")).not.toBeInTheDocument();

    await act(async () => finishRevalidation?.());

    await waitFor(() => {
      const savedCard = within(screen.getByRole("region", { name: "Submitted" }))
        .getByTestId("tracker-card-app_public");
      expect(savedCard).not.toHaveAttribute("aria-busy");
      expect(savedCard).not.toHaveClass("animate-tracker-card-pending");
      expect(within(savedCard).getByRole("combobox")).toHaveValue("applied");
      expect(within(savedCard).getByRole("combobox")).not.toBeDisabled();
    });
  });

  it("clears the drag overlay before a suspending status save settles", async () => {
    let resolveMove: (() => void) | undefined;
    const moveSettled = new Promise<void>((resolve) => {
      resolveMove = resolve;
    });

    function SuspendedStatusMove() {
      const [isSaving, setIsSaving] = useState(false);

      if (isSaving) {
        throw moveSettled;
      }

      return trackerViewElement({
        onMoveStatus: async () => {
          setIsSaving(true);
          await moveSettled;
          setIsSaving(false);
          return { ok: true };
        },
      });
    }

    render(
      <Suspense fallback={<div>Saving route…</div>}>
        <SuspendedStatusMove />
      </Suspense>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Board" }));
    await screen.findByTestId("dnd-kit-provider");

    act(() => {
      dndKit.providerProps.at(-1)?.onDragStart?.(createDndKitEvent("app_public"));
    });
    expect(
      screen.getByTestId("tracker-card-app_public-drag-preview"),
    ).toBeInTheDocument();

    act(() => {
      startTransition(() => {
        dndKit.providerProps.at(-1)?.onDragEnd?.(
          createDndKitEvent("app_public", "submitted"),
        );
      });
    });

    const overlayClearedBeforeSave =
      screen.queryByTestId("tracker-card-app_public-drag-preview") === null;
    const cardMovedBeforeSave = within(
      screen.getByRole("region", { name: "Submitted" }),
    ).queryByTestId("tracker-card-app_public") !== null;

    await act(async () => {
      resolveMove?.();
      await moveSettled;
    });

    expect(overlayClearedBeforeSave).toBe(true);
    expect(cardMovedBeforeSave).toBe(true);
  });

  it("rolls back only the affected card and announces rejected requests", async () => {
    const onMoveStatus = vi.fn().mockRejectedValue(new Error("network detail"));
    render(trackerViewElement({ onMoveStatus }));
    fireEvent.click(screen.getByRole("button", { name: "Board" }));
    await screen.findByTestId("dnd-kit-provider");

    fireEvent.change(
      screen.getByRole("combobox", { name: /Change status for Assistant Professor in Information Systems/i }),
      { target: { value: "applied" } },
    );

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Unable to update application status");
    });
    expect(
      screen.getByRole("combobox", { name: /Change status for Assistant Professor in Information Systems/i }),
    ).toHaveValue("saved");
    expect(
      screen.getByRole("combobox", { name: /Change status for Open Rank Faculty in AI/i }),
    ).toHaveValue("campus_visit");
  });

  it("remounts the board so transient errors do not leak across seasons", async () => {
    const onMoveStatus = vi.fn().mockRejectedValue(new Error("network detail"));
    const view = render(trackerViewElement({ onMoveStatus }));
    fireEvent.click(screen.getByRole("button", { name: "Board" }));
    await screen.findByTestId("dnd-kit-provider");

    fireEvent.change(
      screen.getByRole("combobox", { name: /Change status for Assistant Professor in Information Systems/i }),
      { target: { value: "applied" } },
    );
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Unable to update application status");
    });
    expect(dndKit.mountCount).toBe(1);

    const priorSeasonApplications = applications.map((application, index) => ({
      ...application,
      id: `app_2025_${index}`,
      seasonSlug: "2025",
      seasonName: "2025-26 Job Market",
    }));
    view.rerender(
      trackerViewElement({
        applications: priorSeasonApplications,
        seasonLabel: "2025-26",
        seasonSlug: "2025",
      }),
    );

    await waitFor(() => {
      expect(dndKit.mountCount).toBe(2);
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "2025-26 application tracker board" }),
    ).toBeInTheDocument();
  });

  it("hydrates a saved university-first preference without writing it again", () => {
    render(trackerViewElement({ initialTitlePreference: "university" }));

    const publicRow = screen.getByTestId("tracker-table-row-app_public");
    expect(
      within(publicRow).getByRole("link", { name: "University of Minnesota" }),
    ).toHaveAttribute("href", "/dashboard/tracker/app_public?season=2026");
    expect(within(publicRow).getByText("Assistant Professor in Information Systems"))
      .toBeInTheDocument();
    expect(screen.getByRole("button", { name: "University" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(successfulTitlePreferenceChange).not.toHaveBeenCalled();
  });

  it("reconciles the visible preference when refreshed server props change", () => {
    const view = render(trackerViewElement());

    expect(screen.getByRole("button", { name: "Job title" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    view.rerender(trackerViewElement({ initialTitlePreference: "university" }));

    expect(screen.getByRole("button", { name: "University" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(
      within(screen.getByTestId("tracker-table-row-app_public")).getByRole("link", {
        name: "University of Minnesota",
      }),
    ).toBeInTheDocument();
    expect(successfulTitlePreferenceChange).not.toHaveBeenCalled();
  });

  it("switches table and board titles and saves the UI preference", async () => {
    const onTitlePreferenceChange = vi.fn().mockResolvedValue({ ok: true });
    render(trackerViewElement({ onTitlePreferenceChange }));

    fireEvent.click(screen.getByRole("button", { name: "University" }));

    await waitFor(() => {
      expect(onTitlePreferenceChange).toHaveBeenCalledWith("university");
    });
    const publicRow = screen.getByTestId("tracker-table-row-app_public");
    expect(
      within(publicRow).getByRole("link", { name: "University of Minnesota" }),
    ).toBeInTheDocument();
    expect(within(publicRow).getByText("Assistant Professor in Information Systems"))
      .toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Board" }));
    await screen.findByTestId("dnd-kit-provider");

    const publicCard = screen.getByTestId("tracker-card-app_public");
    expect(
      within(publicCard).getByRole("link", { name: "University of Minnesota" }),
    ).toBeInTheDocument();
    expect(within(publicCard).getByText("Assistant Professor in Information Systems"))
      .toBeInTheDocument();
    expect(
      within(publicCard).getByRole("button", { name: "Move University of Minnesota" }),
    ).toBeInTheDocument();

    const externalCard = screen.getByTestId("tracker-card-app_external");
    expect(
      within(externalCard).getByRole("link", { name: "Private Tech Institute" }),
    ).toBeInTheDocument();
    expect(within(externalCard).getByText("Open Rank Faculty in AI")).toBeInTheDocument();
  });

  it("rolls back the title order and announces a failed preference save", async () => {
    const onTitlePreferenceChange = vi.fn().mockResolvedValue({
      ok: false,
      message: "Unable to save title preference.",
    });
    render(trackerViewElement({ onTitlePreferenceChange }));

    fireEvent.click(screen.getByRole("button", { name: "University" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unable to save title preference.",
    );
    const publicRow = screen.getByTestId("tracker-table-row-app_public");
    expect(
      within(publicRow).getByRole("link", {
        name: "Assistant Professor in Information Systems",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Job title" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("renders one actionable empty state without view or display controls", () => {
    render(trackerViewElement({ applications: [] }));

    expect(screen.getByRole("heading", { name: "No applications yet" })).toBeInTheDocument();
    expect(screen.getByText("Start with a public job or add one privately.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse public jobs" })).toHaveAttribute(
      "href",
      "/seasons/2026",
    );
    expect(screen.getByRole("link", { name: "Add private application" })).toHaveAttribute(
      "href",
      "/dashboard/jobs/new?private=true&season=2026",
    );
    expect(screen.queryByRole("button", { name: "Board" })).not.toBeInTheDocument();
    expect(screen.queryByText("Display")).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Main title" })).not.toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByTestId("tracker-lane-grid")).not.toBeInTheDocument();
  });
});

type DndKitEvent = {
  canceled?: boolean;
  operation: {
    source: {
      id: string;
    } | null;
    target: {
      id: string;
    } | null;
  };
};

function createDndKitEvent(sourceId: string, targetId?: string): DndKitEvent {
  return {
    canceled: false,
    operation: {
      source: { id: sourceId },
      target: targetId ? { id: targetId } : null,
    },
  };
}
