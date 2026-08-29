import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  connection: vi.fn(async () => undefined),
  deferPublicData: vi.fn(async () => undefined),
  listPublicSeasons: vi.fn(async () => [{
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
  }]),
  redirect: vi.fn(() => {
    throw new Error("NEXT_REDIRECT");
  }),
}));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next/server", () => ({ connection: mocks.connection }));
vi.mock("@/lib/public-data", () => ({
  deferPublicDataToRequestWhenDatabaseUnavailable: mocks.deferPublicData,
  listPublicSeasons: mocks.listPublicSeasons,
}));

import JobsPage, { generateMetadata } from "@/app/jobs/page";

describe("Jobs redirect", () => {
  it("resolves the current-season redirect during metadata generation", async () => {
    await expect(generateMetadata({
      searchParams: Promise.resolve({ q: "security", research: ["r1", "r2"] }),
    })).rejects.toThrow("NEXT_REDIRECT");

    expect(mocks.redirect).toHaveBeenCalledWith(
      "/seasons/2026?q=security&research=r1&research=r2",
    );
  });

  it("keeps the page redirect request-scoped", async () => {
    await expect(JobsPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      "NEXT_REDIRECT",
    );

    expect(mocks.connection).toHaveBeenCalledOnce();
    expect(mocks.redirect).toHaveBeenCalledWith("/seasons/2026");
  });
});
