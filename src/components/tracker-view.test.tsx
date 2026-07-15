import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TrackerView } from "@/components/tracker-view";
import type { ApplicationRecord } from "@/lib/db/types";

const dndKit = vi.hoisted(() => ({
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

describe("TrackerView", () => {
  beforeEach(() => {
    dndKit.providerProps.length = 0;
    successfulMove.mockClear();
  });

  it("renders the kanban board by default with grouped lanes and exact status badges", () => {
    render(<TrackerView applications={applications} onMoveStatus={successfulMove} />);

    expect(screen.getByTestId("dnd-kit-provider")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Board" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("heading", { name: "Watch" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Prepare" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Submitted" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Interview" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Closed" })).toBeInTheDocument();
    expect(screen.getByTestId("tracker-lane-grid")).toHaveClass(
      "grid-flow-col",
      "auto-cols-[19rem]",
    );

    const publicCard = screen.getByTestId("tracker-card-app_public");
    expect(within(publicCard).getByText("Assistant Professor in Information Systems")).toBeInTheDocument();
    expect(within(publicCard).getByText("University of Minnesota")).toBeInTheDocument();
    expect(within(publicCard).getByText("Public database")).toBeInTheDocument();
    expect(within(publicCard).getAllByText("Saved")[0]).toBeInTheDocument();
    expect(within(publicCard).getByRole("button", { name: /Move Assistant Professor in Information Systems/i })).toBeInTheDocument();
    expect(within(publicCard).getByRole("combobox", { name: /Change status for Assistant Professor in Information Systems/i })).toBeInTheDocument();

    const externalCard = screen.getByTestId("tracker-card-app_external");
    expect(within(externalCard).getByText("Open Rank Faculty in AI")).toBeInTheDocument();
    expect(within(externalCard).getByText("Private Tech Institute")).toBeInTheDocument();
    expect(within(externalCard).getByText("External")).toBeInTheDocument();
    expect(within(externalCard).getAllByText("Campus Visit")[0]).toBeInTheDocument();
  });

  it("switches to the fallback table view", () => {
    render(<TrackerView applications={applications} onMoveStatus={successfulMove} />);

    fireEvent.click(screen.getByRole("button", { name: "Table" }));

    expect(screen.getByRole("button", { name: "Table" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("columnheader", { name: "Opportunity" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Deadline" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "High" })).toBeInTheDocument();

    const mobileList = screen.getByTestId("mobile-tracker-table-list");
    expect(mobileList).toHaveClass("sm:hidden");
    const publicCard = within(mobileList).getByTestId("mobile-tracker-table-card-app_public");
    expect(within(publicCard).getByRole("link", { name: "Assistant Professor in Information Systems" })).toHaveAttribute(
      "href",
      "/dashboard/tracker/app_public",
    );
    expect(within(publicCard).getByText("University of Minnesota")).toBeInTheDocument();
    expect(within(publicCard).getByText("Public database")).toBeInTheDocument();
    expect(within(publicCard).getByText("Saved")).toBeInTheDocument();
    expect(within(publicCard).getByText("High")).toBeInTheDocument();
    expect(within(publicCard).getByText("Oct 1, 2026")).toBeInTheDocument();
    expect(within(publicCard).getByRole("link", { name: "Public post" })).toHaveAttribute(
      "href",
      "/jobs/assistant-professor-information-systems",
    );
  });

  it("does not link archived database jobs to a public page that no longer resolves", () => {
    const archived = {
      ...applications[0],
      id: "app_archived",
      job: { ...applications[0].job!, status: "archived" as const },
    };
    render(<TrackerView applications={[archived]} onMoveStatus={successfulMove} />);

    fireEvent.click(screen.getByRole("button", { name: "Table" }));

    expect(screen.queryByRole("link", { name: "Public post" })).not.toBeInTheDocument();
    expect(screen.getAllByText("Public database").length).toBeGreaterThan(0);
  });

  it("requires an explicit terminal status when a card is dropped into Closed", async () => {
    const onMoveStatus = vi.fn().mockResolvedValue({ ok: true });
    render(<TrackerView applications={applications} onMoveStatus={onMoveStatus} />);

    act(() => {
      dndKit.providerProps[0]?.onDragStart?.(createDndKitEvent("app_public"));
      dndKit.providerProps[0]?.onDragEnd?.(createDndKitEvent("app_public", "closed"));
    });

    expect(screen.getByRole("dialog", { name: "Choose final status" })).toBeInTheDocument();
    expect(onMoveStatus).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Rejected" }));

    await waitFor(() => {
      expect(onMoveStatus).toHaveBeenCalledWith("app_public", "rejected");
    });
  });

  it("shows a shadow drop preview while hovering a card over another lane", () => {
    render(<TrackerView applications={applications} onMoveStatus={successfulMove} />);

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

  it("rolls back only the affected card and announces rejected requests", async () => {
    const onMoveStatus = vi.fn().mockRejectedValue(new Error("network detail"));
    render(<TrackerView applications={applications} onMoveStatus={onMoveStatus} />);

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
