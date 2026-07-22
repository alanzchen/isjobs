import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  moveApplicationStatusAction,
  updateTrackerTitlePreferenceAction,
} from "@/app/actions/applications";
import TrackerPage from "@/app/dashboard/tracker/page";
import { requirePageUser } from "@/lib/auth";
import {
  getTrackerTitlePreferenceForUser,
  listApplicationsForUser,
} from "@/lib/db/queries";
import type { SeasonRecord } from "@/lib/db/types";
import { listPublicSeasons } from "@/lib/public-data";

const mocks = vi.hoisted(() => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  seasonSwitcher: vi.fn(),
  trackerView: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  notFound: mocks.notFound,
}));
vi.mock("next/server", () => ({ connection: vi.fn(async () => undefined) }));
vi.mock("@/app/actions/applications", () => ({
  moveApplicationStatusAction: vi.fn(),
  updateTrackerTitlePreferenceAction: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ requirePageUser: vi.fn() }));
vi.mock("@/lib/db/queries", () => ({
  getTrackerTitlePreferenceForUser: vi.fn(),
  listApplicationsForUser: vi.fn(),
}));
vi.mock("@/lib/public-data", () => ({
  listPublicSeasons: vi.fn(),
}));
vi.mock("@/components/tracker-season-switcher", () => ({
  TrackerSeasonSwitcher: (props: unknown) => {
    mocks.seasonSwitcher(props);
    return <div data-testid="season-switcher" />;
  },
}));
vi.mock("@/components/tracker-view", () => ({
  TrackerView: (props: {
    applications: unknown[];
    initialTitlePreference: string;
    seasonLabel: string;
    seasonSlug: string;
    userId: string;
    onMoveStatus: unknown;
    onTitlePreferenceChange: unknown;
  }) => {
    mocks.trackerView(props);
    return <div data-testid="tracker-view">{props.initialTitlePreference}</div>;
  },
}));

const seasons: SeasonRecord[] = [
  {
    id: "season_2026",
    slug: "2026",
    name: "2026-27 Job Market",
    startsOn: "2026-06-01",
    endsOn: "2027-05-31",
    description: "",
    archiveNote: "",
    maintainers: [],
    createdAt: "2026-05-01T00:00:00.000Z",
    updatedAt: "2026-05-01T00:00:00.000Z",
  },
  {
    id: "season_2025",
    slug: "2025",
    name: "2025-26 Job Market",
    startsOn: "2025-06-01",
    endsOn: "2026-05-31",
    description: "",
    archiveNote: "",
    maintainers: [],
    createdAt: "2025-05-01T00:00:00.000Z",
    updatedAt: "2025-05-01T00:00:00.000Z",
  },
];

describe("TrackerPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requirePageUser).mockResolvedValue({
      id: "user_1",
      name: "Maya Chen",
      role: "member",
      createdAt: "2026-07-15T12:00:00.000Z",
      updatedAt: "2026-07-15T12:00:00.000Z",
    });
    vi.mocked(listApplicationsForUser).mockResolvedValue([]);
    vi.mocked(listPublicSeasons).mockResolvedValue(seasons);
    vi.mocked(getTrackerTitlePreferenceForUser).mockResolvedValue("university");
  });

  it("loads the selected season and its private UI preference", async () => {
    const selectedApplication = { id: "app_1" } as never;
    vi.mocked(listApplicationsForUser).mockResolvedValue([selectedApplication]);

    render(await TrackerPage({ searchParams: Promise.resolve({ season: "2025" }) }));

    expect(screen.getByTestId("tracker-view")).toHaveTextContent("university");
    expect(screen.getByRole("heading", { name: "2025-26 Tracker" })).toBeInTheDocument();
    const trackerHeader = screen.getByRole("heading", { name: "2025-26 Tracker" })
      .parentElement?.parentElement;
    expect(trackerHeader).toHaveClass(
      "grid",
      "items-center",
      "sm:items-end",
    );
    expect(getTrackerTitlePreferenceForUser).toHaveBeenCalledWith("user_1");
    expect(listApplicationsForUser).toHaveBeenCalledWith("user_1", {
      seasonSlug: "2025",
      notesPreviewLength: 500,
      limit: 51,
      offset: 0,
    });
    expect(mocks.trackerView).toHaveBeenCalledWith({
      applications: [selectedApplication],
      initialTitlePreference: "university",
      seasonLabel: "2025-26",
      seasonSlug: "2025",
      userId: "user_1",
      onMoveStatus: moveApplicationStatusAction,
      onTitlePreferenceChange: updateTrackerTitlePreferenceAction,
    });
    expect(mocks.seasonSwitcher).toHaveBeenCalledWith({
      seasons: [{ slug: "2026" }, { slug: "2025" }],
      selectedSeasonSlug: "2025",
      currentSeasonSlug: "2026",
    });
    expect(screen.getByRole("link", { name: "Browse jobs" })).toHaveAttribute(
      "href",
      "/seasons/2025",
    );
    expect(screen.getByRole("link", { name: "Add private" })).toHaveAttribute(
      "href",
      "/dashboard/jobs/new?private=true&season=2025",
    );
  });

  it("leaves empty-tracker actions to the actionable empty state", async () => {
    render(await TrackerPage({ searchParams: Promise.resolve({ season: "2025" }) }));

    expect(screen.queryByRole("link", { name: "Browse jobs" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Add private" })).not.toBeInTheDocument();
    expect(mocks.trackerView).toHaveBeenCalledWith(
      expect.objectContaining({ applications: [] }),
    );
  });

  it("renders the current season on the bare tracker route without a second request", async () => {
    render(await TrackerPage({ searchParams: Promise.resolve({}) }));

    expect(screen.getByRole("heading", { name: "2026-27 Tracker" })).toBeInTheDocument();
    expect(listApplicationsForUser).toHaveBeenCalledWith("user_1", {
      seasonSlug: "2026",
      notesPreviewLength: 500,
      limit: 51,
      offset: 0,
    });
    expect(mocks.seasonSwitcher).toHaveBeenCalledWith(
      expect.objectContaining({
        selectedSeasonSlug: "2026",
        currentSeasonSlug: "2026",
      }),
    );
  });

  it("returns not found for an unknown tracker season", async () => {
    await expect(
      TrackerPage({ searchParams: Promise.resolve({ season: "2035" }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");

    expect(listApplicationsForUser).not.toHaveBeenCalled();
  });

  it("preserves the selected season through pagination", async () => {
    vi.mocked(listApplicationsForUser).mockResolvedValue(
      Array.from({ length: 51 }, (_, index) => ({ id: `app_${index}` }) as never),
    );

    render(await TrackerPage({ searchParams: Promise.resolve({ season: "2025" }) }));

    expect(screen.getByRole("link", { name: "Next" })).toHaveAttribute(
      "href",
      "/dashboard/tracker?season=2025&page=2",
    );
  });
});
