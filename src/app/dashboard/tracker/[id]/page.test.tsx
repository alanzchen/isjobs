import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import TrackerDetailPage from "@/app/dashboard/tracker/[id]/page";
import { requirePageUser } from "@/lib/auth";
import {
  getApplicationForUser,
  getTrackerTitlePreferenceForUser,
  listApplicationEvents,
} from "@/lib/db/queries";
import type { ApplicationRecord } from "@/lib/db/types";

const pagination = vi.hoisted(() => ({ render: vi.fn() }));

vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));
vi.mock("@/lib/auth", () => ({ requirePageUser: vi.fn() }));
vi.mock("@/lib/db/queries", () => ({
  getApplicationForUser: vi.fn(),
  getTrackerTitlePreferenceForUser: vi.fn(),
  listApplicationEvents: vi.fn(),
}));
vi.mock("@/components/application-status-form", () => ({
  ApplicationStatusForm: () => <div data-testid="application-status-form" />,
}));
vi.mock("@/components/collection-pagination", () => ({
  CollectionPagination: (props: unknown) => {
    pagination.render(props);
    return <div data-testid="timeline-pagination" />;
  },
}));
vi.mock("@/components/tracker-application-site-tools", () => ({
  TrackerApplicationSiteTools: () => null,
}));

const application: ApplicationRecord = {
  id: "app_1",
  userId: "user_1",
  jobId: null,
  seasonSlug: "2025",
  seasonName: "2025-26 Job Market",
  externalTitle: "Assistant Professor",
  externalOrganization: "Example University",
  externalUrl: "https://example.edu/jobs/1",
  status: "saved",
  priority: "medium",
  deadline: "2026-02-01",
  notes: "",
  job: null,
  createdAt: "2025-07-01T12:00:00.000Z",
  updatedAt: "2025-07-01T12:00:00.000Z",
};

describe("TrackerDetailPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requirePageUser).mockResolvedValue({
      id: "user_1",
      name: "Test User",
      role: "member",
      createdAt: "2025-07-01T00:00:00.000Z",
      updatedAt: "2025-07-01T00:00:00.000Z",
    });
    vi.mocked(getApplicationForUser).mockResolvedValue(application);
    vi.mocked(getTrackerTitlePreferenceForUser).mockResolvedValue("job");
    vi.mocked(listApplicationEvents).mockResolvedValue([]);
  });

  it("uses the stored application season for navigation when the query disagrees", async () => {
    render(
      await TrackerDetailPage({
        params: Promise.resolve({ id: "app_1" }),
        searchParams: Promise.resolve({ season: "2026" }),
      }),
    );

    expect(screen.getByRole("link", { name: "Back to 2025-26 tracker" })).toHaveAttribute(
      "href",
      "/dashboard/tracker?season=2025",
    );
    expect(pagination.render).toHaveBeenCalledWith({
      basePath: "/dashboard/tracker/app_1",
      currentPage: 1,
      hasNextPage: false,
      query: { season: "2025" },
    });
  });

  it("explains that an unpublished listing does not change the private application", async () => {
    vi.mocked(getApplicationForUser).mockResolvedValue({
      ...application,
      jobId: "job_1",
      job: {
        slug: "assistant-professor-information-systems",
        positionName: "Assistant Professor in Information Systems",
        university: "Example University",
        region: "North America",
        status: "archived",
      },
    });

    render(
      await TrackerDetailPage({
        params: Promise.resolve({ id: "app_1" }),
      }),
    );

    const notice = screen.getByRole("note", { name: "Listing unpublished" });
    expect(notice).toHaveTextContent("This job post is no longer public.");
    expect(notice).toHaveTextContent(
      "Your private application status, notes, and timeline are unchanged.",
    );
    expect(screen.queryByRole("link", { name: "Public post" })).not.toBeInTheDocument();
    expect(screen.getByTestId("application-status-form")).toBeInTheDocument();
  });
});
