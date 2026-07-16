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
import { privateJobsDefaultSort } from "@/lib/job-sort";

describe("job filter URL utilities", () => {
  it("accepts only job and season listing return paths", () => {
    expect(safeJobBasePath("/jobs")).toBe("/jobs");
    expect(safeJobBasePath("/seasons/2025")).toBe("/seasons/2025");
    expect(safeJobBasePath("//evil.example")).toBe("/jobs");
    expect(safeJobBasePath("/seasons/../../admin")).toBe("/jobs");
  });
  it("normalizes repeated type, track, and region params into multi-select filters", () => {
    expect(
      normalizeJobFilters({
        q: "assis",
        type: ["Assistant Professor", "Associate Professor"],
        track: ["tenure_track", "unsure"],
        region: ["North America", "Europe"],
      }),
    ).toEqual({
      q: "assis",
      types: ["Assistant Professor", "Associate Professor"],
      tracks: ["tenure_track", "unsure"],
      regions: ["North America", "Europe"],
    });
  });

  it("ignores all and invalid multi-select values", () => {
    expect(
      normalizeJobFilters({
        q: "",
        type: ["all", "Open Rank", "Bad Type", "Professor"],
        track: ["all", "not_a_track", "non_tenure_track"],
        region: ["all", "Atlantis", "Asia"],
      }),
    ).toEqual({
      q: "",
      types: ["Professor"],
      tracks: ["non_tenure_track"],
      regions: ["Asia"],
    });
  });

  it("builds stable job links with repeated query params", () => {
    expect(
      buildJobFilterHref({
        q: "ai",
        types: ["Assistant Professor", "Teaching Faculty"],
        tracks: ["tenure_track", "unsure"],
        regions: ["North America", "Asia"],
      }),
    ).toBe(
      "/jobs?q=ai&type=Assistant+Professor&type=Teaching+Faculty&track=tenure_track&track=unsure&region=North+America&region=Asia",
    );
  });

  it("preserves nondefault sort state while keeping the public default canonical", () => {
    const filters: NormalizedJobFilters = {
      q: "ai",
      types: ["Assistant Professor"],
      tracks: [],
      regions: ["Europe"],
    };

    expect(
      buildJobFilterHref(filters, "/seasons/2023", {
        key: "posted",
        direction: "desc",
      }),
    ).toBe(
      "/seasons/2023?q=ai&type=Assistant+Professor&region=Europe&sort=posted&direction=desc",
    );
    expect(
      buildJobFilterHref(filters, "/seasons/2023", {
        key: "deadline",
        direction: "asc",
      }),
    ).toBe("/seasons/2023?q=ai&type=Assistant+Professor&region=Europe");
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
      tracks: ["tenure_track"],
      regions: ["Europe"],
    };

    expect(buildJobPageHref(filters, 1, "/seasons/2023")).toBe(
      "/seasons/2023?q=ai&type=Assistant+Professor&track=tenure_track&region=Europe",
    );
    expect(buildJobPageHref(filters, 3, "/seasons/2023")).toBe(
      "/seasons/2023?q=ai&type=Assistant+Professor&track=tenure_track&region=Europe&page=3",
    );
    expect(
      buildJobPageHref(filters, 3, "/seasons/2023", {
        key: "added",
        direction: "asc",
      }),
    ).toBe(
      "/seasons/2023?q=ai&type=Assistant+Professor&track=tenure_track&region=Europe&sort=added&direction=asc&page=3",
    );
  });

  it("builds date-sort links that reset pagination and toggle the active direction", () => {
    const filters: NormalizedJobFilters = {
      q: "ai",
      types: [],
      tracks: [],
      regions: ["Europe"],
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
  });

  it("generates readable default names from the active filter", () => {
    expect(
      generateJobFilterName({
        q: "ai",
        types: ["Assistant Professor", "Teaching Faculty"],
        tracks: ["tenure_track"],
        regions: ["North America", "Asia"],
      }),
    ).toBe("ai - Assistant Professor, Teaching Faculty - Tenure Track - North America, Asia");
  });

  it("uses a neutral name when there is no active filter", () => {
    expect(generateJobFilterName({ q: "", types: [], tracks: [], regions: [] })).toBe("All jobs");
  });
});
