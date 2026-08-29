import { describe, expect, it } from "vitest";

import {
  maximumUniversitySearchLength,
  normalizeUniversityDirectoryFilters,
  publicUniversitiesPageSize,
  publicUniversityJobsPageSize,
  safeExternalHttpUrl,
  universityResearchFilterCode,
  universityResearchFilterLabel,
} from "@/lib/university-records";

describe("university directory records", () => {
  it("normalizes the directory query, research filter, and page", () => {
    expect(normalizeUniversityDirectoryFilters({
      q: ["  Minnesota  ", "ignored"],
      research: ["R1", "r2"],
      page: ["3", "4"],
    })).toEqual({
      q: "Minnesota",
      research: "r1",
      page: 3,
    });
  });

  it("falls back to all research classifications and page one for invalid values", () => {
    for (const page of [undefined, "", "0", "-1", "1.5", "9007199254740992"]) {
      expect(normalizeUniversityDirectoryFilters({
        research: "teaching",
        page,
      })).toEqual({
        q: "",
        research: null,
        page: 1,
      });
    }
  });

  it("caps otherwise valid page numbers to a bounded offset", () => {
    expect(normalizeUniversityDirectoryFilters({ page: "999999" }).page).toBe(10_000);
  });

  it("bounds public directory search text", () => {
    const q = "x".repeat(maximumUniversitySearchLength + 50);
    expect(normalizeUniversityDirectoryFilters({ q }).q).toHaveLength(
      maximumUniversitySearchLength,
    );
  });

  it("keeps both public university collections on 50-row pages", () => {
    expect(publicUniversitiesPageSize).toBe(50);
    expect(publicUniversityJobsPageSize).toBe(50);
  });

  it("keeps research filter values distinct from stored Carnegie codes and labels", () => {
    expect(universityResearchFilterCode("r1")).toBe("R1");
    expect(universityResearchFilterCode("r2")).toBe("R2");
    expect(universityResearchFilterCode("rcu")).toBe("RCU");
    expect(universityResearchFilterCode("none")).toBe("-2");
    expect(universityResearchFilterLabel("none")).toBe("No research designation");
    expect(universityResearchFilterLabel("unavailable")).toBe(
      "Classification unavailable",
    );
  });

  it("exposes only trimmed HTTP and HTTPS external URLs", () => {
    expect(safeExternalHttpUrl("  https://example.edu/about  ")).toBe(
      "https://example.edu/about",
    );
    expect(safeExternalHttpUrl("http://example.edu")).toBe("http://example.edu");
    for (const value of [
      "javascript:alert(1)",
      "data:text/html,unsafe",
      "ftp://example.edu",
      "/relative-path",
      "not a url",
      "",
    ]) {
      expect(safeExternalHttpUrl(value)).toBe("");
    }
  });
});
