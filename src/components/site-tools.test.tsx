import { describe, expect, it, vi } from "vitest";

import { createSeasonSiteTools } from "@/components/season-site-tools";
import { createTrackerApplicationSiteTools } from "@/components/tracker-application-site-tools";
import type { NormalizedJobFilters } from "@/lib/job-filter-utils";
import type { PublicJobRecord } from "@/lib/public-records";

const filters: NormalizedJobFilters = {
  q: "systems",
  types: ["Assistant Professor"],
  regions: ["North America"],
  tenureTracks: [],
  researchClassifications: ["r1"],
};

const job: PublicJobRecord = {
  id: "11111111-1111-4111-8111-111111111111",
  slug: "assistant-professor-example-university",
  positionName: "Assistant Professor",
  university: "Example University",
  universityId: "22222222-2222-4222-8222-222222222222",
  schoolDepartment: "Information Systems",
  url: "https://example.edu/jobs/1",
  applicationUrl: "https://example.edu/apply/1",
  type: ["Assistant Professor"],
  tenureTrack: "tenure_track",
  deadline: "2026-12-01",
  deadlineIsPriority: true,
  postedOn: "2026-08-10",
  region: "North America",
  seasonSlug: "2026",
  seasonName: "2026-27 Job Market",
  createdAt: "2026-08-11T00:00:00.000Z",
  updatedAt: "2026-08-12T00:00:00.000Z",
};

describe("season WebMCP site tools", () => {
  it("returns deliberate structured data for exactly the visible result page", async () => {
    const tools = createTools();
    const read = tools.find((tool) => tool.name === "read_current_job_results");

    const result = await read?.execute(undefined) as {
      page: number;
      totalCount: number;
      jobs: Array<Record<string, unknown>>;
    };

    expect(read?.inputSchema).toMatchObject({
      type: "object",
      additionalProperties: false,
    });
    expect(read?.annotations.readOnlyHint).toBe(true);
    expect(result).toMatchObject({ page: 2, totalCount: 71 });
    expect(result.jobs).toEqual([
      expect.objectContaining({
        slug: job.slug,
        university: "Example University",
        deadlineIsPriority: true,
      }),
    ]);
    expect(result.jobs[0]).not.toHaveProperty("id");
    expect(result.jobs[0]).not.toHaveProperty("universityId");
    expect(result.jobs[0]).not.toHaveProperty("inTracker");
  });

  it("applies a validated patch while preserving omitted filters", async () => {
    const navigate = vi.fn();
    const tools = createTools({ navigate });
    const apply = tools.find((tool) => tool.name === "apply_current_job_filters");

    const result = await apply?.execute({
      q: "data science",
      regions: [],
      sort: { key: "posted", direction: "desc" },
    });

    expect(navigate).toHaveBeenCalledWith(
      "/seasons/2026?q=data+science&type=Assistant+Professor&research=r1&sort=posted&direction=desc",
      { replace: true, scroll: false },
    );
    expect(result).toMatchObject({
      seasonSlug: "2026",
      filters: {
        q: "data science",
        types: ["Assistant Professor"],
        regions: [],
        researchClassifications: ["r1"],
      },
      sort: { key: "posted", direction: "desc" },
    });
  });

  it("rejects invalid or extra filter input before navigation", async () => {
    const navigate = vi.fn();
    const apply = createTools({ navigate }).find(
      (tool) => tool.name === "apply_current_job_filters",
    );

    expect(() => apply?.execute({ region: "Europe" })).toThrow(
      "Unsupported input field: region",
    );
    expect(() => apply?.execute({ regions: ["Atlantis"] })).toThrow(
      "regions contains an invalid",
    );
    expect(navigate).not.toHaveBeenCalled();
  });

  it("idempotently tracks only a job on the visible page and refreshes the UI", async () => {
    const refresh = vi.fn();
    const trackPublicJob = vi.fn(async (formData: FormData) => {
      void formData;
      return {
        applicationId: "33333333-3333-4333-8333-333333333333",
        seasonSlug: "2026",
      };
    });
    const ensure = createTools({ refresh, trackPublicJob }).find(
      (tool) => tool.name === "ensure_visible_job_in_tracker",
    );

    const result = await ensure?.execute({ slug: job.slug });

    expect(ensure?.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
    });
    expect(trackPublicJob).toHaveBeenCalledOnce();
    const submitted = trackPublicJob.mock.calls[0][0];
    expect(submitted.get("jobId")).toBe(job.id);
    expect(refresh).toHaveBeenCalledOnce();
    expect(result).toMatchObject({
      inTracker: true,
      slug: job.slug,
      seasonSlug: "2026",
    });
  });

  it("accepts a visible canonical job slug that contains an underscore", async () => {
    const underscoreJob = { ...job, slug: "airtable_0123456789abcdef" };
    const trackPublicJob = vi.fn(async (formData: FormData) => {
      void formData;
      return {
        applicationId: "33333333-3333-4333-8333-333333333333",
        seasonSlug: "2026",
      };
    });
    const ensure = createTools({ jobs: [underscoreJob], trackPublicJob }).find(
      (tool) => tool.name === "ensure_visible_job_in_tracker",
    );

    await ensure?.execute({ slug: underscoreJob.slug });

    expect(ensure?.inputSchema).toMatchObject({
      properties: {
        slug: {
          pattern: "^[a-z0-9]+(?:[-_][a-z0-9]+)*$",
          maxLength: 240,
        },
      },
    });
    expect(trackPublicJob.mock.calls[0]?.[0].get("jobId")).toBe(job.id);
  });

  it("does not advertise the private tracker action to signed-out users", () => {
    const names = createTools({ trackPublicJob: undefined }).map((tool) => tool.name);
    expect(names).toEqual(["read_current_job_results", "apply_current_job_filters"]);
  });
});

describe("tracker-detail WebMCP site tool", () => {
  it("binds the open application id on the server action and refreshes after success", async () => {
    const refresh = vi.fn();
    const updateApplicationStatus = vi.fn(async (
      previousState: { status: "idle" | "error" | "success"; message: string },
      formData: FormData,
    ) => {
      void previousState;
      void formData;
      return {
        status: "success" as const,
        message: "Application updated.",
        result: {
          changed: true,
          previousStatus: "saved" as const,
          status: "applied" as const,
          noteRecorded: true,
          notesReplaced: true,
        },
      };
    });
    const [tool] = createTrackerApplicationSiteTools({
      applicationId: "33333333-3333-4333-8333-333333333333",
      seasonSlug: "2026",
      updateApplicationStatus,
      refresh,
    });

    const result = await tool.execute({ status: "applied", note: "Submitted today." });

    expect(tool.inputSchema).toMatchObject({
      required: ["status"],
      additionalProperties: false,
    });
    expect(tool.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
    });
    const submitted = updateApplicationStatus.mock.calls[0][1];
    expect(submitted.get("applicationId")).toBe("33333333-3333-4333-8333-333333333333");
    expect(submitted.get("status")).toBe("applied");
    expect(submitted.get("note")).toBe("Submitted today.");
    expect(refresh).toHaveBeenCalledOnce();
    expect(result).toMatchObject({
      updated: true,
      previousStatus: "saved",
      status: "applied",
      noteRecorded: true,
      notesReplaced: true,
    });
  });

  it("reports the database's unchanged result after reauthorizing on the server", async () => {
    const updateApplicationStatus = vi.fn(async () => ({
      status: "success" as const,
      message: "The application already has this status.",
      result: {
        changed: false,
        previousStatus: "saved" as const,
        status: "saved" as const,
        noteRecorded: false,
        notesReplaced: false,
      },
    }));
    const refresh = vi.fn();
    const [tool] = createTrackerApplicationSiteTools({
      applicationId: "33333333-3333-4333-8333-333333333333",
      seasonSlug: "2026",
      updateApplicationStatus,
      refresh,
    });

    const result = await tool.execute({ status: "saved", note: "   " });

    expect(updateApplicationStatus).toHaveBeenCalledOnce();
    expect(refresh).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      updated: false,
      status: "saved",
      noteRecorded: false,
    });
  });

  it("surfaces the action's safe error and validates input before calling it", async () => {
    const updateApplicationStatus = vi.fn(async (
      previousState: { status: "idle" | "error" | "success"; message: string },
      formData: FormData,
    ) => {
      void previousState;
      void formData;
      return {
        status: "error" as const,
        message: "Application changed before this update completed",
      };
    });
    const [tool] = createTrackerApplicationSiteTools({
      applicationId: "33333333-3333-4333-8333-333333333333",
      seasonSlug: "2026",
      updateApplicationStatus,
      refresh: vi.fn(),
    });

    await expect(tool.execute({ status: "unknown" })).rejects.toThrow(
      "Choose a valid application status",
    );
    expect(updateApplicationStatus).not.toHaveBeenCalled();

    await expect(tool.execute({ status: "applied" })).rejects.toThrow(
      "Application changed before this update completed",
    );
  });
});

function createTools(options: {
  navigate?: (href: string, options?: { replace?: boolean; scroll?: boolean }) => void;
  refresh?: () => void;
  trackPublicJob?: ((formData: FormData) => Promise<{
    applicationId: string;
    seasonSlug: string;
  }>) | undefined;
  jobs?: readonly PublicJobRecord[];
} = {}) {
  const navigate = options.navigate ?? vi.fn();
  const refresh = options.refresh ?? vi.fn();
  const trackPublicJob = Object.hasOwn(options, "trackPublicJob")
    ? options.trackPublicJob
    : vi.fn(async (formData: FormData) => {
        void formData;
        return {
          applicationId: "33333333-3333-4333-8333-333333333333",
          seasonSlug: "2026",
        };
      });
  return createSeasonSiteTools({
    season: { slug: "2026", name: "2026-27 Job Market" },
    page: 2,
    filters,
    sort: { key: "deadline", direction: "asc" },
    totalCount: 71,
    jobs: options.jobs ?? [job],
    navigate,
    refresh,
    trackPublicJob,
  });
}
