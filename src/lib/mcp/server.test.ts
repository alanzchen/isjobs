import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { assertApiScope } from "@/lib/api-auth";
import { createMcpServer } from "@/lib/mcp/server";
import { listApiJobs, submitJobForActor } from "@/lib/services/jobs";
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
  listApiJobs: vi.fn(),
  submitJobForActor: vi.fn(),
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
  scopes: ["jobs:write", "tracker:read", "tracker:write"],
  tokenId: "550e8400-e29b-41d4-a716-446655440020",
};
const applicationId = "550e8400-e29b-41d4-a716-446655440030";

const connections: Array<{
  client: Client;
  server: ReturnType<typeof createMcpServer>;
}> = [];

describe("IS Jobs MCP server", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listApiJobs).mockResolvedValue([] as never);
    vi.mocked(submitJobForActor).mockResolvedValue({ id: "job_1" } as never);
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

    const tools = await client.listTools();
    expect(tools.tools.map((tool) => tool.name)).toEqual([
      "search_jobs",
      "submit_job",
      "list_tracker",
      "get_tracker_application",
      "create_tracker_application",
      "update_tracker_application",
      "delete_tracker_application",
      "list_tracker_events",
      "add_tracker_event",
    ]);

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
  });

  it("routes tools through the authenticated user and enforces operation scopes", async () => {
    const { client } = await connectClient();
    const searchInput = { q: "information systems", limit: 25 };
    await client.callTool({ name: "search_jobs", arguments: searchInput });
    await client.callTool({
      name: "submit_job",
      arguments: {
        positionName: "Assistant Professor",
        university: "Example University",
        url: "https://example.edu/jobs/1",
        type: ["Assistant Professor"],
        tenureTrack: "tenure_track",
        region: "North America",
      },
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

    expect(listApiJobs).toHaveBeenCalledWith(searchInput);
    expect(submitJobForActor).toHaveBeenCalledWith(
      user,
      expect.objectContaining({ positionName: "Assistant Professor" }),
    );
    expect(listTrackerApplications).toHaveBeenCalledWith(user.id);
    expect(getTrackerApplication).toHaveBeenCalledWith(user.id, applicationId);
    expect(createTrackerApplication).toHaveBeenCalledWith(
      user,
      expect.objectContaining({ externalTitle: "External role" }),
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
      "jobs:write",
      "tracker:read",
      "tracker:read",
      "tracker:write",
      "tracker:write",
      "tracker:write",
      "tracker:read",
      "tracker:write",
    ]);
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
    expect(listTrackerApplications).not.toHaveBeenCalled();
  });
});

async function connectClient(): Promise<{ client: Client }> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = createMcpServer(principal as never);
  const client = new Client({ name: "isjobs-mcp-test", version: "1.0.0" });
  connections.push({ client, server });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  return { client };
}
