import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/universities/route";
import { listUniversityOptions } from "@/lib/db/queries";

vi.mock("@/lib/db/queries", () => ({ listUniversityOptions: vi.fn() }));

describe("GET /api/universities", () => {
  beforeEach(() => {
    vi.mocked(listUniversityOptions).mockReset();
  });

  it("forwards the search query and returns university options", async () => {
    vi.mocked(listUniversityOptions).mockResolvedValue([{
      id: "university_1",
      name: "University of Minnesota",
      city: "Minneapolis",
      stateProvince: "Minnesota",
      country: "United States",
      region: "North America",
      matchedAlias: "UMN",
    }]);

    const response = await GET(new Request("https://isjobs.test/api/universities?q=UMN"));

    expect(response.headers.get("cache-control")).toBe(
      "public, s-maxage=300, stale-while-revalidate=3600",
    );
    expect(response.headers.get("vercel-cache-tag")).toBe("public-universities");

    expect(listUniversityOptions).toHaveBeenCalledWith("UMN");
    await expect(response.json()).resolves.toEqual({
      universities: [expect.objectContaining({
        name: "University of Minnesota",
        matchedAlias: "UMN",
      })],
    });
  });
});
