import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  generateMetadata,
  UniversitiesPageContent,
} from "@/app/universities/page";
import { listPublicUniversitiesPage } from "@/lib/public-data";
import type { UniversityDirectoryRecord } from "@/lib/university-records";

const navigation = vi.hoisted(() => ({ notFound: vi.fn() }));

vi.mock("next/navigation", () => ({
  notFound: navigation.notFound.mockImplementation(() => {
    throw new Error("not found");
  }),
}));

vi.mock("@/lib/public-data", () => ({
  deferPublicDataToRequestWhenDatabaseUnavailable: vi.fn(async () => undefined),
  listPublicUniversitiesPage: vi.fn(),
}));

const university: UniversityDirectoryRecord = {
  slug: "example-university",
  name: "Example University",
  region: "North America",
  researchClassification: {
    scheme: "carnegie_research",
    editionYear: 2025,
    code: "R1",
    label: "Research 1: Very High Spending and Doctorate Production",
    sourceName: "Carnegie Classifications",
    sourceUrl: "https://example.test/carnegie",
    publishedOn: "2025-02-13",
    retrievedOn: "2026-08-29",
    license: "CC BY-NC-SA 4.0",
  },
  institutionalClassification: {
    scheme: "carnegie_institutional",
    editionYear: 2025,
    code: "synthetic-code",
    label: "Special Focus: Other",
    sourceName: "Carnegie Classifications",
    sourceUrl: "https://example.test/carnegie",
    publishedOn: "2025-02-13",
    retrievedOn: "2026-08-29",
    license: "CC BY-NC-SA 4.0",
  },
  publishedSeasonCount: 3,
  publishedJobCount: 7,
  updatedAt: "2026-08-20T00:00:00.000Z",
};

describe("UniversitiesPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listPublicUniversitiesPage).mockResolvedValue({
      universities: [university],
      totalCount: 51,
    });
  });

  it("publishes canonical metadata for the directory and unfiltered pages", async () => {
    await expect(generateMetadata({
      searchParams: Promise.resolve({}),
    })).resolves.toMatchObject({
      title: "Universities",
      description: expect.stringContaining("Carnegie classifications"),
      alternates: { canonical: "/universities" },
    });

    await expect(generateMetadata({
      searchParams: Promise.resolve({ page: "2" }),
    })).resolves.toMatchObject({
      alternates: { canonical: "/universities?page=2" },
    });
  });

  it("keeps filtered directory pages out of the index and canonicalizes them to the directory", async () => {
    await expect(generateMetadata({
      searchParams: Promise.resolve({ q: "Example", research: "r1", page: "2" }),
    })).resolves.toMatchObject({
      alternates: { canonical: "/universities" },
      robots: { index: false, follow: true },
    });
  });

  it("normalizes filters and renders a paginated semantic directory", async () => {
    render(await UniversitiesPageContent({
      searchParams: Promise.resolve({
        q: "  Example  ",
        research: "R1",
        page: "2",
      }),
    }));

    expect(listPublicUniversitiesPage).toHaveBeenCalledWith({
      q: "Example",
      research: "r1",
      page: 2,
    });
    expect(screen.getByRole("heading", { level: 1, name: "Universities" })).toBeInTheDocument();
    expect(screen.getByLabelText("Search universities")).toHaveValue("Example");
    expect(screen.getByLabelText("Search universities")).toHaveAttribute("maxlength", "200");
    expect(screen.getByLabelText("Research designation")).toHaveValue("r1");
    expect(screen.getByRole("status")).toHaveTextContent(
      "Showing 51–51 of 51 universities matching your search.",
    );

    const table = screen.getByRole("table", {
      name: "Universities with published IS Jobs records",
    });
    expect(screen.getByRole("region", { name: "University directory table" })).toHaveAttribute(
      "tabindex",
      "0",
    );
    expect(within(table).getByRole("columnheader", { name: "University" })).toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: "Region" })).toBeInTheDocument();
    expect(within(table).queryByRole("columnheader", { name: "Location" })).not.toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: "Research designation" })).toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: "Institutional classification" })).toBeInTheDocument();
    expect(within(table).getByRole("link", { name: university.name })).toHaveAttribute(
      "href",
      "/universities/example-university",
    );
    expect(within(table).getByText(university.researchClassification!.label)).toBeInTheDocument();
    expect(within(table).getByText("North America")).toBeInTheDocument();
    expect(screen.getByLabelText("Search universities")).toHaveAttribute(
      "placeholder",
      "Name, alias, or region",
    );
    expect(screen.getByRole("link", { name: "Previous" })).toHaveAttribute(
      "href",
      "/universities?q=Example&research=r1",
    );
    expect(screen.getByRole("link", { name: "Previous" })).toHaveAttribute("rel", "prev");
  });

  it("explains a filtered empty state", async () => {
    vi.mocked(listPublicUniversitiesPage).mockResolvedValue({
      universities: [],
      totalCount: 0,
    });

    render(await UniversitiesPageContent({
      searchParams: Promise.resolve({ research: "unavailable" }),
    }));

    expect(screen.getByRole("status")).toHaveTextContent("No universities match your search.");
    expect(screen.getByText(/remove the research designation filter/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Clear" })).toHaveAttribute(
      "href",
      "/universities",
    );
  });

  it("encodes legacy university slugs when linking from the directory", async () => {
    vi.mocked(listPublicUniversitiesPage).mockResolvedValue({
      universities: [{ ...university, slug: "Legacy_Name 1" }],
      totalCount: 1,
    });

    render(await UniversitiesPageContent({
      searchParams: Promise.resolve({}),
    }));

    expect(screen.getByRole("link", { name: university.name })).toHaveAttribute(
      "href",
      "/universities/Legacy_Name%201",
    );
  });

  it("returns 404 for an out-of-range page", async () => {
    vi.mocked(listPublicUniversitiesPage).mockResolvedValue({
      universities: [],
      totalCount: 51,
    });

    await expect(UniversitiesPageContent({
      searchParams: Promise.resolve({ page: "3" }),
    })).rejects.toThrow("not found");
    expect(navigation.notFound).toHaveBeenCalledOnce();
  });
});
