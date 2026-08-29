import { getAppUrl } from "@/lib/app-url";
import {
  applicationPriorities,
  applicationStatuses,
  jobStatuses,
  jobTypes,
  regions,
  tenureTracks,
} from "@/lib/domain";
import { publicJobEditFields } from "@/lib/public-records";
import { universityResearchFilters } from "@/lib/university-records";

type JsonSchema = Record<string, unknown>;

export const apiScopes = {
  "jobs:read": "Search and read published jobs through authenticated MCP tools.",
  "jobs:write": "Submit jobs to the IS Jobs database.",
  "jobs:suggest":
    "Propose evidence-backed corrections to published jobs for human moderator review without changing the listing.",
  "jobs:edit": "Edit or unpublish submitted jobs, or manage published jobs with moderator permission.",
  "tracker:read": "Read the authenticated user's private per-season application trackers.",
  "tracker:write": "Create, update, and delete entries in the authenticated user's private per-season application trackers.",
} as const;

const jobResponseRequired = [
  "id",
  "slug",
  "positionName",
  "university",
  "universityId",
  "schoolDepartment",
  "url",
  "applicationUrl",
  "type",
  "tenureTrack",
  "deadline",
  "deadlineIsPriority",
  "postedOn",
  "region",
  "status",
  "seasonSlug",
  "seasonName",
  "permalink",
  "seasonPermalink",
  "createdAt",
  "updatedAt",
];

const jobResponseProperties = {
  id: { type: "string", format: "uuid" },
  slug: { type: "string" },
  positionName: { type: "string", minLength: 3, maxLength: 200 },
  university: { type: "string", minLength: 2, maxLength: 200 },
  universityId: nullableUuid(),
  schoolDepartment: { type: "string", maxLength: 300 },
  url: {
    type: "string",
    format: "uri",
    maxLength: 2048,
    description: "Original employer posting URL.",
  },
  applicationUrl: {
    ...optionalUriResponse(),
    description: "Direct application URL, or an empty string when one is not available.",
  },
  type: { type: "array", minItems: 1, uniqueItems: true, items: schemaRef("JobType") },
  tenureTrack: schemaRef("TenureTrack"),
  deadline: {
    ...optionalDateResponse(),
    description: "Final application deadline or priority review date.",
  },
  deadlineIsPriority: {
    type: "boolean",
    description:
      "True when the deadline is a priority review date and applications may remain open afterward.",
  },
  postedOn: {
    ...optionalDateResponse(),
    description: "Best-known date when the employer originally posted the job.",
  },
  region: schemaRef("Region"),
  status: schemaRef("JobStatus"),
  seasonSlug: { type: "string", pattern: "^\\d{4}$" },
  seasonName: { type: "string" },
  permalink: nullableUri(
    "Stable IS Jobs page for this job. Null while a submitted job is not publicly visible.",
  ),
  seasonPermalink: nullableUri(
    "Stable IS Jobs page for the job's season, or null when the job has no public season.",
  ),
  submissionPermalink: {
    type: "string",
    format: "uri",
    description: "Authenticated dashboard page where the submitter can review the submission.",
  },
  submitterName: { type: "string" },
  createdAt: { type: "string", format: "date-time" },
  updatedAt: { type: "string", format: "date-time" },
};

const jobEditHistoryProperty = {
  type: "array",
  description: "Chronological public-field history for a singular published job read.",
  items: schemaRef("JobEdit"),
};

export function getOpenApiDocument() {
  return {
    openapi: "3.1.0",
    jsonSchemaDialect: "https://json-schema.org/draft/2020-12/schema",
    info: {
      title: "IS Jobs API",
      version: "1.11.0",
      description:
        "Search and read the published Information Systems jobs database, submit jobs, propose evidence-backed corrections for human review, correct and unpublish authorized jobs, and manage private per-season job-market application trackers. Responses include canonical IS Jobs permalinks. OAuth access tokens and personal API tokens use the same scoped bearer authentication model. Stable REST operations use URL versioning; the lifecycle policy is published in the IS Jobs developer guide.",
    },
    servers: [{ url: getAppUrl(), description: "IS Jobs" }],
    externalDocs: {
      description: "IS Jobs API, MCP, authentication, errors, and version lifecycle guide",
      url: `${getAppUrl()}/developers`,
    },
    tags: [
      { name: "Jobs", description: "Public job discovery, submission, correction, and unpublishing." },
      { name: "Tracker", description: "Private per-season application tracker management." },
      { name: "Tokens", description: "Personal API token and OAuth-connection management." },
      { name: "OAuth", description: "OAuth client registration and token lifecycle." },
      { name: "MCP", description: "Model Context Protocol Streamable HTTP transport." },
    ],
    paths: {
      "/api": {
        get: {
          operationId: "getApiIndex",
          summary: "Discover IS Jobs developer interfaces",
          description:
            "Returns absolute links to the current REST version, OpenAPI contract, MCP server, self-service credentials, and deprecation policy.",
          tags: ["Jobs"],
          security: [],
          responses: {
            "200": jsonResponse("IS Jobs API index.", schemaRef("ApiIndex")),
          },
        },
      },
      "/api/v1/jobs": {
        get: {
          operationId: "listJobs",
          summary: "List published jobs",
          description:
            "Returns published jobs. Results can be filtered by season, text, job type, region, and the latest Carnegie Research Activity Designation for each canonically linked university.",
          tags: ["Jobs"],
          security: [],
          parameters: [
            queryParameter("q", "Full-text query across position, university, department, region, and job type.", {
              type: "string",
              maxLength: 200,
            }),
            queryParameter("season", "Four-digit season starting year, such as 2026.", {
              type: "string",
              minLength: 4,
              maxLength: 4,
              pattern: "^\\d{4}$",
            }),
            queryParameter("type", "Job types to include. Repeat the parameter to select multiple values.", {
              type: "array",
              items: schemaRef("JobType"),
            }),
            queryParameter("region", "Regions to include. Repeat the parameter to select multiple values.", {
              type: "array",
              items: schemaRef("Region"),
            }),
            queryParameter(
              "research",
              "Latest Carnegie Research Activity Designations to include. R1, R2, RCU, and `none` apply to matched U.S. institutions; `none` is Carnegie's official no-designation value, while `unavailable` covers non-U.S. or unmatched schools. Repeat the parameter to select multiple values.",
              {
                type: "array",
                items: schemaRef("UniversityResearchFilter"),
              },
            ),
            queryParameter("limit", "Maximum number of jobs to return.", {
              type: "integer",
              minimum: 1,
              maximum: 1000,
              default: 50,
            }),
            queryParameter("offset", "Number of matching jobs to skip for pagination.", {
              type: "integer",
              minimum: 0,
              maximum: 10000,
              default: 0,
            }),
          ],
          responses: {
            "200": jsonResponse("Published jobs.", schemaRef("JobListResponse")),
            "422": responseRef("ValidationError"),
          },
        },
        post: {
          operationId: "submitJob",
          summary: "Submit a job",
          description:
            "Submits a job as the authenticated user. Valid submissions are published immediately.",
          tags: ["Jobs"],
          security: bearerSecurity(["jobs:write"]),
          requestBody: jsonRequest(schemaRef("JobSubmissionRequest")),
          responses: {
            "201": jsonResponse("Job published.", schemaRef("JobSubmissionResponse")),
            ...jsonBodyErrorResponses(),
            "409": responseRef("DuplicateJob"),
            ...securedErrorResponses({ notFound: true }),
          },
        },
      },
      "/api/v1/jobs/{slug}": {
        parameters: [jobSlugParameter()],
        get: {
          operationId: "getJob",
          summary: "Get a published job",
          description:
            "Returns one published job from the IS Jobs database by its stable slug, including its public-field edit history.",
          tags: ["Jobs"],
          security: [],
          responses: {
            "200": jsonResponse("Published job.", schemaRef("JobResponse")),
            "404": responseRef("NotFound"),
            "422": responseRef("ValidationError"),
          },
        },
        patch: {
          operationId: "updateJob",
          summary: "Update a published job",
          description:
            "Updates mutable public fields on a published job. The bearer credential requires jobs:edit, and its account must either own the submission or have job-management permission for the job's season. Only moderators can move a job by setting seasonSlug, and they also need permission for the destination season. A canonical university determines the stored university name and region; conflicting region input is rejected.",
          tags: ["Jobs"],
          security: bearerSecurity(["jobs:edit"]),
          requestBody: jsonRequest(schemaRef("JobUpdateRequest")),
          responses: {
            "200": jsonResponse("Published job updated.", schemaRef("JobResponse")),
            ...jsonBodyErrorResponses(),
            "409": responseRef("DuplicateJob"),
            ...securedErrorResponses({ notFound: true }),
          },
        },
        delete: {
          operationId: "unpublishJob",
          summary: "Unpublish a job",
          description:
            "Removes a currently published job from public views by archiving it without deleting its record. The bearer credential requires jobs:edit, and its account must either own the submission or have job-management permission for the job's season. Republishing archived jobs requires moderator authority.",
          tags: ["Jobs"],
          security: bearerSecurity(["jobs:edit"]),
          responses: {
            "204": { description: "Job unpublished and archived." },
            ...securedErrorResponses({ notFound: true }),
          },
        },
      },
      "/api/v1/jobs/{slug}/suggestions": {
        parameters: [jobSlugParameter()],
        post: {
          operationId: "suggestJobEdits",
          summary: "Suggest job edits",
          description:
            "Creates a private, evidence-backed proposal for human moderator review. The bearer credential requires jobs:suggest. This operation does not change the published job.",
          tags: ["Jobs"],
          security: bearerSecurity(["jobs:suggest"]),
          requestBody: jsonRequest(schemaRef("JobEditSuggestionRequest")),
          responses: {
            "201": jsonResponse(
              "Suggestion submitted for moderator review.",
              schemaRef("JobEditSuggestionResponse"),
            ),
            ...jsonBodyErrorResponses(),
            "409": responseRef("SuggestionConflict"),
            "422": responseRef("SuggestionValidationError"),
            "429": responseRef("RateLimited"),
            "401": responseRef("Unauthorized"),
            "403": responseRef("Forbidden"),
            "404": responseRef("NotFound"),
          },
        },
      },
      "/api/v1/tracker/applications": {
        get: {
          operationId: "listTrackerApplications",
          summary: "List tracker applications",
          description:
            "Lists application tracker entries owned by the authenticated user. Filter by season to select one per-season tracker, or omit it for compatibility access across all seasons. Omit limit and offset for the complete collection; supplying either parameter opts into bounded pagination.",
          tags: ["Tracker"],
          security: bearerSecurity(["tracker:read"]),
          parameters: [
            queryParameter("status", "Application statuses to include. Repeat the parameter for multiple values.", {
              type: "array",
              items: schemaRef("ApplicationStatus"),
            }),
            queryParameter("season", "Canonical four-digit tracker season starting year, such as 2026.", {
              type: "string",
              minLength: 4,
              maxLength: 4,
              pattern: "^\\d{4}$",
            }),
            queryParameter("limit", "Maximum number of applications to return when pagination is requested. Defaults to 100 when only offset is supplied.", {
              type: "integer",
              minimum: 1,
              maximum: 200,
            }),
            queryParameter("offset", "Number of applications to skip when pagination is requested. Defaults to zero when only limit is supplied.", {
              type: "integer",
              minimum: 0,
              maximum: 10000,
            }),
          ],
          responses: {
            "200": jsonResponse("Tracker applications.", schemaRef("ApplicationListResponse")),
            ...securedErrorResponses(),
          },
        },
        post: {
          operationId: "createTrackerApplication",
          summary: "Create a tracker application",
          description:
            "Tracks either an existing public job in its listing season or an external opportunity in the requested season. External opportunities default to the current season when seasonSlug is omitted.",
          tags: ["Tracker"],
          security: bearerSecurity(["tracker:write"]),
          requestBody: jsonRequest(schemaRef("ApplicationCreateRequest")),
          responses: {
            "201": jsonResponse("Tracker application created.", schemaRef("ApplicationResponse")),
            ...jsonBodyErrorResponses(),
            "409": responseRef("AlreadyTracked"),
            ...securedErrorResponses({ notFound: true }),
          },
        },
      },
      "/api/v1/tracker/applications/{id}": {
        parameters: [applicationIdParameter()],
        get: {
          operationId: "getTrackerApplication",
          summary: "Get a tracker application",
          description: "Returns an application tracker entry owned by the authenticated user.",
          tags: ["Tracker"],
          security: bearerSecurity(["tracker:read"]),
          responses: {
            "200": jsonResponse("Tracker application.", schemaRef("ApplicationResponse")),
            ...securedErrorResponses({ notFound: true }),
          },
        },
        patch: {
          operationId: "updateTrackerApplication",
          summary: "Update a tracker application",
          description: "Updates mutable fields on an application tracker entry owned by the authenticated user.",
          tags: ["Tracker"],
          security: bearerSecurity(["tracker:write"]),
          requestBody: jsonRequest(schemaRef("ApplicationUpdateRequest")),
          responses: {
            "200": jsonResponse("Tracker application updated.", schemaRef("ApplicationResponse")),
            ...jsonBodyErrorResponses(),
            ...securedErrorResponses({ notFound: true }),
          },
        },
        delete: {
          operationId: "deleteTrackerApplication",
          summary: "Delete a tracker application",
          description: "Permanently deletes an application tracker entry and its timeline events.",
          tags: ["Tracker"],
          security: bearerSecurity(["tracker:write"]),
          responses: {
            "204": { description: "Tracker application deleted." },
            ...securedErrorResponses({ notFound: true }),
          },
        },
      },
      "/api/v1/tracker/applications/{id}/events": {
        parameters: [applicationIdParameter()],
        get: {
          operationId: "listTrackerApplicationEvents",
          summary: "List application events",
          description:
            "Lists timeline events for an application tracker entry owned by the authenticated user. Omit limit and offset for the complete timeline; supplying either parameter opts into bounded pagination.",
          tags: ["Tracker"],
          security: bearerSecurity(["tracker:read"]),
          parameters: [
            queryParameter("limit", "Maximum number of events to return when pagination is requested. Defaults to 100 when only offset is supplied.", {
              type: "integer",
              minimum: 1,
              maximum: 200,
            }),
            queryParameter("offset", "Number of events to skip when pagination is requested. Defaults to zero when only limit is supplied.", {
              type: "integer",
              minimum: 0,
              maximum: 10000,
            }),
          ],
          responses: {
            "200": jsonResponse("Application timeline events.", schemaRef("ApplicationEventListResponse")),
            ...securedErrorResponses({ notFound: true }),
          },
        },
        post: {
          operationId: "createTrackerApplicationEvent",
          summary: "Add an application event",
          description: "Adds a note to the timeline of an application tracker entry owned by the authenticated user.",
          tags: ["Tracker"],
          security: bearerSecurity(["tracker:write"]),
          requestBody: jsonRequest(schemaRef("ApplicationEventCreateRequest")),
          responses: {
            "201": jsonResponse("Application timeline event created.", schemaRef("ApplicationEventResponse")),
            ...jsonBodyErrorResponses(),
            ...securedErrorResponses({ notFound: true }),
          },
        },
      },
      "/api/v1/tokens": {
        get: {
          operationId: "listApiTokens",
          summary: "List API credentials and OAuth connections",
          description: "Lists personal-token metadata and one entry per OAuth grant family. Raw token secrets are never returned.",
          tags: ["Tokens"],
          security: [{ sessionCookie: [] }],
          responses: {
            "200": jsonResponse("API access metadata.", schemaRef("ApiTokenListResponse")),
            ...securedErrorResponses(),
          },
        },
        post: {
          operationId: "createApiToken",
          summary: "Create a personal API token",
          description: "Creates a scoped personal API token. The raw token is returned exactly once.",
          tags: ["Tokens"],
          security: [{ sessionCookie: [] }],
          requestBody: jsonRequest(schemaRef("ApiTokenCreateRequest")),
          responses: {
            "201": jsonResponse("Personal API token created.", schemaRef("ApiTokenCreatedResponse")),
            ...jsonBodyErrorResponses(),
            ...securedErrorResponses(),
          },
        },
      },
      "/api/v1/tokens/{id}": {
        parameters: [apiTokenIdParameter()],
        delete: {
          operationId: "deleteApiToken",
          summary: "Revoke an API credential or OAuth connection",
          description: "Revokes a personal token or the full OAuth refresh-token family owned by the authenticated user.",
          tags: ["Tokens"],
          security: [{ sessionCookie: [] }],
          responses: {
            "204": { description: "API access revoked." },
            ...securedErrorResponses({ notFound: true }),
          },
        },
      },
      "/oauth/authorize": {
        get: {
          operationId: "authorizeOAuthClient",
          summary: "Authorize an OAuth client",
          description: "Authenticated consent endpoint for authorization-code flow with mandatory S256 PKCE.",
          tags: ["OAuth"],
          security: [],
          parameters: [
            requiredQueryParameter("response_type", { type: "string", const: "code" }),
            requiredQueryParameter("client_id", { type: "string" }),
            requiredQueryParameter("redirect_uri", { type: "string", format: "uri" }),
            requiredQueryParameter("scope", { type: "string" }),
            queryParameter("state", "Opaque client state returned unchanged.", { type: "string", maxLength: 1024 }),
            requiredQueryParameter("code_challenge", { type: "string", minLength: 43, maxLength: 43 }),
            requiredQueryParameter("code_challenge_method", { type: "string", const: "S256" }),
            requiredQueryParameter("resource", { type: "string", format: "uri" }),
          ],
          responses: {
            "200": { description: "Consent page." },
            "303": { description: "Redirect to sign-in or back to the registered client." },
            "400": { description: "Invalid authorization request." },
          },
        },
      },
      "/oauth/token": {
        post: {
          operationId: "exchangeOAuthToken",
          summary: "Exchange an OAuth grant",
          description: "Exchanges a one-time authorization code with S256 verifier or rotates a refresh token.",
          tags: ["OAuth"],
          security: [],
          requestBody: formRequest(schemaRef("OAuthTokenRequest")),
          responses: {
            "200": jsonResponse("OAuth token response.", schemaRef("OAuthTokenResponse")),
            "400": jsonResponse("OAuth protocol error.", schemaRef("OAuthError")),
            "401": jsonResponse("Invalid client.", schemaRef("OAuthError")),
            "413": jsonResponse("OAuth request body is too large.", schemaRef("OAuthError")),
            "429": jsonResponse("Token endpoint rate limit exceeded.", schemaRef("OAuthError")),
          },
        },
      },
      "/oauth/revoke": {
        post: {
          operationId: "revokeOAuthToken",
          summary: "Revoke an OAuth token",
          description: "Revokes an OAuth access or refresh token as defined by RFC 7009.",
          tags: ["OAuth"],
          security: [],
          requestBody: formRequest(schemaRef("OAuthRevocationRequest")),
          responses: {
            "200": { description: "The token is revoked or was already inactive." },
            "400": jsonResponse("OAuth protocol error.", schemaRef("OAuthError")),
            "413": jsonResponse("OAuth request body is too large.", schemaRef("OAuthError")),
            "429": jsonResponse("Revocation endpoint rate limit exceeded.", schemaRef("OAuthError")),
          },
        },
      },
      "/oauth/register": {
        post: {
          operationId: "registerOAuthClient",
          summary: "Register an OAuth client",
          description: "Dynamically registers an OAuth client for authorization-code flow with PKCE.",
          tags: ["OAuth"],
          security: [],
          requestBody: jsonRequest(schemaRef("OAuthClientRegistrationRequest")),
          responses: {
            "201": jsonResponse("OAuth client registered.", schemaRef("OAuthClientRegistrationResponse")),
            "400": jsonResponse("Invalid client metadata.", schemaRef("OAuthError")),
            "413": jsonResponse("OAuth request body is too large.", schemaRef("OAuthError")),
            "429": jsonResponse("Registration rate limit exceeded.", schemaRef("OAuthError")),
          },
        },
      },
      "/mcp": {
        post: {
          operationId: "handleMcpRequest",
          summary: "Send an MCP request",
          description:
            "Handles a JSON-RPC 2.0 request using the MCP Streamable HTTP transport. Individual tools enforce their declared OAuth scopes.",
          tags: ["MCP"],
          security: bearerSecurity([]),
          parameters: [
            {
              name: "MCP-Protocol-Version",
              in: "header",
              required: false,
              description:
                "Negotiated MCP protocol version. Required on follow-up requests; current versions reject JSON-RPC batches.",
              schema: {
                type: "string",
                enum: ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05", "2024-10-07"],
              },
            },
            {
              name: "Mcp-Session-Id",
              in: "header",
              required: false,
              description: "Session identifier returned by a stateful MCP initialization response.",
              schema: { type: "string" },
            },
          ],
          requestBody: jsonRequest(schemaRef("McpRequest")),
          responses: {
            "200": {
              description: "MCP JSON-RPC response or server-sent event stream.",
              content: {
                "application/json": { schema: schemaRef("McpResponse") },
                "text/event-stream": { schema: { type: "string" } },
              },
            },
            "202": { description: "MCP notification accepted." },
            "400": jsonResponse("Malformed JSON or invalid MCP JSON-RPC request.", schemaRef("JsonRpcErrorResponse")),
            "406": jsonResponse(
              "The Accept header must allow both application/json and text/event-stream.",
              schemaRef("JsonRpcErrorResponse"),
            ),
            "415": jsonResponse("Content-Type must be application/json.", schemaRef("JsonRpcErrorResponse")),
            "413": responseRef("PayloadTooLarge"),
            ...securedErrorResponses(),
          },
        },
      },
    },
    components: {
      securitySchemes: {
        oauth2: {
          type: "oauth2",
          description: "OAuth 2.1 authorization-code flow with mandatory S256 PKCE.",
          flows: {
            authorizationCode: {
              authorizationUrl: "/oauth/authorize",
              tokenUrl: "/oauth/token",
              refreshUrl: "/oauth/token",
              scopes: apiScopes,
            },
          },
        },
        bearerToken: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "Opaque",
          description: "A personal API token or OAuth access token.",
        },
        sessionCookie: {
          type: "apiKey",
          in: "cookie",
          name: "isjobs_session",
          description: "Authenticated browser session. Used to create tokens and revoke personal or OAuth access.",
        },
      },
      responses: {
        Unauthorized: {
          description: "Authentication is missing, invalid, expired, or revoked.",
          headers: {
            "WWW-Authenticate": {
              description: "Bearer challenge, including protected-resource metadata when applicable.",
              schema: { type: "string" },
            },
          },
          content: { "application/json": { schema: schemaRef("ErrorResponse") } },
        },
        Forbidden: {
          description: "The credential is valid but lacks the required scope or permission.",
          content: { "application/json": { schema: schemaRef("ErrorResponse") } },
        },
        NotFound: {
          description: "The requested resource does not exist or is not visible to the authenticated user.",
          content: { "application/json": { schema: schemaRef("ErrorResponse") } },
        },
        ValidationError: {
          description: "The request did not satisfy the operation schema.",
          content: { "application/json": { schema: schemaRef("ErrorResponse") } },
        },
        InvalidJson: {
          description: "The request body does not contain valid JSON.",
          content: { "application/json": { schema: schemaRef("ErrorResponse") } },
        },
        PayloadTooLarge: {
          description: "The request body exceeds the operation's configured size limit.",
          content: { "application/json": { schema: schemaRef("ErrorResponse") } },
        },
        UnsupportedJsonMediaType: {
          description: "Content-Type must be application/json.",
          content: { "application/json": { schema: schemaRef("ErrorResponse") } },
        },
        DuplicateJob: {
          description: "A job with the submitted canonical URL already exists.",
          content: { "application/json": { schema: schemaRef("DuplicateJobErrorResponse") } },
        },
        SuggestionConflict: {
          description:
            "An identical pending suggestion exists, or the external id was already used for different proposed changes.",
          content: {
            "application/json": {
              schema: schemaRef("SuggestionConflictErrorResponse"),
            },
          },
        },
        SuggestionValidationError: {
          description:
            "The suggestion is invalid, or every proposed value already matches the published job.",
          content: {
            "application/json": {
              schema: schemaRef("SuggestionValidationErrorResponse"),
            },
          },
        },
        RateLimited: {
          description: "The authenticated credential exceeded a suggestion submission quota.",
          headers: {
            "Retry-After": {
              description: "Seconds the client should wait before checking the quota again.",
              schema: { type: "integer", minimum: 1 },
            },
          },
          content: {
            "application/json": {
              schema: schemaRef("RateLimitedErrorResponse"),
            },
          },
        },
        AlreadyTracked: {
          description: "The public job is already present in the authenticated user's tracker.",
          content: { "application/json": { schema: schemaRef("AlreadyTrackedErrorResponse") } },
        },
      },
      schemas: {
        ApiScope: stringEnum(Object.keys(apiScopes)),
        JobType: stringEnum(jobTypes),
        JobEditField: stringEnum(publicJobEditFields),
        TenureTrack: stringEnum(tenureTracks),
        Region: stringEnum(regions),
        UniversityResearchFilter: stringEnum(universityResearchFilters),
        JobStatus: stringEnum(jobStatuses),
        ApplicationStatus: stringEnum(applicationStatuses),
        ApplicationPriority: stringEnum(applicationPriorities),
        ApiIndex: {
          type: "object",
          additionalProperties: false,
          required: [
            "name",
            "description",
            "apiVersion",
            "documentationUrl",
            "openapiUrl",
            "jobsUrl",
            "mcpUrl",
            "authenticationUrl",
            "deprecationPolicyUrl",
          ],
          properties: {
            name: { type: "string", const: "IS Jobs API" },
            description: { type: "string" },
            apiVersion: { type: "string", const: "v1" },
            documentationUrl: { type: "string", format: "uri" },
            openapiUrl: { type: "string", format: "uri" },
            jobsUrl: { type: "string", format: "uri" },
            mcpUrl: { type: "string", format: "uri" },
            authenticationUrl: { type: "string", format: "uri" },
            deprecationPolicyUrl: { type: "string", format: "uri" },
          },
        },
        ErrorResponse: {
          type: "object",
          additionalProperties: false,
          required: ["error"],
          properties: {
            error: {
              type: "object",
              additionalProperties: false,
              required: ["code", "message", "resolution"],
              properties: {
                code: { type: "string" },
                message: { type: "string" },
                resolution: {
                  type: "string",
                  description: "A safe next step an automated client can take to resolve the failure.",
                },
                details: {
                  type: "array",
                  items: {
                    type: "object",
                    additionalProperties: false,
                    required: ["message"],
                    properties: {
                      path: { type: "string" },
                      message: { type: "string" },
                    },
                  },
                },
              },
            },
            requestId: { type: "string", format: "uuid" },
          },
        },
        DuplicateJobErrorResponse: {
          type: "object",
          additionalProperties: false,
          required: ["error"],
          properties: {
            error: {
              type: "object",
              additionalProperties: false,
              required: ["code", "message", "resolution"],
              properties: {
                code: { type: "string", const: "duplicate_job" },
                message: { type: "string" },
                resolution: { type: "string" },
              },
            },
          },
        },
        SuggestionConflictErrorResponse: {
          type: "object",
          additionalProperties: false,
          required: ["error"],
          properties: {
            error: {
              type: "object",
              additionalProperties: false,
              required: ["code", "message", "resolution"],
              properties: {
                code: {
                  type: "string",
                  enum: ["duplicate_suggestion", "idempotency_conflict"],
                },
                message: { type: "string" },
                resolution: { type: "string" },
              },
            },
          },
        },
        SuggestionValidationErrorResponse: {
          type: "object",
          additionalProperties: false,
          required: ["error"],
          properties: {
            error: {
              type: "object",
              additionalProperties: false,
              required: ["code", "message", "resolution"],
              properties: {
                code: {
                  type: "string",
                  enum: ["validation_error", "suggestion_no_effect"],
                },
                message: { type: "string" },
                resolution: { type: "string" },
                details: {
                  type: "array",
                  items: {
                    type: "object",
                    additionalProperties: false,
                    required: ["message"],
                    properties: {
                      path: { type: "string" },
                      message: { type: "string" },
                    },
                  },
                },
              },
            },
          },
        },
        RateLimitedErrorResponse: {
          type: "object",
          additionalProperties: false,
          required: ["error"],
          properties: {
            error: {
              type: "object",
              additionalProperties: false,
              required: ["code", "message", "resolution"],
              properties: {
                code: { type: "string", const: "rate_limited" },
                message: { type: "string" },
                resolution: { type: "string" },
              },
            },
          },
        },
        AlreadyTrackedErrorResponse: {
          type: "object",
          additionalProperties: false,
          required: ["error"],
          properties: {
            error: {
              type: "object",
              additionalProperties: false,
              required: ["code", "message", "resolution"],
              properties: {
                code: { type: "string", const: "already_tracked" },
                message: { type: "string" },
                resolution: { type: "string" },
              },
            },
          },
        },
        Job: {
          type: "object",
          additionalProperties: false,
          required: jobResponseRequired,
          properties: jobResponseProperties,
        },
        JobEditValue: {
          oneOf: [
            { type: "string" },
            { type: "array", items: { type: "string" } },
            { type: "boolean" },
            { type: "null" },
          ],
        },
        JobEditChange: {
          type: "object",
          additionalProperties: false,
          required: ["field", "previousValue", "newValue"],
          properties: {
            field: schemaRef("JobEditField"),
            previousValue: schemaRef("JobEditValue"),
            newValue: schemaRef("JobEditValue"),
          },
        },
        JobEdit: {
          type: "object",
          additionalProperties: false,
          required: ["kind", "editedAt", "changes"],
          properties: {
            kind: { type: "string", enum: ["published", "updated"] },
            editedAt: { type: "string", format: "date-time" },
            changes: { type: "array", items: schemaRef("JobEditChange") },
          },
        },
        JobDetail: {
          type: "object",
          additionalProperties: false,
          required: [...jobResponseRequired, "editHistory"],
          properties: {
            ...jobResponseProperties,
            editHistory: jobEditHistoryProperty,
          },
        },
        JobSubmissionRequest: {
          type: "object",
          additionalProperties: false,
          required: ["positionName", "university", "url", "type", "tenureTrack", "region"],
          properties: {
            seasonId: { type: "string", format: "uuid" },
            universityId: { type: "string", format: "uuid" },
            positionName: { type: "string", minLength: 3, maxLength: 200 },
            university: { type: "string", minLength: 2, maxLength: 200 },
            schoolDepartment: { type: "string", maxLength: 300, default: "" },
            url: {
              type: "string",
              format: "uri",
              maxLength: 2048,
              pattern: "^https?://",
              description: "Original employer posting URL.",
            },
            applicationUrl: {
              ...optionalUriInput(),
              description: "Direct application URL, or an empty string when one is not available.",
            },
            type: { type: "array", minItems: 1, uniqueItems: true, items: schemaRef("JobType") },
            tenureTrack: schemaRef("TenureTrack"),
            deadline: optionalDateInput(),
            deadlineIsPriority: {
              type: "boolean",
              default: false,
              description:
                "Set true when deadline is a priority review date and applications may remain open afterward.",
            },
            postedOn: {
              ...optionalDateInput(),
              description: "Best-known date when the employer originally posted the job, if known.",
            },
            region: schemaRef("Region"),
            submitterAnonymous: { type: "boolean", default: false },
          },
        },
        JobUpdateRequest: {
          type: "object",
          additionalProperties: false,
          minProperties: 1,
          allOf: [{ not: { required: ["seasonId", "seasonSlug"] } }],
          properties: {
            seasonId: {
              type: "string",
              format: "uuid",
              description: "Internal season identifier; public clients should prefer seasonSlug.",
            },
            seasonSlug: {
              type: "string",
              pattern: "^\\d{4}$",
              description: "Public four-digit starting year for the destination season.",
            },
            universityId: {
              type: "string",
              format: "uuid",
              description:
                "Canonical university identifier; its directory name and region take precedence.",
            },
            positionName: { type: "string", minLength: 3, maxLength: 200 },
            university: {
              type: "string",
              minLength: 2,
              maxLength: 200,
              description:
                "University name or alias; directory matches use the canonical name and region.",
            },
            schoolDepartment: { type: "string", maxLength: 300 },
            url: {
              type: "string",
              format: "uri",
              maxLength: 2048,
              pattern: "^https?://",
              description: "Original employer posting URL.",
            },
            applicationUrl: {
              ...optionalUriInput(),
              description: "Direct application URL; send an empty string to clear it.",
            },
            type: { type: "array", minItems: 1, uniqueItems: true, items: schemaRef("JobType") },
            tenureTrack: schemaRef("TenureTrack"),
            deadline: optionalDateInput(),
            deadlineIsPriority: {
              type: "boolean",
              description:
                "Set true when deadline is a priority review date and applications may remain open afterward.",
            },
            postedOn: {
              ...optionalDateInput(),
              description: "Best-known date when the employer originally posted the job, if known.",
            },
            region: {
              ...schemaRef("Region"),
              description:
                "Must match the canonical region when the job is linked to a directory university.",
            },
          },
        },
        JobSuggestionChanges: {
          type: "object",
          additionalProperties: false,
          minProperties: 1,
          properties: {
            positionName: { type: "string", minLength: 3, maxLength: 200 },
            university: {
              type: "string",
              minLength: 2,
              maxLength: 200,
              description:
                "University name or alias; directory matches use the canonical name and region.",
            },
            schoolDepartment: { type: "string", maxLength: 300 },
            url: {
              type: "string",
              format: "uri",
              maxLength: 2048,
              pattern: "^https?://",
              description: "Original employer posting URL.",
            },
            applicationUrl: {
              ...optionalUriInput(),
              description: "Direct application URL; send an empty string to propose clearing it.",
            },
            type: {
              type: "array",
              minItems: 1,
              uniqueItems: true,
              items: schemaRef("JobType"),
            },
            tenureTrack: schemaRef("TenureTrack"),
            deadline: optionalDateInput(),
            deadlineIsPriority: {
              type: "boolean",
              description:
                "Whether a dated deadline is a priority review date and applications may remain open afterward.",
            },
            postedOn: {
              ...optionalDateInput(),
              description: "Best-known date when the employer originally posted the job.",
            },
            region: schemaRef("Region"),
            seasonSlug: {
              type: "string",
              minLength: 4,
              maxLength: 4,
              pattern: "^\\d{4}$",
              description: "Public four-digit starting year for the proposed season.",
            },
          },
        },
        JobSuggestionEvidence: {
          type: "object",
          additionalProperties: false,
          required: ["url", "title"],
          properties: {
            url: {
              type: "string",
              format: "uri",
              maxLength: 2048,
              pattern: "^https?://",
            },
            title: { type: "string", minLength: 1, maxLength: 160 },
            quote: { type: "string", maxLength: 500, default: "" },
          },
        },
        JobEditSuggestionRequest: {
          type: "object",
          additionalProperties: false,
          required: ["changes", "rationale", "evidence"],
          properties: {
            changes: schemaRef("JobSuggestionChanges"),
            rationale: { type: "string", minLength: 1, maxLength: 2000 },
            evidence: {
              type: "array",
              minItems: 1,
              maxItems: 5,
              items: schemaRef("JobSuggestionEvidence"),
            },
            confidence: { type: "number", minimum: 0, maximum: 1 },
            externalId: { type: "string", minLength: 1, maxLength: 200 },
          },
        },
        JobEditSuggestionReceipt: {
          type: "object",
          additionalProperties: false,
          required: ["id", "jobSlug", "status", "submittedAt", "permalink"],
          properties: {
            id: { type: "string", format: "uuid" },
            jobSlug: {
              type: "string",
              minLength: 1,
              maxLength: 240,
              pattern: "^[a-z0-9]+(?:[-_][a-z0-9]+)*$",
            },
            status: { type: "string", const: "pending" },
            submittedAt: { type: "string", format: "date-time" },
            permalink: {
              type: "string",
              format: "uri",
              description: "Public IS Jobs page for the job under review.",
            },
          },
        },
        JobEditSuggestionResponse: {
          type: "object",
          additionalProperties: false,
          required: ["suggestion"],
          properties: {
            suggestion: schemaRef("JobEditSuggestionReceipt"),
          },
        },
        JobListResponse: {
          type: "object",
          additionalProperties: false,
          required: ["jobs", "count"],
          properties: {
            jobs: { type: "array", items: schemaRef("Job") },
            count: { type: "integer", minimum: 0 },
          },
        },
        JobSubmissionResponse: {
          type: "object",
          additionalProperties: false,
          required: ["job"],
          properties: { job: schemaRef("SubmittedJob") },
        },
        SubmittedJob: {
          allOf: [
            schemaRef("Job"),
            {
              type: "object",
              required: ["submissionPermalink"],
            },
          ],
        },
        JobResponse: {
          type: "object",
          additionalProperties: false,
          required: ["job"],
          properties: { job: schemaRef("JobDetail") },
        },
        ApplicationJobSummary: {
          type: "object",
          additionalProperties: false,
          required: ["slug", "positionName", "university", "region", "status"],
          properties: {
            slug: { type: "string" },
            positionName: { type: "string" },
            university: { type: "string" },
            region: schemaRef("Region"),
            status: schemaRef("JobStatus"),
          },
        },
        Application: {
          type: "object",
          additionalProperties: false,
          required: [
            "id",
            "userId",
            "jobId",
            "externalTitle",
            "externalOrganization",
            "externalUrl",
            "status",
            "priority",
            "deadline",
            "notes",
            "seasonSlug",
            "seasonName",
            "permalink",
            "jobPermalink",
            "createdAt",
            "updatedAt",
          ],
          properties: {
            id: { type: "string", format: "uuid" },
            userId: { type: "string", format: "uuid" },
            jobId: nullableUuid(),
            externalTitle: { type: "string", maxLength: 200 },
            externalOrganization: { type: "string", maxLength: 200 },
            externalUrl: optionalUriResponse(),
            status: schemaRef("ApplicationStatus"),
            priority: schemaRef("ApplicationPriority"),
            deadline: optionalDateResponse(),
            notes: { type: "string", maxLength: 5000 },
            seasonSlug: {
              type: "string",
              minLength: 4,
              maxLength: 4,
              pattern: "^\\d{4}$",
              description: "Canonical starting year for this application's private season tracker.",
            },
            seasonName: { type: "string" },
            permalink: {
              type: "string",
              format: "uri",
              description: "Authenticated IS Jobs dashboard page for this tracker application.",
            },
            jobPermalink: nullableUri(
              "Public IS Jobs page for a published linked job, or null for an external opportunity or non-public job.",
            ),
            job: {
              oneOf: [schemaRef("ApplicationJobSummary"), { type: "null" }],
            },
            createdAt: { type: "string", format: "date-time" },
            updatedAt: { type: "string", format: "date-time" },
          },
        },
        ApplicationCreateRequest: {
          type: "object",
          additionalProperties: false,
          oneOf: [
            {
              required: ["jobId"],
              not: {
                anyOf: [
                  { required: ["externalTitle"] },
                  { required: ["externalOrganization"] },
                  { required: ["externalUrl"] },
                  { required: ["seasonSlug"] },
                ],
              },
            },
            { required: ["externalTitle"], not: { required: ["jobId"] } },
          ],
          properties: {
            jobId: { type: "string", format: "uuid" },
            externalTitle: { type: "string", minLength: 1, maxLength: 200 },
            externalOrganization: { type: "string", maxLength: 200 },
            externalUrl: optionalUriInput(),
            seasonSlug: {
              type: "string",
              minLength: 4,
              maxLength: 4,
              pattern: "^\\d{4}$",
              description:
                "Tracker season for an external opportunity. Omit to use the current season; public jobs derive their season from the listing.",
            },
            status: { ...schemaRef("ApplicationStatus"), default: "saved" },
            priority: { ...schemaRef("ApplicationPriority"), default: "medium" },
            deadline: optionalDateInput(),
            notes: { type: "string", maxLength: 5000, default: "" },
          },
        },
        ApplicationUpdateRequest: {
          type: "object",
          additionalProperties: false,
          minProperties: 1,
          properties: {
            externalTitle: { type: "string", minLength: 1, maxLength: 200 },
            externalOrganization: { type: "string", maxLength: 200 },
            externalUrl: optionalUriInput(),
            status: schemaRef("ApplicationStatus"),
            priority: schemaRef("ApplicationPriority"),
            deadline: optionalDateInput(),
            notes: { type: "string", maxLength: 5000 },
          },
        },
        ApplicationListResponse: {
          type: "object",
          additionalProperties: false,
          required: ["applications", "count"],
          properties: {
            applications: { type: "array", items: schemaRef("Application") },
            count: { type: "integer", minimum: 0 },
            limit: {
              type: "integer",
              minimum: 1,
              maximum: 200,
              description: "Present only when limit or offset was supplied in the request.",
            },
            offset: {
              type: "integer",
              minimum: 0,
              maximum: 10000,
              description: "Present only when limit or offset was supplied in the request.",
            },
          },
        },
        ApplicationResponse: {
          type: "object",
          additionalProperties: false,
          required: ["application"],
          properties: { application: schemaRef("Application") },
        },
        ApplicationEvent: {
          type: "object",
          additionalProperties: false,
          required: [
            "id",
            "applicationId",
            "userId",
            "eventType",
            "body",
            "occurredAt",
            "applicationPermalink",
          ],
          properties: {
            id: { type: "string", format: "uuid" },
            applicationId: { type: "string", format: "uuid" },
            userId: { type: "string", format: "uuid" },
            eventType: { type: "string", pattern: "^[a-z][a-z0-9_-]*$", maxLength: 50 },
            body: { type: "string", maxLength: 5000 },
            occurredAt: { type: "string", format: "date-time" },
            applicationPermalink: {
              type: "string",
              format: "uri",
              description: "Authenticated IS Jobs dashboard page for the parent tracker application.",
            },
          },
        },
        ApplicationEventCreateRequest: {
          type: "object",
          additionalProperties: false,
          required: ["body"],
          properties: {
            eventType: { type: "string", pattern: "^[a-z][a-z0-9_-]*$", maxLength: 50, default: "note" },
            body: { type: "string", minLength: 1, maxLength: 5000 },
            occurredAt: { type: "string", format: "date-time" },
          },
        },
        ApplicationEventListResponse: {
          type: "object",
          additionalProperties: false,
          required: ["events", "count"],
          properties: {
            events: { type: "array", items: schemaRef("ApplicationEvent") },
            count: { type: "integer", minimum: 0 },
            limit: {
              type: "integer",
              minimum: 1,
              maximum: 200,
              description: "Present only when limit or offset was supplied in the request.",
            },
            offset: {
              type: "integer",
              minimum: 0,
              maximum: 10000,
              description: "Present only when limit or offset was supplied in the request.",
            },
          },
        },
        ApplicationEventResponse: {
          type: "object",
          additionalProperties: false,
          required: ["event"],
          properties: { event: schemaRef("ApplicationEvent") },
        },
        ApiTokenCredential: {
          type: "object",
          additionalProperties: false,
          required: ["id", "name", "tokenPrefix", "tokenKind", "scopes", "expiresAt", "lastUsedAt", "revokedAt", "createdAt"],
          properties: {
            id: { type: "string", format: "uuid" },
            userId: { type: "string", format: "uuid" },
            name: { type: "string", minLength: 1, maxLength: 100 },
            tokenPrefix: { type: "string", description: "Non-secret prefix used to identify the credential." },
            tokenKind: { type: "string", enum: ["personal", "oauth_access"] },
            scopes: { type: "array", uniqueItems: true, items: schemaRef("ApiScope") },
            oauthClientId: {
              oneOf: [{ type: "string" }, { type: "null" }],
            },
            resource: {
              oneOf: [{ type: "string", format: "uri" }, { type: "null" }],
            },
            expiresAt: { type: "string", format: "date-time" },
            lastUsedAt: nullableDateTime(),
            revokedAt: nullableDateTime(),
            createdAt: { type: "string", format: "date-time" },
          },
        },
        ApiTokenCreateRequest: {
          type: "object",
          additionalProperties: false,
          required: ["name", "scopes"],
          properties: {
            name: { type: "string", minLength: 1, maxLength: 100 },
            scopes: {
              type: "array",
              minItems: 1,
              uniqueItems: true,
              items: schemaRef("ApiScope"),
            },
            expiresInDays: { type: "integer", minimum: 1, maximum: 365, default: 90 },
          },
        },
        ApiTokenListResponse: {
          type: "object",
          additionalProperties: false,
          required: ["tokens", "count"],
          properties: {
            tokens: { type: "array", items: schemaRef("ApiTokenCredential") },
            count: { type: "integer", minimum: 0 },
          },
        },
        ApiTokenCreatedResponse: {
          type: "object",
          additionalProperties: false,
          required: ["token", "credential"],
          properties: {
            token: {
              type: "string",
              minLength: 32,
              description: "Raw bearer token. It is shown once and cannot be retrieved later.",
            },
            credential: schemaRef("ApiTokenCredential"),
          },
        },
        OAuthRevocationRequest: {
          type: "object",
          additionalProperties: false,
          required: ["token", "client_id"],
          properties: {
            token: { type: "string", minLength: 1 },
            token_type_hint: { type: "string", enum: ["access_token", "refresh_token"] },
            client_id: { type: "string" },
          },
        },
        OAuthTokenRequest: {
          oneOf: [
            {
              type: "object",
              additionalProperties: false,
              required: ["grant_type", "code", "client_id", "code_verifier"],
              properties: {
                grant_type: { type: "string", const: "authorization_code" },
                code: { type: "string" },
                client_id: { type: "string" },
                redirect_uri: { type: "string", format: "uri" },
                code_verifier: { type: "string", minLength: 43, maxLength: 128 },
                resource: { type: "string", format: "uri" },
              },
            },
            {
              type: "object",
              additionalProperties: false,
              required: ["grant_type", "refresh_token", "client_id"],
              properties: {
                grant_type: { type: "string", const: "refresh_token" },
                refresh_token: { type: "string" },
                client_id: { type: "string" },
                scope: { type: "string" },
                resource: { type: "string", format: "uri" },
              },
            },
          ],
        },
        OAuthTokenResponse: {
          type: "object",
          additionalProperties: false,
          required: ["access_token", "token_type", "expires_in", "refresh_token", "scope", "resource"],
          properties: {
            access_token: { type: "string" },
            token_type: { type: "string", const: "Bearer" },
            expires_in: { type: "integer", minimum: 1 },
            refresh_token: { type: "string" },
            scope: { type: "string" },
            resource: { type: "string", format: "uri" },
          },
        },
        OAuthError: {
          type: "object",
          additionalProperties: false,
          required: ["error"],
          properties: {
            error: { type: "string" },
            error_description: { type: "string" },
            request_id: { type: "string", format: "uuid" },
          },
        },
        OAuthClientRegistrationRequest: {
          type: "object",
          additionalProperties: true,
          required: ["redirect_uris"],
          properties: {
            client_name: { type: "string", minLength: 1, maxLength: 100 },
            scope: { type: "string" },
            redirect_uris: {
              type: "array",
              minItems: 1,
              uniqueItems: true,
              items: { type: "string", format: "uri" },
            },
            token_endpoint_auth_method: {
              type: "string",
              const: "none",
              default: "none",
            },
            grant_types: {
              type: "array",
              uniqueItems: true,
              items: { type: "string", enum: ["authorization_code", "refresh_token"] },
              default: ["authorization_code", "refresh_token"],
            },
            response_types: {
              type: "array",
              uniqueItems: true,
              items: { type: "string", enum: ["code"] },
              default: ["code"],
            },
          },
        },
        OAuthClientRegistrationResponse: {
          type: "object",
          additionalProperties: false,
          required: [
            "client_id",
            "client_id_issued_at",
            "client_name",
            "redirect_uris",
            "token_endpoint_auth_method",
            "grant_types",
            "response_types",
          ],
          properties: {
            client_id: { type: "string" },
            client_secret: { type: "string" },
            client_id_issued_at: { type: "integer", minimum: 0 },
            client_secret_expires_at: { type: "integer", minimum: 0, default: 0 },
            client_name: { type: "string", minLength: 1, maxLength: 100 },
            redirect_uris: {
              type: "array",
              minItems: 1,
              uniqueItems: true,
              items: { type: "string", format: "uri" },
            },
            token_endpoint_auth_method: {
              type: "string",
              const: "none",
            },
            grant_types: {
              type: "array",
              uniqueItems: true,
              items: { type: "string", enum: ["authorization_code", "refresh_token"] },
            },
            response_types: {
              type: "array",
              uniqueItems: true,
              items: { type: "string", enum: ["code"] },
            },
            scope: { type: "string" },
          },
        },
        JsonRpcRequest: {
          type: "object",
          required: ["jsonrpc", "method"],
          properties: {
            jsonrpc: { type: "string", const: "2.0" },
            id: {
              oneOf: [{ type: "string" }, { type: "integer" }, { type: "null" }],
            },
            method: { type: "string", minLength: 1 },
            params: { type: "object", additionalProperties: true },
          },
        },
        McpRequest: {
          oneOf: [
            schemaRef("JsonRpcRequest"),
            {
              type: "array",
              minItems: 1,
              maxItems: 10,
              description: "Legacy MCP protocol batches only; current protocol versions reject arrays.",
              items: schemaRef("JsonRpcRequest"),
            },
          ],
        },
        JsonRpcResponse: {
          oneOf: [schemaRef("JsonRpcSuccessResponse"), schemaRef("JsonRpcErrorResponse")],
        },
        McpResponse: {
          oneOf: [
            schemaRef("JsonRpcResponse"),
            {
              type: "array",
              minItems: 1,
              maxItems: 10,
              description: "Legacy MCP batch response.",
              items: schemaRef("JsonRpcResponse"),
            },
          ],
        },
        JsonRpcSuccessResponse: {
          type: "object",
          additionalProperties: false,
          required: ["jsonrpc", "id", "result"],
          properties: {
            jsonrpc: { type: "string", const: "2.0" },
            id: { oneOf: [{ type: "string" }, { type: "integer" }, { type: "null" }] },
            result: { type: "object", additionalProperties: true },
          },
        },
        JsonRpcErrorResponse: {
          type: "object",
          additionalProperties: false,
          required: ["jsonrpc", "id", "error"],
          properties: {
            jsonrpc: { type: "string", const: "2.0" },
            id: { oneOf: [{ type: "string" }, { type: "integer" }, { type: "null" }] },
            error: {
              type: "object",
              additionalProperties: false,
              required: ["code", "message"],
              properties: {
                code: { type: "integer" },
                message: { type: "string" },
                data: {},
              },
            },
          },
        },
      },
    },
  };
}

export type OpenApiDocument = ReturnType<typeof getOpenApiDocument>;

function schemaRef(name: string): JsonSchema {
  return { $ref: `#/components/schemas/${name}` };
}

function responseRef(name: string) {
  return { $ref: `#/components/responses/${name}` };
}

function jsonResponse(description: string, schema: JsonSchema) {
  return {
    description,
    content: { "application/json": { schema } },
  };
}

function jsonRequest(schema: JsonSchema) {
  return {
    required: true,
    content: { "application/json": { schema } },
  };
}

function formRequest(schema: JsonSchema) {
  return {
    required: true,
    content: { "application/x-www-form-urlencoded": { schema } },
  };
}

function bearerSecurity(scopes: Array<keyof typeof apiScopes>) {
  return [{ oauth2: scopes }, { bearerToken: [] }];
}

function securedErrorResponses({ notFound = false }: { notFound?: boolean } = {}) {
  return {
    "401": responseRef("Unauthorized"),
    "403": responseRef("Forbidden"),
    ...(notFound ? { "404": responseRef("NotFound") } : {}),
    "422": responseRef("ValidationError"),
  };
}

function jsonBodyErrorResponses() {
  return {
    "400": responseRef("InvalidJson"),
    "413": responseRef("PayloadTooLarge"),
    "415": responseRef("UnsupportedJsonMediaType"),
  };
}

function queryParameter(name: string, description: string, schema: JsonSchema) {
  return {
    name,
    in: "query",
    required: false,
    description,
    ...(schema.type === "array" ? { style: "form", explode: true } : {}),
    schema,
  };
}

function requiredQueryParameter(name: string, schema: JsonSchema) {
  return {
    name,
    in: "query",
    required: true,
    schema,
  };
}

function applicationIdParameter() {
  return {
    name: "id",
    in: "path",
    required: true,
    description: "Application identifier.",
    schema: { type: "string", format: "uuid" },
  };
}

function jobSlugParameter() {
  return {
    name: "slug",
    in: "path",
    required: true,
    description: "Stable job slug.",
    schema: {
      type: "string",
      minLength: 1,
      maxLength: 240,
      pattern: "^[a-z0-9]+(?:[-_][a-z0-9]+)*$",
    },
  };
}

function apiTokenIdParameter() {
  return {
    name: "id",
    in: "path",
    required: true,
    description: "API credential or OAuth connection identifier.",
    schema: { type: "string", format: "uuid" },
  };
}

function stringEnum(values: readonly string[]): JsonSchema {
  return { type: "string", enum: [...values] };
}

function nullableUuid(): JsonSchema {
  return { oneOf: [{ type: "string", format: "uuid" }, { type: "null" }] };
}

function nullableDateTime(): JsonSchema {
  return { oneOf: [{ type: "string", format: "date-time" }, { type: "null" }] };
}

function nullableUri(description: string): JsonSchema {
  return {
    description,
    oneOf: [{ type: "string", format: "uri" }, { type: "null" }],
  };
}

function optionalDateInput(): JsonSchema {
  return {
    oneOf: [{ type: "string", format: "date" }, { type: "string", const: "" }],
  };
}

function optionalDateResponse(): JsonSchema {
  return { oneOf: [{ type: "string", format: "date" }, { type: "string", const: "" }] };
}

function optionalUriInput(): JsonSchema {
  return {
    oneOf: [
      { type: "string", format: "uri", maxLength: 2048, pattern: "^https?://" },
      { type: "string", const: "" },
    ],
  };
}

function optionalUriResponse(): JsonSchema {
  return {
    oneOf: [
      { type: "string", format: "uri", maxLength: 2048, pattern: "^https?://" },
      { type: "string", const: "" },
    ],
  };
}
