import { describe, expect, it } from "vitest";

import {
  buildJobFilterHref,
  buildJobPageHref,
  buildJobSortLinks,
  generateJobFilterName,
  normalizeJobFilters,
  normalizeJobPage,
  safeJobBasePath,
  type NormalizedJobFilters,
} from "@/lib/job-filter-utils";
import { privateJobsDefaultSort, seasonJobsDefaultSort } from "@/lib/job-sort";

describe("job filter URL utilities", () => {
  it("accepts only job and season listing return paths", () => {
    expect(safeJobBasePath("/jobs")).toBe("/jobs");
    expect(safeJobBasePath("/seasons/2025")).toBe("/seasons/2025");
    expect(safeJobBasePath("//evil.example")).toBe("/jobs");
    expect(safeJobBasePath("/seasons/../../admin")).toBe("/jobs");
  });
  it("normalizes repeated type, region, and tenure-track params into multi-select filters", () => {
    expect(
      normalizeJobFilters({
        q: "assis",
        type: ["Assistant Professor", "Associate Professor"],
        region: ["North America", "Europe"],
        tenureTrack: ["tenure_track", "non_tenure_track"],
      }),
    ).toEqual({
      q: "assis",
      types: ["Assistant Professor", "Associate Professor"],
      regions: ["North America", "Europe"],
      tenureTracks: ["tenure_track", "non_tenure_track"],
    });
  });

  it("ignores all and invalid multi-select values", () => {
    expect(
      normalizeJobFilters({
        q: "",
        type: ["all", "Open Rank", "Bad Type", "Professor"],
        region: ["all", "Atlantis", "Asia"],
        tenureTrack: ["all", "invalid", "unsure"],
      }),
    ).toEqual({
      q: "",
      types: ["Professor"],
      regions: ["Asia"],
      tenureTracks: ["unsure"],
    });
  });

  it("normalizes the show-past deadline opt-out from the final checkbox value", () => {
    expect(normalizeJobFilters({ showPastDeadlines: "true" })).toEqual({
      q: "",
      types: [],
      regions: [],
      tenureTracks: [],
      showPastDeadlines: true,
    });
    expect(
      normalizeJobFilters({ showPastDeadlines: ["true", "false"] }),
    ).toEqual({
      q: "",
      types: [],
      regions: [],
      tenureTracks: [],
    });
    expect(
      normalizeJobFilters({ showPastDeadlines: ["false", "true"] }),
    ).toEqual({
      q: "",
      types: [],
      regions: [],
      tenureTracks: [],
      showPastDeadlines: true,
    });
    expect(normalizeJobFilters({ showPastDeadlines: "invalid" })).toEqual({
      q: "",
      types: [],
      regions: [],
      tenureTracks: [],
    });
  });

  it("builds stable job links with repeated query params", () => {
    expect(
      buildJobFilterHref({
        q: "ai",
        types: ["Assistant Professor", "Teaching Faculty"],
        regions: ["North America", "Asia"],
        tenureTracks: ["tenure_track"],
      }),
    ).toBe("/jobs?q=ai&type=Assistant+Professor&type=Teaching+Faculty&region=North+America&region=Asia&tenureTrack=tenure_track");
  });

  it("preserves nondefault sort state while keeping the public default canonical", () => {
    const filters: NormalizedJobFilters = {
      q: "ai",
      types: ["Assistant Professor"],
      regions: ["Europe"],
      tenureTracks: ["tenure_track"],
    };

    expect(
      buildJobFilterHref(filters, "/seasons/2023", {
        key: "posted",
        direction: "desc",
      }),
    ).toBe(
      "/seasons/2023?q=ai&type=Assistant+Professor&region=Europe&tenureTrack=tenure_track&sort=posted&direction=desc",
    );
    expect(
      buildJobFilterHref(filters, "/seasons/2023", {
        key: "deadline",
        direction: "asc",
      }),
    ).toBe("/seasons/2023?q=ai&type=Assistant+Professor&region=Europe&tenureTrack=tenure_track");
  });

  it("keeps the recently added season default canonical and serializes deadline opt-out state", () => {
    const filters: NormalizedJobFilters = {
      q: "ai",
      types: [],
      regions: ["Europe"],
      tenureTracks: [],
    };

    expect(
      buildJobFilterHref(
        filters,
        "/seasons/2023",
        seasonJobsDefaultSort,
        seasonJobsDefaultSort,
      ),
    ).toBe("/seasons/2023?q=ai&region=Europe");
    expect(
      buildJobFilterHref(
        filters,
        "/seasons/2023",
        { key: "deadline", direction: "asc" },
        seasonJobsDefaultSort,
      ),
    ).toBe(
      "/seasons/2023?q=ai&region=Europe&sort=deadline&direction=asc",
    );
    expect(
      buildJobFilterHref(
        { ...filters, showPastDeadlines: true },
        "/seasons/2023",
        { key: "deadline", direction: "asc" },
        seasonJobsDefaultSort,
      ),
    ).toBe(
      "/seasons/2023?q=ai&region=Europe&sort=deadline&direction=asc&showPastDeadlines=true",
    );
    expect(
      buildJobFilterHref(
        { ...filters, showPastDeadlines: true },
        "/seasons/2023",
        { key: "posted", direction: "desc" },
        seasonJobsDefaultSort,
      ),
    ).toBe(
      "/seasons/2023?q=ai&region=Europe&sort=posted&direction=desc",
    );
  });

  it("normalizes absent, repeated, and invalid page values", () => {
    expect(normalizeJobPage(undefined)).toBe(1);
    expect(normalizeJobPage(["2", "9"])).toBe(2);

    for (const value of ["0", "-1", "1.5", "abc", "9007199254740992"]) {
      expect(normalizeJobPage(value)).toBe(1);
    }
  });

  it("builds page links that preserve active filters and omit page one", () => {
    const filters: NormalizedJobFilters = {
      q: "ai",
      types: ["Assistant Professor"],
      regions: ["Europe"],
      tenureTracks: ["tenure_track"],
    };

    expect(buildJobPageHref(filters, 1, "/seasons/2023")).toBe(
      "/seasons/2023?q=ai&type=Assistant+Professor&region=Europe&tenureTrack=tenure_track",
    );
    expect(buildJobPageHref(filters, 3, "/seasons/2023")).toBe(
      "/seasons/2023?q=ai&type=Assistant+Professor&region=Europe&tenureTrack=tenure_track&page=3",
    );
    expect(
      buildJobPageHref(filters, 3, "/seasons/2023", {
        key: "added",
        direction: "asc",
      }),
    ).toBe(
      "/seasons/2023?q=ai&type=Assistant+Professor&region=Europe&tenureTrack=tenure_track&sort=added&direction=asc&page=3",
    );

    const showPastFilters = { ...filters, showPastDeadlines: true as const };
    expect(
      buildJobPageHref(
        showPastFilters,
        3,
        "/seasons/2023",
        { key: "deadline", direction: "asc" },
        seasonJobsDefaultSort,
      ),
    ).toBe(
      "/seasons/2023?q=ai&type=Assistant+Professor&region=Europe&tenureTrack=tenure_track&sort=deadline&direction=asc&showPastDeadlines=true&page=3",
    );
    expect(
      buildJobPageHref(
        showPastFilters,
        3,
        "/seasons/2023",
        seasonJobsDefaultSort,
        seasonJobsDefaultSort,
      ),
    ).toBe(
      "/seasons/2023?q=ai&type=Assistant+Professor&region=Europe&tenureTrack=tenure_track&page=3",
    );
  });

  it("builds date-sort links that reset pagination and toggle the active direction", () => {
    const filters: NormalizedJobFilters = {
      q: "ai",
      types: [],
      regions: ["Europe"],
      tenureTracks: [],
    };

    expect(
      buildJobSortLinks(
        filters,
        { key: "posted", direction: "desc" },
        "/seasons/2023",
      ),
    ).toEqual({
      deadline: "/seasons/2023?q=ai&region=Europe",
      posted: "/seasons/2023?q=ai&region=Europe&sort=posted&direction=asc",
      added: "/seasons/2023?q=ai&region=Europe&sort=added&direction=desc",
    });

    expect(
      buildJobSortLinks(
        filters,
        privateJobsDefaultSort,
        "/dashboard/submissions",
        privateJobsDefaultSort,
      ).deadline,
    ).toBe(
      "/dashboard/submissions?q=ai&region=Europe&sort=deadline&direction=asc",
    );

    expect(
      buildJobSortLinks(
        { ...filters, showPastDeadlines: true },
        { key: "deadline", direction: "asc" },
        "/seasons/2023",
        seasonJobsDefaultSort,
      ),
    ).toEqual({
      deadline: "/seasons/2023?q=ai&region=Europe&sort=deadline&direction=desc&showPastDeadlines=true",
      posted: "/seasons/2023?q=ai&region=Europe&sort=posted&direction=desc",
      added: "/seasons/2023?q=ai&region=Europe",
    });
  });

  it("generates readable default names from the active filter", () => {
    expect(
      generateJobFilterName({
        q: "ai",
        types: ["Assistant Professor", "Teaching Faculty"],
        regions: ["North America", "Asia"],
        tenureTracks: ["tenure_track"],
      }),
    ).toBe("ai - Assistant Professor, Teaching Faculty - North America, Asia - Tenure Track");
  });

  it("uses a neutral name when there is no active filter", () => {
    expect(generateJobFilterName({ q: "", types: [], regions: [], tenureTracks: [] })).toBe("All jobs");
  });
});
