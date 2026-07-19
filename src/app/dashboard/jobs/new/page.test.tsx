import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import NewJobPage from "@/app/dashboard/jobs/new/page";
import type { SeasonRecord } from "@/lib/db/types";
import { listPublicSeasons, listPublicUniversityOptions } from "@/lib/public-data";

const form = vi.hoisted(() => ({ render: vi.fn() }));

vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));
vi.mock("next/server", () => ({ connection: vi.fn(async () => undefined) }));
vi.mock("@/lib/public-data", () => ({
  listPublicSeasons: vi.fn(),
  listPublicUniversityOptions: vi.fn(),
}));
vi.mock("@/components/job-submission-form", () => ({
  JobSubmissionForm: (props: unknown) => {
    form.render(props);
    return <div data-testid="job-submission-form" />;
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

describe("dashboard NewJobPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listPublicUniversityOptions).mockResolvedValue([]);
    vi.mocked(listPublicSeasons).mockResolvedValue(seasons);
  });

  it("defaults general submissions to the current tracker season", async () => {
    render(await NewJobPage({ searchParams: Promise.resolve({}) }));

    expect(screen.getByText(/published immediately/i)).toBeInTheDocument();
    expect(screen.queryByText(/moderation/i)).not.toBeInTheDocument();
    expect(form.render).toHaveBeenCalledWith({
      defaultPrivate: false,
      trackerSeason: { slug: "2026", name: "2026-27 Job Market" },
      universities: [],
    });
  });

  it("carries a selected archived tracker into private job creation", async () => {
    render(
      await NewJobPage({
        searchParams: Promise.resolve({ private: "true", season: "2025" }),
      }),
    );

    expect(form.render).toHaveBeenCalledWith({
      defaultPrivate: true,
      trackerSeason: { slug: "2025", name: "2025-26 Job Market" },
      universities: [],
    });
  });

  it("returns not found for an unknown tracker season", async () => {
    await expect(
      NewJobPage({ searchParams: Promise.resolve({ private: "true", season: "2035" }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
