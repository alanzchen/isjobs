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

const trackerView = vi.hoisted(() => ({ render: vi.fn() }));

vi.mock("next/navigation", () => ({ notFound: vi.fn() }));
vi.mock("@/app/actions/applications", () => ({
  moveApplicationStatusAction: vi.fn(),
  updateTrackerTitlePreferenceAction: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ requirePageUser: vi.fn() }));
vi.mock("@/lib/db/queries", () => ({
  getTrackerTitlePreferenceForUser: vi.fn(),
  listApplicationsForUser: vi.fn(),
}));
vi.mock("@/components/tracker-view", () => ({
  TrackerView: (props: {
    applications: unknown[];
    initialTitlePreference: string;
    onMoveStatus: unknown;
    onTitlePreferenceChange: unknown;
  }) => {
    trackerView.render(props);
    return <div data-testid="tracker-view">{props.initialTitlePreference}</div>;
  },
}));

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
    vi.mocked(getTrackerTitlePreferenceForUser).mockResolvedValue("university");
  });

  it("hydrates the tracker with the authenticated user's private UI preference", async () => {
    render(await TrackerPage({ searchParams: Promise.resolve({}) }));

    expect(screen.getByTestId("tracker-view")).toHaveTextContent("university");
    expect(getTrackerTitlePreferenceForUser).toHaveBeenCalledWith("user_1");
    expect(listApplicationsForUser).toHaveBeenCalledWith("user_1", {
      notesPreviewLength: 500,
      limit: 51,
      offset: 0,
    });
    expect(trackerView.render).toHaveBeenCalledWith({
      applications: [],
      initialTitlePreference: "university",
      onMoveStatus: moveApplicationStatusAction,
      onTitlePreferenceChange: updateTrackerTitlePreferenceAction,
    });
  });
});
