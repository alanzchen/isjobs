import { randomUUID } from "node:crypto";

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult, ResourceLink } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import { assertApiScope } from "@/lib/api-auth";
import { getAppUrl } from "@/lib/app-url";
import {
  applicationPriorities,
  applicationStatuses,
  apiJobFiltersSchema,
  apiJobSlugSchema,
  jobEditPatchSchema,
  jobEditSuggestionSchema,
  jobSubmissionSchema,
  trackerApplicationCreateSchema,
  trackerApplicationPatchSchema,
  trackerEventSchema,
  uuidSchema,
} from "@/lib/domain";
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

type McpPrincipal = Parameters<typeof assertApiScope>[0];
type ApiScope = Parameters<typeof assertApiScope>[1];

const toolScopes = {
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
} as const satisfies Readonly<Record<string, ApiScope>>;

type McpToolName = keyof typeof toolScopes;
const mcpScopes = new Set<ApiScope>(Object.values(toolScopes));

function mcpToolMetadata(toolName: McpToolName): Record<string, unknown> {
  return {
    // MCP SDK v1 exposes extension fields through _meta. The HTTP route also
    // mirrors this value to the top-level ChatGPT tool descriptor field.
    securitySchemes: [
      {
        type: "oauth2",
        scopes: [toolScopes[toolName]],
      },
    ],
  };
}

const applicationIdSchema = z.object({ applicationId: uuidSchema });
const publishedJobInputSchema = z.object({ slug: apiJobSlugSchema }).strict();
const jobEditSuggestionToolInputSchema = z
  .object({
    slug: apiJobSlugSchema,
    ...jobEditSuggestionSchema.shape,
    changes: jobEditSuggestionSchema.shape.changes.meta({
      minProperties: 1,
    }),
  })
  .strict();
const publishedJobUpdateInputSchema = z
  .object({
    slug: apiJobSlugSchema,
    ...jobEditPatchSchema.shape,
  })
  .strict()
  .refine(
    (input) => Object.keys(input).some((key) => key !== "slug"),
    "Provide at least one field to update",
  )
  .refine(
    (input) => !(input.seasonId && input.seasonSlug),
    "Provide either seasonId or seasonSlug, not both",
  )
  .meta({
    minProperties: 2,
    allOf: [{ not: { required: ["seasonId", "seasonSlug"] } }],
  });
export const mcpJobSearchDefaultLimit = 500;
export const mcpJobSearchMaximumLimit = 1000;
const mcpPrivateCollectionDefaultLimit = 50;
const mcpPrivateCollectionMaximumLimit = 200;
const mcpPrivateCollectionMaximumOffset = 10_000;
const mcpJobFiltersSchema = apiJobFiltersSchema
  .extend({
    limit: z.number().int().min(1).max(mcpJobSearchMaximumLimit).default(mcpJobSearchDefaultLimit),
    offset: z.number().int().min(0).max(10000).default(0),
  })
  .strict();
const trackerApplicationUpdateInputSchema = z
  .object({
    applicationId: uuidSchema,
    ...trackerApplicationPatchSchema.shape,
  })
  .strict()
  .refine(
    (input) => Object.keys(input).some((key) => key !== "applicationId"),
    "Provide at least one field to update",
  );
const privateCollectionPaginationSchema = {
  limit: z.number().int().min(1).max(mcpPrivateCollectionMaximumLimit).optional(),
  offset: z.number().int().min(0).max(mcpPrivateCollectionMaximumOffset).optional(),
};
const trackerListInputSchema = z
  .object({
    statuses: z.array(z.enum(applicationStatuses)).max(applicationStatuses.length).optional(),
    seasonSlug: apiJobFiltersSchema.shape.seasonSlug.describe(
      "Canonical four-digit season starting year. Omit to list applications across all seasons.",
    ),
    ...privateCollectionPaginationSchema,
  })
  .strict();
const trackerEventListInputSchema = z
  .object({ applicationId: uuidSchema, ...privateCollectionPaginationSchema })
  .strict();
const trackerEventToolInputSchema = z
  .object({
    applicationId: uuidSchema,
    ...trackerEventSchema.shape,
  })
  .strict();

/**
 * Builds one isolated MCP server for a single stateless HTTP request.
 * The authenticated principal is deliberately captured by the tool closures so
 * callers cannot choose or override the user whose private tracker is accessed.
 */
export function createMcpServer(
  principal: McpPrincipal,
  {
    includeResourceLinks = false,
    onPublicJobsChanged,
  }: {
    includeResourceLinks?: boolean;
    onPublicJobsChanged?: (slugs: readonly string[]) => void | Promise<void>;
  } = {},
): McpServer {
  const executeScoped = (scope: ApiScope, operation: () => unknown | Promise<unknown>) =>
    executeScopedTool(principal, scope, operation, includeResourceLinks);
  const server = new McpServer({
    name: "isjobs",
    version: "1.10.0",
    description:
      "Search and read the published IS Jobs database, submit jobs, propose evidence-backed corrections for moderator review, update and unpublish authorized jobs, and manage private per-season application trackers.",
  });

  server.registerTool(
    "search_jobs",
    {
      title: "Search jobs",
      description:
        `Search published IS jobs with the jobs:read scope, including the latest Carnegie Research Activity Designation for canonically linked universities. R1, R2, RCU, and no designation apply to matched U.S. institutions; unavailable covers non-U.S. or unmatched schools. Page through results with limit (maximum ${mcpJobSearchMaximumLimit}) and offset.`,
      inputSchema: mcpJobFiltersSchema,
      annotations: readOnlyAnnotations,
      _meta: mcpToolMetadata("search_jobs"),
    },
    async (input) => executeScoped("jobs:read", () => listApiJobs(input)),
  );

  server.registerTool(
    "get_job",
    {
      title: "Get a published job",
      description:
        "Read one published job by its IS Jobs slug with the jobs:read scope. The result includes the original posting URL, deadline policy, best-known original posting date, a permanent IS Jobs page link, and its public-field edit history.",
      inputSchema: publishedJobInputSchema,
      annotations: readOnlyAnnotations,
      _meta: mcpToolMetadata("get_job"),
    },
    async ({ slug }) => executeScoped("jobs:read", () => getApiJobBySlug(slug)),
  );

  server.registerTool(
    "suggest_job_edits",
    {
      title: "Suggest job edits",
      description:
        "Propose corrections to mutable public fields on a published IS Jobs listing for human moderator review. This tool does not change the job. Include a rationale and at least one evidence URL. Requires jobs:suggest.",
      inputSchema: jobEditSuggestionToolInputSchema,
      annotations: createAnnotations,
      _meta: mcpToolMetadata("suggest_job_edits"),
    },
    async ({ slug, ...input }) =>
      executeScoped("jobs:suggest", () =>
        submitJobEditSuggestion(principal, slug, input),
      ),
  );

  server.registerTool(
    "submit_job",
    {
      title: "Submit a job",
      description:
        "Submit an IS job with the authenticated account, optionally including the best-known original posting date and marking a dated deadline as a priority review date that may roll afterward; valid submissions are published immediately.",
      inputSchema: jobSubmissionSchema,
      annotations: createAnnotations,
      _meta: mcpToolMetadata("submit_job"),
    },
    async (input) =>
      executeScoped("jobs:write", async () => {
        const job = await submitJobForActor(principal.user, input);
        await onPublicJobsChanged?.([job.slug]);
        return job;
      }),
  );

  server.registerTool(
    "update_job",
    {
      title: "Update a published job",
      description:
        "Update mutable public fields on a published job by its IS Jobs slug, including whether a dated deadline is final or priority-then-rolling. Requires jobs:edit plus ownership of the submission or moderator authority for the job's current season. Only moderators can move a job by setting seasonSlug, and they also need authority for the destination season. A canonical university determines the stored university name and region, so conflicting region input is rejected. The slug, status, provenance, ownership, and audit fields cannot be changed.",
      inputSchema: publishedJobUpdateInputSchema,
      annotations: updateAnnotations,
      _meta: mcpToolMetadata("update_job"),
    },
    async ({ slug, ...changes }) =>
      executeScoped("jobs:edit", async () => {
        const job = await updateJobForActor(principal.user, slug, changes);
        await onPublicJobsChanged?.([slug, job.slug]);
        return job;
      }),
  );

  server.registerTool(
    "unpublish_job",
    {
      title: "Unpublish a job",
      description:
        "Remove a currently published job from public views by archiving it, without deleting its record. Requires jobs:edit plus ownership of the submission or moderator authority for the job's current season. Republishing requires moderator authority.",
      inputSchema: publishedJobInputSchema,
      annotations: deleteAnnotations,
      _meta: mcpToolMetadata("unpublish_job"),
    },
    async ({ slug }) =>
      executeScoped("jobs:edit", async () => {
        const result = await unpublishJobForActor(principal.user, slug);
        await onPublicJobsChanged?.([slug]);
        return result;
      }),
  );

  server.registerTool(
    "list_tracker",
    {
      title: "List tracker applications",
      description:
        "List applications in the authenticated user's private per-season trackers. Filter by seasonSlug, or omit it for compatibility access across all seasons. Omit limit and offset for the complete collection, or supply either field for a bounded page.",
      inputSchema: trackerListInputSchema,
      annotations: readOnlyAnnotations,
      _meta: mcpToolMetadata("list_tracker"),
    },
    async ({ statuses, seasonSlug, limit, offset }) =>
      executeScoped("tracker:read", async () => {
        const pagination = normalizePrivateCollectionPagination(limit, offset);
        const options = {
          ...(statuses ? { statuses } : {}),
          ...(seasonSlug ? { seasonSlug } : {}),
          ...(pagination ?? {}),
        };
        const applications = Object.keys(options).length
          ? await listTrackerApplications(principal.user.id, options)
          : await listTrackerApplications(principal.user.id);
        return pagination
          ? { applications, count: applications.length, ...pagination }
          : applications;
      }),
  );

  server.registerTool(
    "get_tracker_application",
    {
      title: "Get tracker application",
      description: "Get one application from the authenticated user's private tracker.",
      inputSchema: applicationIdSchema,
      annotations: readOnlyAnnotations,
      _meta: mcpToolMetadata("get_tracker_application"),
    },
    async ({ applicationId }) =>
      executeScoped("tracker:read", () =>
        getTrackerApplication(principal.user.id, applicationId),
      ),
  );

  server.registerTool(
    "create_tracker_application",
    {
      title: "Create tracker application",
      description:
        "Add a public job to its listing season or an external opportunity to an explicit or current private season tracker.",
      inputSchema: trackerApplicationCreateSchema,
      annotations: createAnnotations,
      _meta: mcpToolMetadata("create_tracker_application"),
    },
    async (input) =>
      executeScoped("tracker:write", () =>
        createTrackerApplication(principal.user, input),
      ),
  );

  server.registerTool(
    "update_tracker_application",
    {
      title: "Update tracker application",
      description: "Update mutable fields on an application in the authenticated user's private tracker.",
      inputSchema: trackerApplicationUpdateInputSchema,
      annotations: updateAnnotations,
      _meta: mcpToolMetadata("update_tracker_application"),
    },
    async ({ applicationId, ...changes }) =>
      executeScoped("tracker:write", () =>
        updateTrackerApplication(principal.user, applicationId, changes),
      ),
  );

  server.registerTool(
    "delete_tracker_application",
    {
      title: "Delete tracker application",
      description: "Permanently remove an application and its events from the authenticated user's tracker.",
      inputSchema: applicationIdSchema,
      annotations: deleteAnnotations,
      _meta: mcpToolMetadata("delete_tracker_application"),
    },
    async ({ applicationId }) =>
      executeScoped("tracker:write", async () => {
        await deleteTrackerApplication(principal.user, applicationId);
        return { deleted: true, applicationId };
      }),
  );

  server.registerTool(
    "list_tracker_events",
    {
      title: "List tracker events",
      description:
        "List timeline events for an application in the authenticated user's private tracker. Omit limit and offset for the complete timeline, or supply either field for a bounded page.",
      inputSchema: trackerEventListInputSchema,
      annotations: readOnlyAnnotations,
      _meta: mcpToolMetadata("list_tracker_events"),
    },
    async ({ applicationId, limit, offset }) =>
      executeScoped("tracker:read", async () => {
        const pagination = normalizePrivateCollectionPagination(limit, offset);
        const events = pagination
          ? await listTrackerEvents(principal.user.id, applicationId, pagination)
          : await listTrackerEvents(principal.user.id, applicationId);
        return pagination
          ? { events, count: events.length, ...pagination }
          : events;
      }),
  );

  server.registerTool(
    "add_tracker_event",
    {
      title: "Add tracker event",
      description: "Append a note or event to an application in the authenticated user's private tracker.",
      inputSchema: trackerEventToolInputSchema,
      annotations: createAnnotations,
      _meta: mcpToolMetadata("add_tracker_event"),
    },
    async ({ applicationId, ...event }) =>
      executeScoped("tracker:write", () =>
        createTrackerEvent(principal.user, applicationId, event),
      ),
  );

  const overviewUri = "isjobs://api/overview";
  server.registerResource(
    "api-overview",
    overviewUri,
    {
      title: "IS Jobs API and MCP overview",
      description: "Authentication, scope, REST, and MCP usage overview.",
      mimeType: "text/markdown",
    },
    async () => ({
      contents: [
        {
          uri: overviewUri,
          mimeType: "text/markdown",
          text: buildOverview(),
        },
      ],
    }),
  );

  return server;
}

function normalizePrivateCollectionPagination(
  limit: number | undefined,
  offset: number | undefined,
): { limit: number; offset: number } | undefined {
  if (limit === undefined && offset === undefined) {
    return undefined;
  }
  return {
    limit: limit ?? mcpPrivateCollectionDefaultLimit,
    offset: offset ?? 0,
  };
}

async function executeScopedTool(
  principal: McpPrincipal,
  scope: ApiScope,
  operation: () => unknown | Promise<unknown>,
  includeResourceLinks: boolean,
): Promise<CallToolResult> {
  return executeTool(async () => {
    await assertApiScope(principal, scope);
    return operation();
  }, includeResourceLinks);
}

async function executeTool(
  operation: () => unknown | Promise<unknown>,
  includeResourceLinks: boolean,
): Promise<CallToolResult> {
  try {
    return successResult(await operation(), includeResourceLinks);
  } catch (error) {
    return errorResult(error);
  }
}

function successResult(value: unknown, includeResourceLinks: boolean): CallToolResult {
  const result = value === undefined ? null : value;
  return {
    content: [
      {
        type: "text",
        text: includeResourceLinks
          ? "The complete result is available in structuredContent."
          : JSON.stringify(result),
      },
      ...(includeResourceLinks ? collectResourceLinks(result) : []),
    ],
    structuredContent: { result },
  };
}

const permalinkKeys = new Set([
  "permalink",
  "seasonPermalink",
  "submissionPermalink",
  "jobPermalink",
  "applicationPermalink",
]);
const maximumResourceLinks = 100;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function collectResourceLinks(value: unknown): ResourceLink[] {
  const links: ResourceLink[] = [];
  const seen = new Set<string>();
  const canonicalOrigin = getAppUrl();

  const visit = (candidate: unknown): void => {
    if (links.length >= maximumResourceLinks) return;
    if (Array.isArray(candidate)) {
      for (const item of candidate) visit(item);
      return;
    }
    if (!isRecord(candidate)) return;

    for (const [key, nested] of Object.entries(candidate)) {
      if (permalinkKeys.has(key) && typeof nested === "string" && nested) {
        let url: URL;
        try {
          url = new URL(nested);
        } catch {
          continue;
        }
        if (url.origin !== canonicalOrigin || seen.has(url.href)) continue;
        seen.add(url.href);
        links.push({
          type: "resource_link",
          uri: url.href,
          name: resourceLinkName(candidate, key),
          description: "Open this IS Jobs resource in a browser.",
          mimeType: "text/html",
        });
        if (links.length >= maximumResourceLinks) return;
      } else {
        visit(nested);
      }
    }
  };

  visit(value);
  return links;
}

function resourceLinkName(record: Record<string, unknown>, key: string): string {
  if (key === "seasonPermalink" && typeof record.seasonName === "string") {
    return `Season: ${record.seasonName}`;
  }
  if (key === "submissionPermalink") return "Submission status";
  if (key === "applicationPermalink") return "Tracker application";
  if (key === "jobPermalink" && isRecord(record.job)) {
    return jobResourceName(record.job);
  }
  if (key === "permalink") {
    if (typeof record.positionName === "string") return jobResourceName(record);
    if (isRecord(record.job)) return `Tracker: ${jobResourceName(record.job)}`;
    if (typeof record.externalTitle === "string" && record.externalTitle) {
      return `Tracker: ${record.externalTitle}`;
    }
  }
  return "IS Jobs resource";
}

function jobResourceName(record: Record<string, unknown>): string {
  const position = typeof record.positionName === "string" ? record.positionName : "Published job";
  const university = typeof record.university === "string" ? record.university : "";
  return university ? `${position} at ${university}` : position;
}

function errorResult(error: unknown): CallToolResult {
  if (isSafeClientError(error)) {
    const authenticationChallenge = mcpAuthenticationChallenge(error);
    return {
      isError: true,
      content: [{ type: "text", text: error.message }],
      ...(authenticationChallenge
        ? {
            _meta: {
              "mcp/www_authenticate": [authenticationChallenge],
            },
          }
        : {}),
    };
  }

  const reference = randomUUID();
  console.error("Unexpected MCP tool failure", {
    reference,
    errorName: error instanceof Error ? error.name : typeof error,
  });
  return {
    isError: true,
    content: [
      {
        type: "text",
        text: `Unable to complete the tool request. Reference: ${reference}`,
      },
    ],
  };
}

function mcpAuthenticationChallenge(error: unknown): string | undefined {
  if (
    !isRecord(error) ||
    error.status !== 403 ||
    error.code !== "insufficient_scope" ||
    typeof error.requiredScope !== "string" ||
    !mcpScopes.has(error.requiredScope as ApiScope)
  ) {
    return undefined;
  }

  const scope = error.requiredScope as ApiScope;
  return [
    `Bearer resource_metadata="${getAppUrl()}/.well-known/oauth-protected-resource/mcp"`,
    `scope="${scope}"`,
    'error="insufficient_scope"',
    `error_description="The ${scope} scope is required."`,
  ].join(", ");
}

function isSafeClientError(error: unknown): error is { message: string } {
  if (typeof error !== "object" || error === null || !("message" in error)) {
    return false;
  }
  const status =
    "status" in error && typeof error.status === "number"
      ? error.status
      : "statusCode" in error && typeof error.statusCode === "number"
        ? error.statusCode
        : undefined;
  return typeof error.message === "string" && status !== undefined && status >= 400 && status < 500;
}

function buildOverview(): string {
  const baseUrl = getAppUrl();
  return `# IS Jobs API and MCP

MCP endpoint: ${baseUrl}/mcp
OpenAPI document: ${baseUrl}/openapi.json

Use \`search_jobs\` to search the published database and \`get_job\` to read one published record.
Use \`suggest_job_edits\` to submit evidence-backed corrections for human moderator review. Suggestions
do not change public jobs; moderators decide whether to accept or decline them.
Accounts with the \`jobs:edit\` scope can use \`update_job\` to edit and \`unpublish_job\` to archive listings they submitted. Accounts with moderator authority can also manage listings within that authority and republish archived jobs.
Results include canonical HTTPS permalinks that open the corresponding IS Jobs pages.
Job submissions are published immediately after validation and duplicate checks.

All MCP requests require a bearer token. Job search and reads require \`jobs:read\`; job submission requires
\`jobs:write\`; job suggestions require \`jobs:suggest\`; authorized job updates and unpublishing require \`jobs:edit\`; tracker reads require
\`tracker:read\`; tracker mutations require \`tracker:write\`. Tracker tools are always restricted to
the user represented by the bearer token. Trackers are separated by season; \`list_tracker\` accepts
an optional canonical four-digit \`seasonSlug\`, while omitting it retains compatibility access across seasons.

Application statuses: ${applicationStatuses.join(", ")}.
Application priorities: ${applicationPriorities.join(", ")}.
`;
}

const readOnlyAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

const createAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
} as const;

const updateAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
} as const;

const deleteAnnotations = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: true,
  openWorldHint: false,
} as const;
