import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import UniversityDetailPage, {
  generateMetadata,
} from "@/app/universities/[slug]/page";
import {
  getPublicUniversityBySlug,
  listPublicUniversityJobsPage,
} from "@/lib/public-data";
import type { PublicJobRecord } from "@/lib/public-records";
import type { UniversityProfileRecord } from "@/lib/university-records";

const navigation = vi.hoisted(() => ({ notFound: vi.fn() }));

vi.mock("next/navigation", () => ({
  notFound: navigation.notFound.mockImplementation(() => {
    throw new Error("not found");
  }),
}));

vi.mock("@/lib/public-data", () => ({
  deferPublicDataToRequestWhenDatabaseUnavailable: vi.fn(async () => undefined),
  getPublicUniversityBySlug: vi.fn(),
  listPublicUniversityJobsPage: vi.fn(),
}));

const university: UniversityProfileRecord = {
  slug: "example-university",
  name: "Example University",
  website: "https://example.test/university",
  city: "Example City",
  stateProvince: "Minnesota",
  country: "United States",
  region: "North America",
  researchClassification: {
    scheme: "carnegie_research",
    editionYear: 2025,
    code: "R2",
    label: "Research 2: High Spending and Doctorate Production",
    sourceName: "Carnegie Classifications",
    sourceUrl: "https://example.test/carnegie-data",
    publishedOn: "2025-02-13",
    retrievedOn: "2026-08-29",
    license: "CC BY-NC-SA 4.0",
  },
  institutionalClassification: null,
  publishedSeasonCount: 2,
  publishedJobCount: 2,
  updatedAt: "2026-08-20T00:00:00.000Z",
};

const jobs: PublicJobRecord[] = [
  {
    id: "job_2026",
    slug: "assistant-professor-2026",
    positionName: "Assistant Professor",
    university: university.name,
    universityId: "university_1",
    schoolDepartment: "Information Systems",
    url: "https://example.test/jobs/2026",
    applicationUrl: "",
    type: ["Assistant Professor"],
    tenureTrack: "tenure_track",
    deadline: "2026-10-01",
    deadlineIsPriority: true,
    postedOn: "2026-07-01",
    region: "North America",
    seasonSlug: "2026",
    seasonName: "2026 Job Market",
    createdAt: "2026-07-02T00:00:00.000Z",
    updatedAt: "2026-07-02T00:00:00.000Z",
  },
  {
    id: "job_2025",
    slug: "lecturer-2025",
    positionName: "Lecturer",
    university: university.name,
    universityId: "university_1",
    schoolDepartment: "Business",
    url: "https://example.test/jobs/2025",
    applicationUrl: "",
    type: ["Teaching Faculty"],
    tenureTrack: "non_tenure_track",
    deadline: "",
    deadlineIsPriority: false,
    postedOn: "",
    region: "North America",
    seasonSlug: "2025",
    seasonName: "2025 Job Market",
    createdAt: "2025-07-02T00:00:00.000Z",
    updatedAt: "2025-07-02T00:00:00.000Z",
  },
];

describe("UniversityDetailPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getPublicUniversityBySlug).mockResolvedValue(university);
    vi.mocked(listPublicUniversityJobsPage).mockResolvedValue({
      jobs,
      totalCount: jobs.length,
    });
  });

  it("renders provenance, separate classifications, and newest-first history", async () => {
    render(await UniversityDetailPage({
      params: Promise.resolve({ slug: university.slug }),
      searchParams: Promise.resolve({}),
    }));

    expect(getPublicUniversityBySlug).toHaveBeenCalledWith(university.slug);
    expect(listPublicUniversityJobsPage).toHaveBeenCalledWith(university.slug, 1);
    expect(screen.getByRole("heading", { level: 1, name: university.name })).toBeInTheDocument();
    expect(screen.getByText("Example City, Minnesota, United States")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /University website/ })).toHaveAttribute(
      "href",
      university.website,
    );

    const classifications = screen.getByRole("region", { name: "Carnegie classifications" });
    expect(within(classifications).getByRole("heading", {
      name: "Research Activity Designation",
    })).toBeInTheDocument();
    expect(within(classifications).getByText(university.researchClassification!.label)).toBeInTheDocument();
    expect(within(classifications).getByText("2025 edition")).toBeInTheDocument();
    expect(within(classifications).getByRole("link", {
      name: /Carnegie Classifications/,
    })).toHaveAttribute("href", "https://example.test/carnegie-data");
    expect(within(classifications).getByText("CC BY-NC-SA 4.0")).toBeInTheDocument();
    expect(within(classifications).getByText(
      "Carnegie classification not available",
    )).toBeInTheDocument();
    expect(within(classifications).getByText(/does not infer a teaching mission/i)).toBeInTheDocument();

    const history = screen.getByRole("region", { name: "Published job history" });
    expect(within(history).getByRole("region", {
      name: "Published job history table",
    })).toHaveAttribute("tabindex", "0");
    const rows = within(history).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("2026 Job Market");
    expect(rows[1]).toHaveTextContent("2025 Job Market");
    expect(within(history).getByRole("link", { name: "Assistant Professor" })).toHaveAttribute(
      "href",
      "/jobs/assistant-professor-2026",
    );
    expect(within(history).getByText("Priority")).toBeInTheDocument();
    expect(within(history).getByText("Not provided")).toBeInTheDocument();
  });

  it("publishes profile-specific metadata", async () => {
    await expect(generateMetadata({
      params: Promise.resolve({ slug: university.slug }),
      searchParams: Promise.resolve({}),
    })).resolves.toMatchObject({
      title: university.name,
      description: expect.stringContaining("2 published IS Jobs records across 2 seasons"),
      alternates: { canonical: "/universities/example-university" },
    });

    await expect(generateMetadata({
      params: Promise.resolve({ slug: university.slug }),
      searchParams: Promise.resolve({ page: "2" }),
    })).resolves.toMatchObject({
      alternates: { canonical: "/universities/example-university?page=2" },
    });
  });

  it("renders incomplete provenance without empty links or detail rows", async () => {
    vi.mocked(getPublicUniversityBySlug).mockResolvedValue({
      ...university,
      researchClassification: {
        ...university.researchClassification!,
        sourceUrl: "",
        retrievedOn: "",
        license: "",
      },
    });

    render(await UniversityDetailPage({
      params: Promise.resolve({ slug: university.slug }),
      searchParams: Promise.resolve({}),
    }));

    const classifications = screen.getByRole("region", { name: "Carnegie classifications" });
    const sourceName = within(classifications).getByText("Carnegie Classifications");
    expect(sourceName.closest("a")).toBeNull();
    expect(within(classifications).queryByText("Retrieved")).not.toBeInTheDocument();
    expect(within(classifications).queryByText("License")).not.toBeInTheDocument();
  });

  it("does not expose non-HTTP university or provenance links", async () => {
    vi.mocked(getPublicUniversityBySlug).mockResolvedValue({
      ...university,
      website: "javascript:alert(1)",
      researchClassification: {
        ...university.researchClassification!,
        sourceUrl: "data:text/html,unsafe",
      },
    });

    render(await UniversityDetailPage({
      params: Promise.resolve({ slug: university.slug }),
      searchParams: Promise.resolve({}),
    }));

    expect(screen.queryByRole("link", { name: /University website/ })).not.toBeInTheDocument();
    const sourceName = screen.getByText("Carnegie Classifications");
    expect(sourceName.closest("a")).toBeNull();
  });

  it("does not link an unassigned-season history record to an invalid season URL", async () => {
    vi.mocked(listPublicUniversityJobsPage).mockResolvedValue({
      jobs: [{
        ...jobs[1],
        seasonSlug: "",
        seasonName: "Unassigned season",
      }],
      totalCount: 1,
    });

    render(await UniversityDetailPage({
      params: Promise.resolve({ slug: university.slug }),
      searchParams: Promise.resolve({}),
    }));

    const seasonCell = screen.getByText("Unassigned season").closest("td");
    expect(seasonCell).not.toBeNull();
    expect(within(seasonCell!).queryByRole("link")).not.toBeInTheDocument();
  });

  it("returns 404 for unknown profiles and out-of-range history pages", async () => {
    vi.mocked(getPublicUniversityBySlug).mockResolvedValueOnce(undefined);
    vi.mocked(listPublicUniversityJobsPage).mockResolvedValueOnce(undefined);

    await expect(UniversityDetailPage({
      params: Promise.resolve({ slug: "missing" }),
      searchParams: Promise.resolve({}),
    })).rejects.toThrow("not found");

    vi.mocked(getPublicUniversityBySlug).mockResolvedValueOnce(university);
    vi.mocked(listPublicUniversityJobsPage).mockResolvedValueOnce({
      jobs: [],
      totalCount: 2,
    });
    await expect(UniversityDetailPage({
      params: Promise.resolve({ slug: university.slug }),
      searchParams: Promise.resolve({ page: "2" }),
    })).rejects.toThrow("not found");
  });
});
