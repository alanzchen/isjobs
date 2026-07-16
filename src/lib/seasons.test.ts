import { describe, expect, it } from "vitest";

import {
  buildJobsRedirectPath,
  formatSeasonLabel,
  formatSeasonName,
  getPublicSeasonArchiveNote,
  getSeasonDateRange,
  getSeasonStartYear,
  isSeasonSlug,
  resolveCurrentSeason,
} from "@/lib/seasons";
import type { SeasonRecord } from "@/lib/db/types";

const seasons: SeasonRecord[] = [
  {
    id: "season_2025",
    slug: "2025",
    name: "2025 Job Market",
    startsOn: "2025-06-01",
    endsOn: "2026-05-31",
    description: "",
    archiveNote: "",
    maintainers: [],
    createdAt: "2026-05-01T00:00:00.000Z",
    updatedAt: "2026-05-01T00:00:00.000Z",
  },
  {
    id: "season_2026",
    slug: "2026",
    name: "2026 Job Market",
    startsOn: "2026-06-01",
    endsOn: "2027-05-31",
    description: "",
    archiveNote: "",
    maintainers: [],
    createdAt: "2026-05-01T00:00:00.000Z",
    updatedAt: "2026-05-01T00:00:00.000Z",
  },
];

describe("season slug contract", () => {
  it("accepts a four-digit starting year and derives its display labels", () => {
    expect(isSeasonSlug("2026")).toBe(true);
    expect(formatSeasonLabel("2026")).toBe("2026-27");
    expect(formatSeasonName("2026")).toBe("2026-27 Job Market");
  });

  it.each(["2026-27", "26", " 2026 ", "+2026", "abcd"])(
    "rejects the noncanonical slug %j",
    (slug) => {
      expect(isSeasonSlug(slug)).toBe(false);
      expect(() => formatSeasonLabel(slug)).toThrow("Season slug must be exactly four digits");
    },
  );
});

describe("season date helpers", () => {
  it("infers the job-market starting year around the June boundary", () => {
    expect(getSeasonStartYear(new Date("2026-05-07T12:00:00.000Z"))).toBe(2025);
    expect(getSeasonStartYear(new Date("2026-06-20T12:00:00.000Z"))).toBe(2026);
  });

  it("builds the default June-to-before-June date range for a season", () => {
    expect(getSeasonDateRange(2026)).toEqual({
      startsOn: "2026-06-01",
      endsOn: "2027-05-31",
    });
  });

  it("resolves the current season by stored date range first", () => {
    const customSeason: SeasonRecord = {
      ...seasons[1],
      startsOn: "2026-05-01",
      endsOn: "2027-04-30",
    };

    expect(resolveCurrentSeason([seasons[0], customSeason], new Date("2026-05-07T12:00:00.000Z"))?.slug).toBe(
      "2026",
    );
  });

  it("falls back to the latest season when no date range matches", () => {
    expect(resolveCurrentSeason(seasons, new Date("2030-01-01T12:00:00.000Z"))?.slug).toBe("2026");
  });

  it("builds the /jobs redirect target from the resolved current season", () => {
    expect(buildJobsRedirectPath(seasons, new Date("2026-06-20T12:00:00.000Z"))).toBe("/seasons/2026");
  });

  it("hides migration-only backfill notes from public season pages", () => {
    expect(
      getPublicSeasonArchiveNote({
        ...seasons[0],
        archiveNote: "Backfilled from existing job rows during the season schema migration.",
      }),
    ).toBe("");
  });
});
