import { describe, expect, it } from "vitest";

import { buildModerationHref, normalizeModerationFilters } from "@/lib/moderation-filters";

describe("moderation filters", () => {
  it("keeps the pending and published workspace as the default", () => {
    expect(normalizeModerationFilters({})).toEqual({
      q: "",
      seasonSlug: "",
      status: "active",
      suggestions: "any",
    });
    expect(
      buildModerationHref({
        q: "",
        seasonSlug: "",
        status: "active",
        suggestions: "any",
      }),
    ).toBe("/moderation/jobs");
  });

  it("preserves valid recovery filters through pagination", () => {
    const filters = normalizeModerationFilters({
      q: "  information systems ",
      season: "2026",
      status: "archived",
      suggestions: "pending",
    });

    expect(buildModerationHref(filters, 2)).toBe(
      "/moderation/jobs?q=information+systems&season=2026&status=archived&suggestions=pending&page=2",
    );
  });

  it("drops noncanonical seasons and unknown statuses", () => {
    expect(normalizeModerationFilters({
      season: "2026-27",
      status: "deleted",
      suggestions: "resolved",
    })).toEqual({
      q: "",
      seasonSlug: "",
      status: "active",
      suggestions: "any",
    });
  });
});
