import { describe, expect, it } from "vitest";

import { searchUniversityOptions } from "@/lib/universities";
import type { UniversityAliasRecord, UniversityRecord } from "@/lib/db/types";

const universities: UniversityRecord[] = [
  {
    id: "umn",
    name: "University of Minnesota",
    slug: "university-of-minnesota",
    website: "https://umn.edu",
    city: "Minneapolis",
    stateProvince: "MN",
    country: "United States",
    region: "North America",
    createdAt: "2026-05-01T00:00:00.000Z",
    updatedAt: "2026-05-01T00:00:00.000Z",
  },
  {
    id: "ebs",
    name: "European Business School",
    slug: "european-business-school",
    website: "",
    city: "Oestrich-Winkel",
    stateProvince: "",
    country: "Germany",
    region: "Europe",
    createdAt: "2026-05-01T00:00:00.000Z",
    updatedAt: "2026-05-01T00:00:00.000Z",
  },
];

const aliases: UniversityAliasRecord[] = [
  { id: "alias_1", universityId: "umn", alias: "UMN" },
  { id: "alias_2", universityId: "umn", alias: "Carlson School" },
];

describe("university autocomplete", () => {
  it("matches canonical university names", () => {
    expect(searchUniversityOptions({ universities, aliases, query: "minn" })).toEqual([
      expect.objectContaining({
        id: "umn",
        name: "University of Minnesota",
        region: "North America",
        matchedAlias: undefined,
      }),
    ]);
  });

  it("matches aliases while returning the canonical university", () => {
    expect(searchUniversityOptions({ universities, aliases, query: "carlson" })).toEqual([
      expect.objectContaining({
        id: "umn",
        name: "University of Minnesota",
        matchedAlias: "Carlson School",
      }),
    ]);
  });

  it("normalizes case, punctuation, and accents for matching", () => {
    expect(searchUniversityOptions({ universities, aliases, query: "Oestrich Winkel" })[0]?.id).toBe("ebs");
  });
});
