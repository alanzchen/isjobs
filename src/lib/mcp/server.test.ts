import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { assertApiScope } from "@/lib/api-auth";
import { createMcpServer } from "@/lib/mcp/server";
import {
  getApiJobBySlug,
  listApiJobs,
  submitJobForActor,
  unpublishJobForActor,
  updateJobForActor,
} from "@/lib/services/jobs";
import { submitJobEditSuggestion } from "@/lib/services/job-suggestions";
import {
  createTrackerApplication,
  createTrackerEvent,
  deleteTrackerApplication,
  getTrackerApplication,
  listTrackerApplications,
  listTrackerEvents,
  updateTrackerApplication,
} from "@/lib/services/tracker";

vi.mock("@/lib/api-auth", () => ({ assertApiScope: vi.fn() }));
vi.mock("@/lib/app-url", () => ({ getAppUrl: () => "https://isjobs.test" }));
vi.mock("@/lib/services/jobs", () => ({
  getApiJobBySlug: vi.fn(),
  listApiJobs: vi.fn(),
  submitJobForActor: vi.fn(),
  unpublishJobForActor: vi.fn(),
  updateJobForActor: vi.fn(),
}));
vi.mock("@/lib/services/job-suggestions", () => ({
  submitJobEditSuggestion: vi.fn(),
}));
vi.mock("@/lib/services/tracker", () => ({
  createTrackerApplication: vi.fn(),
  createTrackerEvent: vi.fn(),
  deleteTrackerApplication: vi.fn(),
  getTrackerApplication: vi.fn(),
  listTrackerApplications: vi.fn(),
  listTrackerEvents: vi.fn(),
  updateTrackerApplication: vi.fn(),
}));

const user = {
  id: "550e8400-e29b-41d4-a716-446655440010",
  name: "MCP User",
  role: "member",
  createdAt: "2026-07-01T00:00:00.000Z",
  updatedAt: "2026-07-01T00:00:00.000Z",
};
const principal = {
  user,
  scopes: [
    "jobs:read",
    "jobs:write",
    "jobs:suggest",
    "jobs:edit",
    "tracker:read",
    "tracker:write",
  ],
  tokenId: "550e8400-e29b-41d4-a716-446655440020",
  tokenKind: "personal",
  oauthClientId: null,
};
const applicationId = "550e8400-e29b-41d4-a716-446655440030";
const expectedToolScopes = {
  search_jobs: "jobs:read",
  get_job: "jobs:read",
  suggest_job_edits: "jobs:suggest",
  submit_job: "jobs:write",
  update_job: "jobs:edit",
  unpublish_job: "jobs:edit",
  list_tracker: "tracker:read",
  get_tracker_application: "tracker:read",
  create_tracker_application: "tracker:write",
  update_tracker_application: "tracker:write",
  delete_tracker_application: "tracker:write",
  list_tracker_events: "tracker:read",
  add_tracker_event: "tracker:write",
} as const;

const connections: Array<{
  client: Client;
  server: ReturnType<typeof createMcpServer>;
}> = [];

describe("IS Jobs MCP server", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getApiJobBySlug).mockResolvedValue({
      id: "job_1",
      applicationUrl: "https://apply.example.edu/jobs/1",
      editHistory: [{ kind: "published", editedAt: "2026-07-01T00:00:00.000Z", changes: [] }],
    } as never);
    vi.mocked(listApiJobs).mockResolvedValue([] as never);
    vi.mocked(submitJobForActor).mockResolvedValue({
      id: "job_1",
      slug: "assistant-professor-example-university-job-1",
      applicationUrl: "https://apply.example.edu/jobs/1",
    } as never);
    vi.mocked(submitJobEditSuggestion).mockResolvedValue({
      id: "663978ce-8267-4f05-a4ab-2b8fd1836956",
      jobSlug: "assistant-professor-example-university-job-1",
      status: "pending",
      submittedAt: "2026-07-28T07:00:00.000Z",
      permalink:
        "https://isjobs.test/jobs/assistant-professor-example-university-job-1",
    });
    vi.mocked(updateJobForActor).mockResolvedValue({
      id: "job_1",
      slug: "assistant-professor-example-university-job-1",
      applicationUrl: "",
      editHistory: [{ kind: "updated", editedAt: "2026-07-02T00:00:00.000Z", changes: [] }],
    } as never);
    vi.mocked(unpublishJobForActor).mockResolvedValue({
      slug: "assistant-professor-example-university-job-1",
      status: "archived",
      permalink: null,
      seasonPermalink: "https://isjobs.test/seasons/2026",
    });
    vi.mocked(listTrackerApplications).mockResolvedValue([] as never);
    vi.mocked(getTrackerApplication).mockResolvedValue({ id: applicationId } as never);
    vi.mocked(createTrackerApplication).mockResolvedValue({ id: applicationId } as never);
    vi.mocked(updateTrackerApplication).mockResolvedValue({ id: applicationId } as never);
    vi.mocked(deleteTrackerApplication).mockResolvedValue(undefined as never);
    vi.mocked(listTrackerEvents).mockResolvedValue([] as never);
    vi.mocked(createTrackerEvent).mockResolvedValue({ id: "event_1" } as never);
  });

  afterEach(async () => {
    await Promise.allSettled(
      connections.splice(0).flatMap(({ client, server }) => [client.close(), server.close()]),
    );
  });

  it("advertises the complete tool set and overview resource", async () => {
    const { client } = await connectClient();

    expect(client.getServerVersion()).toMatchObject({ name: "isjobs", version: "1.10.0" });
    const tools = await client.listTools();
    expect(tools.tools.map((tool) => tool.name)).toEqual([
      "search_jobs",
      "get_job",
      "suggest_job_edits",
      "submit_job",
      "update_job",
      "unpublish_job",
      "list_tracker",
      "get_tracker_application",
      "create_tracker_application",
      "update_tracker_application",
      "delete_tracker_application",
      "list_tracker_events",
      "add_tracker_event",
    ]);
    expect(
      Object.fromEntries(
        tools.tools.map((tool) => [tool.name, tool._meta?.securitySchemes]),
      ),
    ).toEqual(
      Object.fromEntries(
        Object.entries(expectedToolScopes).map(([name, scope]) => [
          name,
          [{ type: "oauth2", scopes: [scope] }],
        ]),
      ),
    );
    expect(tools.tools.find((tool) => tool.name === "search_jobs")?.inputSchema).toMatchObject({
      properties: {
        limit: expect.objectContaining({ default: 500, maximum: 1000 }),
        offset: expect.objectContaining({ default: 0, maximum: 10000 }),
        researchClassifications: expect.objectContaining({
          type: "array",
          description: expect.stringContaining("matched U.S. institutions"),
          items: expect.objectContaining({
            enum: ["r1", "r2", "rcu", "none", "unavailable"],
          }),
        }),
      },
    });
    const trackerListSchema = tools.tools.find(
      (tool) => tool.name === "list_tracker",
    )?.inputSchema;
    expect(trackerListSchema).toMatchObject({
      properties: {
        limit: expect.objectContaining({ maximum: 200 }),
        offset: expect.objectContaining({ maximum: 10000 }),
        seasonSlug: expect.objectContaining({
          pattern: "^\\d{4}$",
          description: expect.stringContaining("four-digit season"),
        }),
      },
    });
    expect(trackerListSchema?.properties?.limit).not.toHaveProperty("default");
    expect(trackerListSchema?.properties?.offset).not.toHaveProperty("default");
    const getJobTool = tools.tools.find((tool) => tool.name === "get_job");
    const suggestJobEditsTool = tools.tools.find(
      (tool) => tool.name === "suggest_job_edits",
    );
    const submitJobTool = tools.tools.find((tool) => tool.name === "submit_job");
    const updateJobTool = tools.tools.find((tool) => tool.name === "update_job");
    const unpublishJobTool = tools.tools.find((tool) => tool.name === "unpublish_job");
    const createTrackerTool = tools.tools.find(
      (tool) => tool.name === "create_tracker_application",
    );
    expect(getJobTool?.description).toContain("best-known original posting date");
    expect(suggestJobEditsTool?.description).toContain("human moderator review");
    expect(suggestJobEditsTool?.description).toContain("does not change the job");
    expect(suggestJobEditsTool?.description).toContain("jobs:suggest");
    expect(suggestJobEditsTool?.inputSchema).toMatchObject({
      additionalProperties: false,
      properties: {
        slug: expect.any(Object),
        changes: expect.objectContaining({
          additionalProperties: false,
          minProperties: 1,
        }),
        rationale: expect.objectContaining({ minLength: 1, maxLength: 2000 }),
        evidence: expect.objectContaining({ minItems: 1, maxItems: 5 }),
        confidence: expect.objectContaining({ minimum: 0, maximum: 1 }),
        externalId: expect.objectContaining({ minLength: 1, maxLength: 200 }),
      },
      required: expect.arrayContaining(["slug", "changes", "rationale", "evidence"]),
    });
    const suggestionChangeProperties = (
      suggestJobEditsTool?.inputSchema.properties?.changes as {
        properties?: Record<string, unknown>;
      }
    )?.properties;
    expect(suggestionChangeProperties).not.toHaveProperty("seasonId");
    expect(suggestionChangeProperties).not.toHaveProperty("universityId");
    expect(suggestJobEditsTool?.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    });
    expect(submitJobTool?.description).toContain("best-known original posting date");
    expect(submitJobTool?.description).toContain(
      "published immediately",
    );
    expect(submitJobTool?.inputSchema).toMatchObject({
      properties: {
        applicationUrl: expect.objectContaining({
          default: "",
          description: expect.stringContaining("Direct application URL"),
        }),
        deadlineIsPriority: expect.objectContaining({
          default: false,
          description: expect.stringContaining("priority review date"),
        }),
        postedOn: expect.any(Object),
      },
    });
    expect(submitJobTool?.inputSchema.required).not.toContain("postedOn");
    expect(submitJobTool?.inputSchema.required).not.toContain("applicationUrl");
    expect(getJobTool?.description).toContain("edit history");
    expect(updateJobTool?.description).toContain("jobs:edit");
    expect(updateJobTool?.description).toContain("moderator authority");
    expect(updateJobTool?.description).toContain("canonical university determines");
    expect(updateJobTool?.inputSchema).toMatchObject({
      additionalProperties: false,
      minProperties: 2,
      properties: {
        slug: expect.any(Object),
        applicationUrl: expect.objectContaining({
          description: expect.stringContaining("clear"),
        }),
        deadline: expect.any(Object),
        deadlineIsPriority: expect.objectContaining({
          description: expect.stringContaining("priority review date"),
        }),
        postedOn: expect.any(Object),
        seasonId: expect.objectContaining({ format: "uuid" }),
        seasonSlug: expect.objectContaining({
          description: expect.stringContaining("four-digit season"),
        }),
        universityId: expect.objectContaining({ format: "uuid" }),
        region: expect.objectContaining({ description: expect.stringContaining("canonical region") }),
      },
      required: expect.arrayContaining(["slug"]),
    });
    expect(updateJobTool?.inputSchema.required).not.toContain("deadline");
    expect(updateJobTool?.inputSchema.required).not.toContain("deadlineIsPriority");
    expect(updateJobTool?.inputSchema.allOf).toEqual([
      { not: { required: ["seasonId", "seasonSlug"] } },
    ]);
    expect(updateJobTool?.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
    });
    expect(unpublishJobTool?.description).toContain("jobs:edit");
    expect(unpublishJobTool?.description).toContain("ownership");
    expect(unpublishJobTool?.description).toContain("archiving");
    expect(unpublishJobTool?.inputSchema).toMatchObject({
      additionalProperties: false,
      properties: { slug: expect.any(Object) },
      required: ["slug"],
    });
    expect(unpublishJobTool?.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
    });
    expect(createTrackerTool?.description).toContain("season");
    expect(createTrackerTool?.inputSchema).toMatchObject({
      properties: {
        seasonSlug: expect.objectContaining({ pattern: "^\\d{4}$" }),
      },
    });

    const resources = await client.listResources();
    expect(resources.resources).toEqual([
      expect.objectContaining({ name: "api-overview", uri: "isjobs://api/overview" }),
    ]);
    const overview = await client.readResource({ uri: "isjobs://api/overview" });
    expect(overview.contents[0]).toMatchObject({
      uri: "isjobs://api/overview",
      mimeType: "text/markdown",
      text: expect.stringContaining("https://isjobs.test/mcp"),
    });
    expect(overview.contents[0]).toMatchObject({
      text: expect.stringContaining("Job submissions are published immediately"),
    });
    expect(overview.contents[0]).toMatchObject({
      text: expect.stringContaining("update_job"),
    });
    expect(overview.contents[0]).toMatchObject({
      text: expect.stringContaining("unpublish_job"),
    });
    expect(overview.contents[0]).toMatchObject({
      text: expect.stringContaining("suggest_job_edits"),
    });
    expect(overview.contents[0]).toMatchObject({
      text: expect.stringContaining("do not change public jobs"),
    });
  });

  it("routes tools through the authenticated user and enforces operation scopes", async () => {
    const onPublicJobsChanged = vi.fn();
    const { client } = await connectClient({ onPublicJobsChanged });
    const searchInput = {
      q: "information systems",
      researchClassifications: ["r1", "r2"],
      limit: 25,
    };
    await client.callTool({ name: "search_jobs", arguments: searchInput });
    const getJobResult = await client.callTool({
      name: "get_job",
      arguments: { slug: "assistant-professor-example-university-job-1" },
    });
    const suggestionInput = {
      slug: "assistant-professor-example-university-job-1",
      changes: { postedOn: "2026-07-15" },
      rationale: "The employer posting supplies the original posting date.",
      evidence: [
        {
          url: "https://example.edu/jobs/1",
          title: "Official employer posting",
          quote: "Posted July 15, 2026.",
        },
      ],
      confidence: 0.94,
      externalId: "audit-example-1-v1",
    };
    const suggestionResult = await client.callTool({
      name: "suggest_job_edits",
      arguments: suggestionInput,
    });
    await client.callTool({
      name: "submit_job",
      arguments: {
        positionName: "Assistant Professor",
        university: "Example University",
        url: "https://example.edu/jobs/1",
        applicationUrl: "https://apply.example.edu/jobs/1",
        type: ["Assistant Professor"],
        tenureTrack: "tenure_track",
        deadline: "2026-10-01",
        deadlineIsPriority: true,
        postedOn: "2026-04-15",
        region: "North America",
      },
    });
    const updateJobResult = await client.callTool({
      name: "update_job",
      arguments: {
        slug: "assistant-professor-example-university-job-1",
        applicationUrl: "",
        deadline: "2026-11-01",
        deadlineIsPriority: false,
        postedOn: "2026-04-20",
      },
    });
    const unpublishJobResult = await client.callTool({
      name: "unpublish_job",
      arguments: { slug: "assistant-professor-example-university-job-1" },
    });
    await client.callTool({ name: "list_tracker", arguments: {} });
    await client.callTool({
      name: "get_tracker_application",
      arguments: { applicationId },
    });
    await client.callTool({
      name: "create_tracker_application",
      arguments: {
        externalTitle: "External role",
        externalOrganization: "Example University",
        externalUrl: "https://example.edu/external",
        seasonSlug: "2026",
        status: "saved",
        priority: "medium",
        deadline: "",
        notes: "",
      },
    });
    await client.callTool({
      name: "update_tracker_application",
      arguments: { applicationId, status: "applied", notes: "Submitted" },
    });
    await client.callTool({
      name: "delete_tracker_application",
      arguments: { applicationId },
    });
    await client.callTool({
      name: "list_tracker_events",
      arguments: { applicationId },
    });
    await client.callTool({
      name: "add_tracker_event",
      arguments: { applicationId, eventType: "note", body: "Follow up" },
    });

    expect(listApiJobs).toHaveBeenCalledWith({ ...searchInput, offset: 0 });
    expect(getApiJobBySlug).toHaveBeenCalledWith(
      "assistant-professor-example-university-job-1",
    );
    expect(getJobResult.structuredContent).toEqual({
      result: expect.objectContaining({
        applicationUrl: "https://apply.example.edu/jobs/1",
        editHistory: [
          expect.objectContaining({ kind: "published", changes: [] }),
        ],
      }),
    });
    expect(submitJobEditSuggestion).toHaveBeenCalledWith(
      principal,
      "assistant-professor-example-university-job-1",
      {
        changes: { postedOn: "2026-07-15" },
        rationale: "The employer posting supplies the original posting date.",
        evidence: [
          {
            url: "https://example.edu/jobs/1",
            title: "Official employer posting",
            quote: "Posted July 15, 2026.",
          },
        ],
        confidence: 0.94,
        externalId: "audit-example-1-v1",
      },
    );
    expect(suggestionResult.structuredContent).toEqual({
      result: expect.objectContaining({
        id: "663978ce-8267-4f05-a4ab-2b8fd1836956",
        status: "pending",
      }),
    });
    expect(submitJobForActor).toHaveBeenCalledWith(
      user,
      expect.objectContaining({
        positionName: "Assistant Professor",
        applicationUrl: "https://apply.example.edu/jobs/1",
        deadline: "2026-10-01",
        deadlineIsPriority: true,
        postedOn: "2026-04-15",
      }),
    );
    expect(updateJobForActor).toHaveBeenCalledWith(
      user,
      "assistant-professor-example-university-job-1",
      {
        applicationUrl: "",
        deadline: "2026-11-01",
        deadlineIsPriority: false,
        postedOn: "2026-04-20",
      },
    );
    expect(updateJobResult.structuredContent).toEqual({
      result: expect.objectContaining({
        applicationUrl: "",
        editHistory: [expect.objectContaining({ kind: "updated" })],
      }),
    });
    expect(unpublishJobForActor).toHaveBeenCalledWith(
      user,
      "assistant-professor-example-university-job-1",
    );
    expect(unpublishJobResult.structuredContent).toEqual({
      result: expect.objectContaining({
        slug: "assistant-professor-example-university-job-1",
        status: "archived",
        permalink: null,
      }),
    });
    expect(onPublicJobsChanged).toHaveBeenCalledTimes(3);
    expect(onPublicJobsChanged).toHaveBeenNthCalledWith(1, [
      "assistant-professor-example-university-job-1",
    ]);
    expect(onPublicJobsChanged).toHaveBeenNthCalledWith(2, [
      "assistant-professor-example-university-job-1",
      "assistant-professor-example-university-job-1",
    ]);
    expect(onPublicJobsChanged).toHaveBeenNthCalledWith(3, [
      "assistant-professor-example-university-job-1",
    ]);
    expect(listTrackerApplications).toHaveBeenCalledWith(user.id);
    expect(getTrackerApplication).toHaveBeenCalledWith(user.id, applicationId);
    expect(createTrackerApplication).toHaveBeenCalledWith(
      user,
      expect.objectContaining({ externalTitle: "External role", seasonSlug: "2026" }),
    );
    expect(updateTrackerApplication).toHaveBeenCalledWith(user, applicationId, {
      status: "applied",
      notes: "Submitted",
    });
    expect(deleteTrackerApplication).toHaveBeenCalledWith(user, applicationId);
    expect(listTrackerEvents).toHaveBeenCalledWith(user.id, applicationId);
    expect(createTrackerEvent).toHaveBeenCalledWith(user, applicationId, {
      eventType: "note",
      body: "Follow up",
    });
    expect(vi.mocked(assertApiScope).mock.calls.map(([, scope]) => scope)).toEqual([
      "jobs:read",
      "jobs:read",
      "jobs:suggest",
      "jobs:write",
      "jobs:edit",
      "jobs:edit",
      "tracker:read",
      "tracker:read",
      "tracker:write",
      "tracker:write",
      "tracker:write",
      "tracker:read",
      "tracker:write",
    ]);
  });

  it.each([
    [
      "a slug without editable fields",
      { slug: "assistant-professor-example-university-job-1" },
    ],
    [
      "an empty season identifier",
      { slug: "assistant-professor-example-university-job-1", seasonId: "" },
    ],
    [
      "conflicting season selectors",
      {
        slug: "assistant-professor-example-university-job-1",
        seasonId: "550e8400-e29b-41d4-a716-446655440100",
        seasonSlug: "2027",
      },
    ],
    [
      "an empty university identifier",
      { slug: "assistant-professor-example-university-job-1", universityId: "" },
    ],
    [
      "an unknown field",
      { slug: "assistant-professor-example-university-job-1", status: "archived" },
    ],
  ])("rejects update_job input with %s", async (_case, args) => {
    const { client } = await connectClient();

    const result = await client.callTool({ name: "update_job", arguments: args });

    expect(result.isError).toBe(true);
    expect(result.content).toContainEqual(
      expect.objectContaining({
        type: "text",
        text: expect.stringContaining("Input validation error"),
      }),
    );
    expect(updateJobForActor).not.toHaveBeenCalled();
  });

  it("returns refreshed job details and navigation resources after an update", async () => {
    const job = {
      id: "job_1",
      slug: "assistant-professor-example-university-job-1",
      positionName: "Updated Assistant Professor",
      university: "Example University",
      deadline: "2026-11-01",
      permalink: "https://isjobs.test/jobs/assistant-professor-example-university-job-1",
      seasonName: "2026-27",
      seasonPermalink: "https://isjobs.test/seasons/2026",
      status: "published",
      editHistory: [
        {
          kind: "updated",
          editedAt: "2026-07-02T00:00:00.000Z",
          changes: [
            { field: "deadline", previousValue: null, newValue: "2026-11-01" },
          ],
        },
      ],
    };
    vi.mocked(updateJobForActor).mockResolvedValue(job as never);
    const onPublicJobsChanged = vi.fn();
    const { client } = await connectClient({ onPublicJobsChanged });

    const result = await client.callTool({
      name: "update_job",
      arguments: {
        slug: job.slug,
        deadline: job.deadline,
      },
    });

    expect(result.structuredContent).toEqual({ result: job });
    expect(result.content).toContainEqual(
      expect.objectContaining({
        type: "resource_link",
        uri: job.permalink,
        name: "Updated Assistant Professor at Example University",
      }),
    );
    expect(result.content).toContainEqual(
      expect.objectContaining({
        type: "resource_link",
        uri: job.seasonPermalink,
        name: "Season: 2026-27",
      }),
    );
    expect(onPublicJobsChanged).toHaveBeenCalledOnce();
    expect(onPublicJobsChanged).toHaveBeenCalledWith([job.slug, job.slug]);
  });

  it("does not invalidate public jobs when an update fails", async () => {
    vi.mocked(updateJobForActor).mockRejectedValueOnce(
      Object.assign(new Error("Unable to edit this job"), { status: 403 }),
    );
    const onPublicJobsChanged = vi.fn();
    const { client } = await connectClient({ onPublicJobsChanged });

    const result = await client.callTool({
      name: "update_job",
      arguments: {
        slug: "assistant-professor-example-university-job-1",
        deadline: "2026-11-01",
      },
    });

    expect(result.isError).toBe(true);
    expect(result.content).toContainEqual({ type: "text", text: "Unable to edit this job" });
    expect(result._meta).toBeUndefined();
    expect(onPublicJobsChanged).not.toHaveBeenCalled();
  });

  it("does not invalidate public jobs when unpublishing fails", async () => {
    vi.mocked(unpublishJobForActor).mockRejectedValueOnce(
      Object.assign(new Error("You do not have permission to unpublish this job."), { status: 403 }),
    );
    const onPublicJobsChanged = vi.fn();
    const { client } = await connectClient({ onPublicJobsChanged });

    const result = await client.callTool({
      name: "unpublish_job",
      arguments: { slug: "assistant-professor-example-university-job-1" },
    });

    expect(result.isError).toBe(true);
    expect(result.content).toContainEqual({
      type: "text",
      text: "You do not have permission to unpublish this job.",
    });
    expect(onPublicJobsChanged).not.toHaveBeenCalled();
  });

  it("skips suggestion persistence when jobs:suggest is missing", async () => {
    const scopeError = Object.assign(
      new Error("The jobs:suggest scope is required."),
      {
        status: 403,
        code: "insufficient_scope",
        requiredScope: "jobs:suggest",
      },
    );
    vi.mocked(assertApiScope).mockImplementationOnce(() => {
      throw scopeError;
    });
    const onPublicJobsChanged = vi.fn();
    const { client } = await connectClient({ onPublicJobsChanged });

    const result = await client.callTool({
      name: "suggest_job_edits",
      arguments: {
        slug: "assistant-professor-example-university-job-1",
        changes: { postedOn: "2026-07-15" },
        rationale: "The employer posting supplies the original posting date.",
        evidence: [
          {
            url: "https://example.edu/jobs/1",
            title: "Official employer posting",
          },
        ],
      },
    });

    expect(result.isError).toBe(true);
    expect(result.content).toContainEqual({
      type: "text",
      text: "The jobs:suggest scope is required.",
    });
    expect(result._meta).toEqual({
      "mcp/www_authenticate": [
        'Bearer resource_metadata="https://isjobs.test/.well-known/oauth-protected-resource/mcp", scope="jobs:suggest", error="insufficient_scope", error_description="The jobs:suggest scope is required."',
      ],
    });
    expect(submitJobEditSuggestion).not.toHaveBeenCalled();
    expect(onPublicJobsChanged).not.toHaveBeenCalled();
  });

  it("skips job updates when jobs:edit is missing", async () => {
    const scopeError = Object.assign(new Error("The jobs:edit scope is required."), {
      status: 403,
    });
    vi.mocked(assertApiScope).mockImplementationOnce(() => {
      throw scopeError;
    });
    const { client } = await connectClient();

    const result = await client.callTool({
      name: "update_job",
      arguments: {
        slug: "assistant-professor-example-university-job-1",
        deadline: "2026-11-01",
      },
    });

    expect(result.isError).toBe(true);
    expect(result.content).toContainEqual({
      type: "text",
      text: "The jobs:edit scope is required.",
    });
    expect(updateJobForActor).not.toHaveBeenCalled();
  });

  it("skips job unpublishing when jobs:edit is missing", async () => {
    const scopeError = Object.assign(new Error("The jobs:edit scope is required."), {
      status: 403,
    });
    vi.mocked(assertApiScope).mockImplementationOnce(() => {
      throw scopeError;
    });
    const { client } = await connectClient();

    const result = await client.callTool({
      name: "unpublish_job",
      arguments: { slug: "assistant-professor-example-university-job-1" },
    });

    expect(result.isError).toBe(true);
    expect(result.content).toContainEqual({
      type: "text",
      text: "The jobs:edit scope is required.",
    });
    expect(unpublishJobForActor).not.toHaveBeenCalled();
  });

  it("returns canonical permalinks as structured data and clickable resource links", async () => {
    const job = {
      id: "job_1",
      slug: "assistant-professor-example-university-job-1",
      positionName: "Assistant Professor",
      university: "Example University",
      url: "https://example.edu/jobs/1",
      applicationUrl: "https://apply.example.edu/jobs/1",
      postedOn: "2026-04-15",
      permalink: "https://isjobs.test/jobs/assistant-professor-example-university-job-1",
      seasonName: "2026-27",
      seasonPermalink: "https://isjobs.test/seasons/2026",
      status: "published",
    };
    vi.mocked(listApiJobs).mockResolvedValue([job] as never);
    const { client } = await connectClient();

    const result = await client.callTool({ name: "search_jobs", arguments: {} });

    expect(listApiJobs).toHaveBeenCalledWith({ limit: 500, offset: 0 });
    expect(result.structuredContent).toEqual({ result: [job] });
    expect(result.content).toContainEqual(
      expect.objectContaining({
        type: "resource_link",
        uri: job.permalink,
        name: "Assistant Professor at Example University",
      }),
    );
    expect(result.content).toContainEqual(
      expect.objectContaining({
        type: "resource_link",
        uri: job.seasonPermalink,
        name: "Season: 2026-27",
      }),
    );
    expect(result.content).toContainEqual({
      type: "text",
      text: "The complete result is available in structuredContent.",
    });
    expect(JSON.stringify(result)).toContain("https://example.edu/jobs/1");
    expect(JSON.stringify(result)).toContain("https://apply.example.edu/jobs/1");
    expect(JSON.stringify(result)).toContain('"postedOn":"2026-04-15"');
  });

  it("keeps permalinks in structured data without emitting unsupported resource links", async () => {
    const job = {
      id: "job_1",
      permalink: "https://isjobs.test/jobs/assistant-professor-example-university-job_1",
    };
    vi.mocked(listApiJobs).mockResolvedValue([job] as never);
    const { client } = await connectClient({ includeResourceLinks: false });

    const result = await client.callTool({ name: "search_jobs", arguments: {} });

    expect(result.structuredContent).toEqual({ result: [job] });
    expect(result.content).toEqual([expect.objectContaining({ type: "text" })]);
    expect(result.content).toContainEqual({ type: "text", text: JSON.stringify([job]) });
    expect(JSON.stringify(result)).toContain(job.permalink);
  });

  it("returns private tracker and linked public job navigation resources", async () => {
    const application = {
      id: applicationId,
      externalTitle: "",
      job: {
        slug: "assistant-professor-example-university-job-1",
        positionName: "Assistant Professor",
        university: "Example University",
        region: "North America",
      },
      permalink: `https://isjobs.test/dashboard/tracker/${applicationId}`,
      jobPermalink:
        "https://isjobs.test/jobs/assistant-professor-example-university-job-1",
    };
    vi.mocked(listTrackerApplications).mockResolvedValue([application] as never);
    const { client } = await connectClient();

    const result = await client.callTool({ name: "list_tracker", arguments: {} });

    expect(result.content).toContainEqual(
      expect.objectContaining({
        type: "resource_link",
        uri: application.permalink,
        name: "Tracker: Assistant Professor at Example University",
      }),
    );
    expect(result.content).toContainEqual(
      expect.objectContaining({
        type: "resource_link",
        uri: application.jobPermalink,
        name: "Assistant Professor at Example University",
      }),
    );
    expect(result.structuredContent).toEqual({ result: [application] });
  });

  it("adds pagination metadata only when a private collection page is requested", async () => {
    const applications = [{ id: applicationId }];
    const events = [{ id: "event_1", applicationId }];
    vi.mocked(listTrackerApplications).mockResolvedValue(applications as never);
    vi.mocked(listTrackerEvents).mockResolvedValue(events as never);
    const { client } = await connectClient();

    const trackerResult = await client.callTool({
      name: "list_tracker",
      arguments: { seasonSlug: "2026", offset: 25 },
    });
    const eventResult = await client.callTool({
      name: "list_tracker_events",
      arguments: { applicationId, limit: 10 },
    });

    expect(listTrackerApplications).toHaveBeenCalledWith(user.id, {
      seasonSlug: "2026",
      limit: 50,
      offset: 25,
    });
    expect(trackerResult.structuredContent).toEqual({
      result: { applications, count: 1, limit: 50, offset: 25 },
    });
    expect(listTrackerEvents).toHaveBeenCalledWith(user.id, applicationId, {
      limit: 10,
      offset: 0,
    });
    expect(eventResult.structuredContent).toEqual({
      result: { events, count: 1, limit: 10, offset: 0 },
    });
  });

  it("rejects a noncanonical tracker season before service work", async () => {
    const { client } = await connectClient();

    const result = await client.callTool({
      name: "list_tracker",
      arguments: { seasonSlug: "2026-27" },
    });

    expect(result.isError).toBe(true);
    expect(result.content).toContainEqual(
      expect.objectContaining({
        type: "text",
        text: expect.stringContaining("Input validation error"),
      }),
    );
    expect(listTrackerApplications).not.toHaveBeenCalled();
  });

  it("returns safe tool errors without leaking unexpected service details", async () => {
    vi.mocked(listApiJobs).mockRejectedValue(
      new Error("postgres://secret@internal.example/isjobs"),
    );
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { client } = await connectClient();

    const result = await client.callTool({ name: "search_jobs", arguments: {} });

    expect(result.isError).toBe(true);
    expect(result.content).toEqual([
      expect.objectContaining({
        type: "text",
        text: expect.stringMatching(
          /^Unable to complete the tool request\. Reference: [0-9a-f-]+$/,
        ),
      }),
    ]);
    expect(JSON.stringify(result)).not.toContain("internal.example");
    expect(consoleError).toHaveBeenCalledOnce();
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain("internal.example");
    expect(consoleError).toHaveBeenCalledWith(
      "Unexpected MCP tool failure",
      expect.objectContaining({ errorName: "Error" }),
    );
    consoleError.mockRestore();
  });

  it("returns a tool error and skips persistence when a scope is missing", async () => {
    const scopeError = Object.assign(new Error("The token does not have tracker:read access."), {
      status: 403,
    });
    vi.mocked(assertApiScope).mockImplementationOnce(() => {
      throw scopeError;
    });
    const { client } = await connectClient();

    const result = await client.callTool({ name: "list_tracker", arguments: {} });

    expect(result.isError).toBe(true);
    expect(result.content).toEqual([
      expect.objectContaining({ text: "The token does not have tracker:read access." }),
    ]);
    expect(result._meta).toBeUndefined();
    expect(listTrackerApplications).not.toHaveBeenCalled();
  });
});

async function connectClient(
  {
    includeResourceLinks = true,
    onPublicJobsChanged,
  }: {
    includeResourceLinks?: boolean;
    onPublicJobsChanged?: (slugs: readonly string[]) => void | Promise<void>;
  } = {},
): Promise<{ client: Client }> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = createMcpServer(principal as never, {
    includeResourceLinks,
    onPublicJobsChanged,
  });
  const client = new Client({ name: "isjobs-mcp-test", version: "1.0.0" });
  connections.push({ client, server });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  return { client };
}
