import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { StrictMode, type AnchorHTMLAttributes, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { trackPublicJobFromListingAction } from "@/app/actions/applications";
import { JobTable } from "@/components/job-table";
import { JOB_TABLE_COLUMN_PREFERENCES_KEY } from "@/components/job-table-grid";
import type { JobRecord, PublicUser } from "@/lib/db/types";

type DndKitCoordinates = { x: number; y: number };

type DndKitEvent = {
  canceled?: boolean;
  nativeEvent?: Event;
  to?: DndKitCoordinates;
  by?: DndKitCoordinates;
  operation: {
    activatorEvent?: Event | null;
    position?: { current: DndKitCoordinates };
    source?: { id: string; index?: number; initialIndex?: number };
    target?: { id: string };
  };
};

const dndKit = vi.hoisted(() => ({
  onDragStart: null as ((event: DndKitEvent) => void) | null,
  onDragMove: null as ((event: DndKitEvent) => void) | null,
  onDragOver: null as ((event: DndKitEvent) => void) | null,
  onDragEnd: null as ((event: DndKitEvent) => void) | null,
  dragOverlayDropAnimation: undefined as unknown,
  dropTargetId: null as string | null,
  sortablePlugins: [] as unknown[][],
}));

vi.mock("@dnd-kit/dom/sortable", () => ({
  SortableKeyboardPlugin: class SortableKeyboardPlugin {},
}));

vi.mock("@dnd-kit/react", () => ({
  DragDropProvider: ({
    children,
    onDragStart,
    onDragMove,
    onDragOver,
    onDragEnd,
  }: {
    children: ReactNode;
    onDragStart?: (event: DndKitEvent) => void;
    onDragMove?: (event: DndKitEvent) => void;
    onDragOver?: (event: DndKitEvent) => void;
    onDragEnd?: (event: DndKitEvent) => void;
  }) => {
    dndKit.onDragStart = onDragStart ?? null;
    dndKit.onDragMove = onDragMove ?? null;
    dndKit.onDragOver = onDragOver ?? null;
    dndKit.onDragEnd = onDragEnd ?? null;
    return <>{children}</>;
  },
  DragOverlay: ({
    children,
    dropAnimation,
  }: {
    children: ReactNode;
    dropAnimation?: unknown;
  }) => {
    dndKit.dragOverlayDropAnimation = dropAnimation;
    return <div data-testid="column-drag-overlay">{children}</div>;
  },
}));

vi.mock("@dnd-kit/react/sortable", () => ({
  isSortable: (source: { index?: number; initialIndex?: number } | null | undefined) =>
    typeof source?.index === "number" && typeof source.initialIndex === "number",
  useSortable: ({ id, plugins }: { id: string; plugins?: unknown[] }) => {
    if (plugins) {
      dndKit.sortablePlugins.push(plugins);
    }
    return {
      handleRef: vi.fn(),
      isDragSource: false,
      isDropTarget: dndKit.dropTargetId === id,
      ref: vi.fn(),
    };
  },
}));

vi.mock("@/app/actions/applications", () => ({
  trackPublicJobFromListingAction: vi.fn(),
}));

vi.mock("next/link", () => ({
  default: ({
    children,
    href,
    prefetch,
    ...props
  }: AnchorHTMLAttributes<HTMLAnchorElement> & {
    children?: ReactNode;
    href: string;
    prefetch?: boolean;
  }) => (
    <a
      {...props}
      href={href}
      data-prefetch={prefetch === false ? "false" : "default"}
    >
      {children}
    </a>
  ),
}));

const user: PublicUser = {
  id: "user_1",
  name: "Maya Rao",
  role: "member",
  createdAt: "2026-05-01T00:00:00.000Z",
  updatedAt: "2026-05-01T00:00:00.000Z",
};

const jobs: JobRecord[] = [
  {
    id: "job_1",
    slug: "assistant-professor-information-systems",
    positionName: "Assistant Professor in Information Systems",
    university: "University of Minnesota",
    universityId: "university_1",
    schoolDepartment: "Carlson School of Management",
    url: "https://example.edu/jobs/1",
    applicationUrl: "https://apply.example.edu/jobs/1",
    canonicalUrl: "https://example.edu/jobs/1",
    type: ["Assistant Professor"],
    tenureTrack: "tenure_track",
    deadline: "2026-10-01",
    deadlineIsPriority: true,
    postedOn: "2026-06-15",
    region: "North America",
    status: "published",
    source: "seed",
    seasonId: "season_2026",
    seasonSlug: "2026",
    seasonName: "2026 Job Market",
    submittedBy: "submitter_1",
    submitterAnonymous: false,
    submitterName: "Ada Lovelace",
    approvedBy: null,
    approvedAt: null,
    createdAt: "2026-05-01T00:00:00.000Z",
    updatedAt: "2026-05-01T00:00:00.000Z",
  },
  {
    id: "job_2",
    slug: "open-rank-cybersecurity",
    positionName: "Open Rank Faculty Position in Cybersecurity",
    university: "Example University",
    universityId: null,
    schoolDepartment: "",
    url: "https://example.edu/jobs/2",
    applicationUrl: "",
    canonicalUrl: "https://example.edu/jobs/2",
    type: ["Associate Professor", "Professor"],
    tenureTrack: "non_tenure_track",
    deadline: "",
    deadlineIsPriority: false,
    postedOn: "",
    region: "Europe",
    status: "published",
    source: "seed",
    seasonId: "season_2026",
    seasonSlug: "2026",
    seasonName: "2026 Job Market",
    submittedBy: null,
    submitterAnonymous: false,
    approvedBy: null,
    approvedAt: null,
    createdAt: "2026-05-02T00:00:00.000Z",
    updatedAt: "2026-05-02T00:00:00.000Z",
  },
];

describe("JobTable", () => {
  beforeEach(() => {
    vi.mocked(trackPublicJobFromListingAction).mockReset();
    window.localStorage.clear();
    dndKit.onDragStart = null;
    dndKit.onDragMove = null;
    dndKit.onDragOver = null;
    dndKit.onDragEnd = null;
    dndKit.dragOverlayDropAnimation = undefined;
    dndKit.dropTargetId = null;
    dndKit.sortablePlugins = [];
  });

  it("renders each job once in a horizontally scrollable table", () => {
    render(
      <JobTable
        jobs={jobs}
        currentUser={user}
        trackedApplications={[{ jobId: "job_1", applicationId: "application_1" }]}
      />,
    );

    expect(screen.getByRole("table", { name: "Job openings" })).toBeInTheDocument();
    const table = screen.getByTestId("job-list");
    expect(table).toHaveClass("min-w-[1200px]", "table-auto");
    expect(table).not.toHaveClass("table-fixed");
    expect(table).not.toHaveClass("block");
    expect(table.parentElement).toHaveClass("overflow-auto");
    expect(screen.getByRole("columnheader", { name: "Contributor" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Tracker" })).toBeInTheDocument();
    expect(screen.getAllByRole("columnheader")).toHaveLength(9);
    expect(getColumnLabels(table)).toEqual([
      "Position",
      "Institution",
      "Region",
      "Track",
      "Deadline",
      "Posted",
      "Added",
      "Contributor",
      "Tracker",
    ]);
    expect(
      screen.getAllByRole("link", { name: "Assistant Professor in Information Systems" }),
    ).toHaveLength(1);

    const firstRow = screen.getByTestId("job-row-job_1");
    const firstRowCells = within(firstRow).getAllByRole("cell");
    expect(firstRowCells).toHaveLength(9);
    expect(firstRowCells[7]).toHaveTextContent("Ada Lovelace");
    expect(within(firstRowCells[8]).getByRole("link", { name: "Added" })).toBeInTheDocument();
    expect(
      within(firstRow).getByRole("heading", {
        level: 3,
        name: "Assistant Professor in Information Systems",
      }),
    ).toBeInTheDocument();
    const jobDetailLink = within(firstRow).getByRole("link", {
      name: "Assistant Professor in Information Systems",
    });
    expect(jobDetailLink).toHaveAttribute(
      "href",
      "/jobs/assistant-professor-information-systems",
    );
    expect(jobDetailLink).toHaveAttribute("data-prefetch", "false");
    expect(within(firstRow).getByText("University of Minnesota")).toBeInTheDocument();
    expect(within(firstRow).getByText("Carlson School of Management")).toBeInTheDocument();
    expect(within(firstRow).getByRole("cell", { name: "Ada Lovelace" })).toBeInTheDocument();
    expect(firstRow).not.toHaveTextContent("Contributed by");
    expect(within(firstRow).getByText("North America")).toBeInTheDocument();
    expect(within(firstRow).getByText("Tenure Track")).toBeInTheDocument();
    expect(within(firstRow).getByText("Oct 1, 2026")).toBeInTheDocument();
    expect(within(firstRow).getByText("Priority")).toBeInTheDocument();
    expect(within(firstRow).getByText("Oct 1, 2026").closest("time")).toHaveAttribute(
      "datetime",
      "2026-10-01",
    );
    expect(within(firstRow).getByText("Jun 15, 2026").closest("time")).toHaveAttribute(
      "datetime",
      "2026-06-15",
    );
    expect(within(firstRow).getByText("May 1, 2026").closest("time")).toHaveAttribute(
      "datetime",
      "2026-05-01T00:00:00.000Z",
    );
    expect(within(firstRow).getByRole("cell", { name: "North America" })).toBeInTheDocument();
    expect(within(firstRow).getByRole("cell", { name: "Tenure Track" })).toBeInTheDocument();
    expect(within(firstRow).getByRole("link", { name: "Added" })).toHaveAttribute(
      "href",
      "/dashboard/tracker/application_1?season=2026",
    );

    const secondRow = screen.getByTestId("job-row-job_2");
    const secondRowCells = within(secondRow).getAllByRole("cell");
    expect(secondRowCells).toHaveLength(9);
    expect(within(secondRowCells[7]).getByLabelText("No contributor listed")).toHaveTextContent(
      "—",
    );
    expect(within(secondRow).getByText("Department not specified")).toBeInTheDocument();
    expect(
      within(secondRow).getByRole("cell", { name: "No contributor listed" }),
    ).toHaveTextContent("—");
    expect(within(secondRow).getByText("Rolling")).toBeInTheDocument();
    expect(within(secondRow).getByText("Not provided")).toBeInTheDocument();
    expect(within(secondRow).getByRole("cell", { name: "Rolling" })).toBeInTheDocument();
    const trackButton = within(secondRow).getByRole("button", { name: "Track" });
    expect(trackButton).toBeInTheDocument();
    expect(trackButton.closest("form")).toHaveFormValues({
      jobId: "job_2",
      listingPath: "/",
    });
  });

  it("links only canonically matched universities with prefetch disabled", () => {
    render(
      <JobTable
        jobs={jobs}
        universitySlugsById={{ university_1: "university-of-minnesota" }}
      />,
    );

    const canonicalLink = screen.getByRole("link", {
      name: "University of Minnesota",
    });
    expect(canonicalLink).toHaveAttribute(
      "href",
      "/universities/university-of-minnesota",
    );
    expect(canonicalLink).toHaveAttribute("data-prefetch", "false");
    expect(screen.queryByRole("link", { name: "Example University" })).not.toBeInTheDocument();
    expect(screen.getByText("Example University")).toBeInTheDocument();
  });

  it("spins only the submitted Track action, then links to the tracked application", async () => {
    let resolveTrack: ((result: {
      applicationId: string;
      seasonSlug: string;
    }) => void) | undefined;
    vi.mocked(trackPublicJobFromListingAction).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveTrack = resolve;
        }),
    );

    render(<JobTable jobs={jobs} currentUser={user} listingPath="/seasons/2026" />);

    const trackButtons = screen.getAllByRole("button", { name: "Track" });
    fireEvent.click(trackButtons[1]);

    const pendingButton = await screen.findByRole("button", {
      name: "Adding to tracker",
    });
    expect(pendingButton).toBeDisabled();
    expect(pendingButton).toHaveAttribute("aria-busy", "true");
    expect(pendingButton).toHaveAttribute("aria-disabled", "true");
    expect(pendingButton.querySelector("svg")).toHaveClass("animate-spin");
    expect(screen.getAllByRole("button", { name: "Track" })).toHaveLength(1);

    await waitFor(() => expect(trackPublicJobFromListingAction).toHaveBeenCalledOnce());
    const submittedFormData = vi.mocked(trackPublicJobFromListingAction).mock.calls[0][0];
    expect(submittedFormData.get("jobId")).toBe("job_2");
    expect(submittedFormData.get("listingPath")).toBe("/seasons/2026");

    await act(async () => {
      resolveTrack?.({ applicationId: "application_2", seasonSlug: "2026" });
    });

    expect(await screen.findByRole("link", { name: "Added" })).toHaveAttribute(
      "href",
      "/dashboard/tracker/application_2?season=2026",
    );
    expect(screen.queryByRole("button", { name: "Adding to tracker" })).not.toBeInTheDocument();
  });

  it("uses content-aware column sizing without fixed percentage tracks", () => {
    render(<JobTable jobs={jobs} />);

    const table = screen.getByTestId("job-list");
    expect(table).toHaveClass("min-w-[1200px]", "table-auto");
    expect(table.querySelector("colgroup")).not.toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Position" })).toHaveClass("min-w-48");
    expect(screen.getByRole("columnheader", { name: "Institution" })).toHaveClass("max-w-72");
    expect(screen.getByRole("columnheader", { name: "Contributor" })).toHaveClass("max-w-48");
    expect(screen.getByRole("columnheader", { name: "Deadline" }).firstElementChild).toHaveClass(
      "pr-4",
    );
    expect(screen.getByRole("separator", { name: "Resize Deadline column" })).toHaveClass(
      "justify-end",
    );
    expect(
      screen.queryByText("Drag column grips to reorder. Drag dividers to resize."),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reset columns" })).not.toBeInTheDocument();

    const sortablePlugins = dndKit.sortablePlugins[0] ?? [];
    expect(sortablePlugins.map(getDndPluginName)).toContain("SortableKeyboardPlugin");
    expect(sortablePlugins.map(getDndPluginName)).not.toContain("OptimisticSortingPlugin");
    expect(sortablePlugins.map(getDndPluginName)).not.toContain("Feedback");
    expect(dndKit.dragOverlayDropAnimation).toBeNull();
  });

  it("resizes columns with pointer and keyboard controls and saves the widths", async () => {
    render(<JobTable jobs={jobs} />);

    const table = screen.getByTestId("job-list");
    const resizePosition = screen.getByRole("separator", {
      name: "Resize Position column",
    });
    expect(resizePosition).toHaveAttribute("aria-valuenow", "210");
    expect(resizePosition).toHaveAttribute("aria-valuemin", "192");
    expect(resizePosition).toHaveAttribute("aria-valuemax", "520");

    fireEvent.pointerDown(resizePosition, { button: 0, clientX: 200, pointerId: 1 });
    fireEvent.pointerMove(resizePosition, { clientX: 260, pointerId: 1 });

    expect(table).toHaveClass("table-fixed");
    expect(table).not.toHaveClass("table-auto");
    expect(table.querySelector('col[data-column-id="position"]')).toHaveStyle({ width: "270px" });
    expect(resizePosition).toHaveAttribute("aria-valuenow", "270");
    expect(screen.getByRole("button", { name: "Reset columns" })).toBeInTheDocument();

    fireEvent.pointerUp(resizePosition, { clientX: 260, pointerId: 1 });
    fireEvent.pointerMove(resizePosition, { clientX: 320, pointerId: 1 });
    expect(table.querySelector('col[data-column-id="position"]')).toHaveStyle({ width: "270px" });

    fireEvent.keyDown(resizePosition, { key: "ArrowLeft", shiftKey: true });
    expect(table.querySelector('col[data-column-id="position"]')).toHaveStyle({ width: "238px" });
    fireEvent.keyDown(resizePosition, { key: "Home" });
    expect(table.querySelector('col[data-column-id="position"]')).toHaveStyle({ width: "192px" });
    fireEvent.keyDown(resizePosition, { key: "ArrowLeft" });
    expect(table.querySelector('col[data-column-id="position"]')).toHaveStyle({ width: "192px" });
    fireEvent.keyDown(resizePosition, { key: "End" });
    expect(table.querySelector('col[data-column-id="position"]')).toHaveStyle({ width: "520px" });
    fireEvent.keyDown(resizePosition, { key: "Home" });

    await waitFor(() => {
      const preferences = JSON.parse(
        window.localStorage.getItem(JOB_TABLE_COLUMN_PREFERENCES_KEY) ?? "{}",
      ) as { widths?: { position?: number } };
      expect(preferences.widths?.position).toBe(192);
    });
    expect(screen.getByText("Position column width set to 192 pixels.")).toBeInTheDocument();
  });

  it("adapts the drop marker and insertion to the hovered column midpoint", () => {
    dndKit.dropTargetId = "institution";
    render(<JobTable jobs={jobs} />);

    const institutionHeader = screen.getByRole("columnheader", { name: "Institution" });
    vi.spyOn(institutionHeader, "getBoundingClientRect").mockReturnValue({
      bottom: 40,
      height: 40,
      left: 100,
      right: 300,
      top: 0,
      width: 200,
      x: 100,
      y: 0,
      toJSON: () => ({}),
    });

    act(() => {
      dndKit.onDragStart?.({
        operation: {
          activatorEvent: new Event("pointerdown"),
          source: { id: "position" },
        },
      });
      dndKit.onDragOver?.({
        operation: {
          position: { current: { x: 199, y: 20 } },
          source: { id: "position" },
          target: { id: "institution" },
        },
      });
    });

    expect(institutionHeader).toHaveAttribute("data-column-drop-side", "left");

    act(() => {
      dndKit.onDragMove?.({
        nativeEvent: new Event("pointermove"),
        operation: {
          position: { current: { x: 199, y: 20 } },
          source: { id: "position" },
          target: { id: "institution" },
        },
        to: { x: 201, y: 20 },
      });
    });

    expect(institutionHeader).toHaveAttribute("data-column-drop-side", "right");

    act(() => {
      dndKit.onDragMove?.({
        nativeEvent: new Event("pointermove"),
        operation: {
          position: { current: { x: 201, y: 20 } },
          source: { id: "position" },
          target: { id: "institution" },
        },
        to: { x: 199, y: 20 },
      });
    });

    expect(institutionHeader).toHaveAttribute("data-column-drop-side", "left");

    act(() => {
      dndKit.onDragEnd?.({
        operation: {
          position: { current: { x: 199, y: 20 } },
          source: { id: "position", initialIndex: 0, index: 0 },
          target: { id: "institution" },
        },
      });
    });
    expect(getColumnLabels(screen.getByTestId("job-list")).slice(0, 2)).toEqual([
      "Position",
      "Institution",
    ]);

    act(() => {
      dndKit.onDragStart?.({
        operation: {
          activatorEvent: new Event("pointerdown"),
          source: { id: "position" },
        },
      });
      dndKit.onDragOver?.({
        operation: {
          position: { current: { x: 201, y: 20 } },
          source: { id: "position" },
          target: { id: "institution" },
        },
      });
    });

    expect(institutionHeader).toHaveAttribute("data-column-drop-side", "right");

    act(() => {
      dndKit.onDragEnd?.({
        operation: {
          position: { current: { x: 201, y: 20 } },
          source: { id: "position", initialIndex: 0, index: 0 },
          target: { id: "institution" },
        },
      });
    });
    expect(getColumnLabels(screen.getByTestId("job-list")).slice(0, 2)).toEqual([
      "Institution",
      "Position",
    ]);
  });

  it("preserves an in-progress resize when equivalent column props are recreated", async () => {
    const { rerender } = render(<JobTable jobs={jobs} />);
    await act(async () => {
      await Promise.resolve();
    });
    const resizePosition = screen.getByRole("separator", {
      name: "Resize Position column",
    });

    fireEvent.pointerDown(resizePosition, { button: 0, clientX: 200, pointerId: 1 });
    fireEvent.pointerMove(resizePosition, { clientX: 260, pointerId: 1 });
    expect(
      screen.getByTestId("job-list").querySelector('col[data-column-id="position"]'),
    ).toHaveStyle({ width: "270px" });

    rerender(<JobTable jobs={[...jobs]} />);
    await act(async () => {
      await Promise.resolve();
    });

    expect(
      screen.getByTestId("job-list").querySelector('col[data-column-id="position"]'),
    ).toHaveStyle({ width: "270px" });
    fireEvent.pointerUp(
      screen.getByRole("separator", { name: "Resize Position column" }),
      { clientX: 260, pointerId: 1 },
    );
  });

  it("reorders every row with drag and keyboard controls while preserving date sorting", async () => {
    render(
      <JobTable
        jobs={jobs}
        sort={{ key: "deadline", direction: "asc" }}
        sortLinks={{
          deadline: "/seasons/2026?sort=deadline&direction=desc",
          posted: "/seasons/2026?sort=posted&direction=desc",
          added: "/seasons/2026?sort=added&direction=desc",
        }}
      />,
    );

    act(() => {
      dndKit.onDragEnd?.({
        canceled: true,
        operation: {
          source: { id: "position", initialIndex: 0, index: 2 },
          target: { id: "position" },
        },
      });
    });
    expect(getColumnLabels(screen.getByTestId("job-list")).slice(0, 3)).toEqual([
      "Position",
      "Institution",
      "Region",
    ]);

    act(() => {
      dndKit.onDragStart?.({ operation: { source: { id: "deadline" } } });
    });
    expect(screen.getByTestId("column-drag-overlay")).toHaveTextContent("Deadline");
    expect(screen.getAllByRole("columnheader")).toHaveLength(9);
    expect(getColumnLabels(screen.getByTestId("job-list")).slice(0, 3)).toEqual([
      "Position",
      "Institution",
      "Region",
    ]);

    act(() => {
      dndKit.onDragEnd?.({
        operation: {
          source: { id: "deadline", initialIndex: 4, index: 4 },
          target: { id: "institution" },
        },
      });
    });
    expect(screen.getByTestId("column-drag-overlay")).toBeEmptyDOMElement();

    const table = screen.getByTestId("job-list");
    expect(getColumnLabels(table).slice(0, 4)).toEqual([
      "Position",
      "Deadline",
      "Institution",
      "Region",
    ]);
    const firstRowCells = within(screen.getByTestId("job-row-job_1")).getAllByRole("cell");
    expect(firstRowCells[0]).toHaveTextContent("Assistant Professor in Information Systems");
    expect(firstRowCells[1]).toHaveTextContent("Oct 1, 2026");
    expect(firstRowCells[2]).toHaveTextContent("University of Minnesota");
    const deadlineHeader = screen.getByRole("columnheader", { name: "Deadline" });
    expect(deadlineHeader).toHaveAttribute("aria-sort", "ascending");
    expect(within(deadlineHeader).getByRole("link", { name: /Deadline/ })).toHaveAttribute(
      "href",
      "/seasons/2026?sort=deadline&direction=desc",
    );

    fireEvent.keyDown(screen.getByRole("button", { name: /Move Position column/ }), {
      key: "ArrowRight",
    });
    expect(getColumnLabels(table).slice(0, 3)).toEqual([
      "Deadline",
      "Position",
      "Institution",
    ]);
    expect(
      within(screen.getByTestId("job-row-job_1")).getAllByRole("cell")[0],
    ).toHaveTextContent("Oct 1, 2026");
    expect(screen.getByText("Moved Position column to position 2 of 9.")).toBeInTheDocument();

    await waitFor(() => {
      const preferences = JSON.parse(
        window.localStorage.getItem(JOB_TABLE_COLUMN_PREFERENCES_KEY) ?? "{}",
      ) as { order?: string[] };
      expect(preferences.order?.slice(0, 3)).toEqual(["deadline", "position", "institution"]);
    });
  });

  it("restores saved column preferences and resets to the content-aware layout", async () => {
    window.localStorage.setItem(
      JOB_TABLE_COLUMN_PREFERENCES_KEY,
      JSON.stringify({
        version: 1,
        order: [
          "contributor",
          "position",
          "institution",
          "region",
          "track",
          "deadline",
          "posted",
          "added",
          "actions",
        ],
        widths: { contributor: 180, position: 260 },
      }),
    );

    render(<JobTable jobs={jobs} />);

    const table = screen.getByTestId("job-list");
    await waitFor(() => {
      expect(getColumnLabels(table)[0]).toBe("Contributor");
    });
    expect(table).toHaveClass("table-fixed");
    expect(table.querySelector('col[data-column-id="contributor"]')).toHaveStyle({ width: "180px" });
    expect(table.querySelector('col[data-column-id="position"]')).toHaveStyle({ width: "260px" });
    expect(within(screen.getByTestId("job-row-job_1")).getAllByRole("cell")[0]).toHaveTextContent(
      "Ada Lovelace",
    );

    fireEvent.click(screen.getByRole("button", { name: "Reset columns" }));
    expect(getColumnLabels(table).slice(0, 3)).toEqual(["Position", "Institution", "Region"]);
    expect(table).toHaveClass("table-auto");
    expect(table.querySelector("colgroup")).not.toBeInTheDocument();
    expect(window.localStorage.getItem(JOB_TABLE_COLUMN_PREFERENCES_KEY)).toBeNull();
  });

  it("loads saved column preferences in React Strict Mode", async () => {
    window.localStorage.setItem(
      JOB_TABLE_COLUMN_PREFERENCES_KEY,
      JSON.stringify({
        version: 1,
        order: [
          "contributor",
          "position",
          "institution",
          "region",
          "track",
          "deadline",
          "posted",
          "added",
          "actions",
        ],
        widths: { contributor: 180 },
      }),
    );

    render(
      <StrictMode>
        <JobTable jobs={jobs} />
      </StrictMode>,
    );

    await waitFor(() => {
      expect(getColumnLabels(screen.getByTestId("job-list"))[0]).toBe("Contributor");
    });
    expect(
      screen.getByTestId("job-list").querySelector('col[data-column-id="contributor"]'),
    ).toHaveStyle({ width: "180px" });
  });

  it("normalizes saved order across the optional Tracker and Actions column", async () => {
    window.localStorage.setItem(
      JOB_TABLE_COLUMN_PREFERENCES_KEY,
      JSON.stringify({
        version: 1,
        order: [
          "actions",
          "position",
          "unknown-column",
          "position",
          "institution",
          "region",
          "track",
          "deadline",
          "posted",
          "added",
          "contributor",
        ],
        widths: null,
      }),
    );

    const { rerender } = render(<JobTable jobs={jobs} showTrackerAction={false} />);
    await waitFor(() => {
      expect(getColumnLabels(screen.getByTestId("job-list")).slice(0, 2)).toEqual([
        "Position",
        "Institution",
      ]);
    });
    expect(screen.queryByRole("columnheader", { name: "Tracker" })).not.toBeInTheDocument();

    rerender(<JobTable jobs={jobs} />);
    await waitFor(() => {
      expect(getColumnLabels(screen.getByTestId("job-list")).slice(0, 2)).toEqual([
        "Tracker",
        "Position",
      ]);
    });
    expect(within(screen.getByTestId("job-row-job_1")).getAllByRole("cell")[0]).toHaveTextContent(
      "Sign in to track",
    );
  });

  it("falls back safely when saved column preferences are malformed or stale", async () => {
    window.localStorage.setItem(
      JOB_TABLE_COLUMN_PREFERENCES_KEY,
      JSON.stringify({
        version: 99,
        order: ["actions", "position"],
        widths: { position: "very wide" },
      }),
    );

    render(<JobTable jobs={jobs} />);

    await waitFor(() => {
      expect(getColumnLabels(screen.getByTestId("job-list")).slice(0, 3)).toEqual([
        "Position",
        "Institution",
        "Region",
      ]);
    });
    expect(screen.getByTestId("job-list")).toHaveClass("table-auto");
    expect(screen.queryByRole("button", { name: "Reset columns" })).not.toBeInTheDocument();
  });

  it("links editable public jobs to the role-appropriate editor", () => {
    render(
      <JobTable
        jobs={jobs}
        currentUser={user}
        editAccess={[
          { jobId: "job_1", mode: "submission" },
          { jobId: "job_2", mode: "moderation" },
        ]}
      />,
    );

    expect(screen.getByRole("columnheader", { name: "Actions" })).toBeInTheDocument();
    expect(
      within(screen.getByTestId("job-row-job_1")).getByRole("link", {
        name: "Edit Assistant Professor in Information Systems",
      }),
    ).toHaveAttribute("href", "/dashboard/submissions/job_1/edit");
    expect(
      within(screen.getByTestId("job-row-job_2")).getByRole("link", {
        name: "Edit Open Rank Faculty Position in Cybersecurity",
      }),
    ).toHaveAttribute("href", "/moderation/jobs/job_2/edit");
    expect(getColumnLabels(screen.getByTestId("job-list"))).toEqual([
      "Position",
      "Institution",
      "Region",
      "Track",
      "Deadline",
      "Posted",
      "Added",
      "Contributor",
      "Actions",
    ]);

    const firstRow = screen.getByTestId("job-row-job_1");
    const actionGroup = within(firstRow).getByRole("group", {
      name: "Actions for Assistant Professor in Information Systems",
    });
    const editAction = within(actionGroup).getByRole("link", {
      name: "Edit Assistant Professor in Information Systems",
    });
    const trackerAction = within(actionGroup).getByRole("button", { name: "Track" });

    expect(actionGroup).toHaveClass("inline-flex", "flex-nowrap");
    expect(editAction).toHaveClass("h-9", "w-9", "rounded-r-none");
    expect(editAction.querySelector("svg")).toBeInTheDocument();
    expect(editAction).toHaveAccessibleDescription("Edit listing");
    expect(trackerAction).toHaveClass("h-9", "w-9", "-ml-px", "rounded-l-none");
    expect(trackerAction.querySelector("svg")).toBeInTheDocument();
    expect(trackerAction).toHaveAccessibleDescription("Add to tracker");
    expect(within(actionGroup).getAllByRole("tooltip")).toHaveLength(2);
  });

  it("keeps an edit action visible when tracker actions are hidden", () => {
    render(
      <JobTable
        jobs={jobs}
        showTrackerAction={false}
        editAccess={[{ jobId: "job_1", mode: "submission" }]}
      />,
    );

    expect(screen.getByRole("columnheader", { name: "Actions" })).toBeInTheDocument();
    expect(
      within(screen.getByTestId("job-row-job_1")).getByRole("link", {
        name: "Edit Assistant Professor in Information Systems",
      }),
    ).toHaveAttribute("href", "/dashboard/submissions/job_1/edit");
    expect(within(screen.getByTestId("job-row-job_1")).queryByRole("button", {
      name: "Track",
    })).not.toBeInTheDocument();
  });

  it("keeps Contributor last when the action column is hidden", () => {
    render(<JobTable jobs={jobs} showTrackerAction={false} />);

    const table = screen.getByTestId("job-list");
    expect(table).toHaveClass("min-w-[1200px]", "table-auto");
    expect(table.querySelector("colgroup")).not.toBeInTheDocument();
    expect(getColumnLabels(table)).toEqual([
      "Position",
      "Institution",
      "Region",
      "Track",
      "Deadline",
      "Posted",
      "Added",
      "Contributor",
    ]);
    expect(within(screen.getByTestId("job-row-job_1")).getAllByRole("cell")).toHaveLength(8);
    expect(screen.queryByRole("columnheader", { name: "Tracker" })).not.toBeInTheDocument();
  });

  it("uses sortable table headers as the single public sort control", () => {
    const sortLinks = {
      deadline: "/seasons/2026?sort=deadline&direction=desc",
      posted: "/seasons/2026?sort=posted&direction=desc",
      added: "/seasons/2026?sort=added&direction=desc",
    };

    render(
      <JobTable
        jobs={jobs}
        sort={{ key: "deadline", direction: "asc" }}
        sortLinks={sortLinks}
      />,
    );

    expect(
      screen.queryByRole("navigation", {
        name: "Sort job openings by date",
      }),
    ).not.toBeInTheDocument();

    const table = screen.getByRole("table", { name: "Job openings" });
    expect(within(table).getByRole("columnheader", { name: /Deadline/ })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );
    expect(
      within(table).getByRole("link", {
        name: "Sort by Job posted, descending",
      }),
    ).toHaveAttribute("href", sortLinks.posted);
    expect(within(table).getByText("Posted")).toBeInTheDocument();
    expect(within(table).getByText("Added")).toBeInTheDocument();
  });

  it("renders one actionable empty state without responsive table branches", () => {
    render(
      <JobTable
        jobs={[]}
        caption="2026 Job Market openings"
        emptyState={{
          title: "No openings match your filters.",
          guidance: "Try removing one or more filters to broaden your search.",
          action: { label: "Clear all filters", href: "/seasons/2026" },
        }}
      />,
    );

    expect(screen.getAllByText("No openings match your filters.")).toHaveLength(1);
    expect(screen.getByText("Try removing one or more filters to broaden your search.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Clear all filters" })).toHaveAttribute(
      "href",
      "/seasons/2026",
    );
    expect(screen.queryByTestId("job-list")).not.toBeInTheDocument();
  });

  it("names the unauthenticated tracker link by its action", () => {
    render(<JobTable jobs={jobs} />);

    const signInLink =
      within(screen.getByTestId("job-row-job_1")).getByRole("link", {
        name: "Sign in to track",
      });
    expect(signInLink).toHaveAttribute(
      "href",
      "/sign-in?returnTo=%2Fjobs%2Fassistant-professor-information-systems",
    );
    expect(signInLink).toHaveAttribute("data-prefetch", "false");
  });
});

function getColumnLabels(table: HTMLElement): string[] {
  return Array.from(table.querySelectorAll("thead th"), (header) =>
    header.textContent?.trim() ?? "",
  );
}

function getDndPluginName(plugin: unknown): string | undefined {
  if (typeof plugin === "function") {
    return plugin.name;
  }
  if (plugin && typeof plugin === "object" && "plugin" in plugin) {
    const configuredPlugin = (plugin as { plugin?: unknown }).plugin;
    return typeof configuredPlugin === "function" ? configuredPlugin.name : undefined;
  }
  return undefined;
}
