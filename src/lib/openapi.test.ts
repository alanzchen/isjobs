import { describe, expect, it, vi } from "vitest";

import {
  applicationPriorities,
  applicationStatuses,
  jobStatuses,
  jobTypes,
  regions,
  tenureTracks,
} from "@/lib/domain";
import { apiScopes, getOpenApiDocument } from "@/lib/openapi";
import { publicJobEditFields } from "@/lib/public-records";
import { universityResearchFilters } from "@/lib/university-records";

vi.mock("@/lib/app-url", () => ({
  getAppUrl: () => "https://jobs.example.test",
}));

type OpenApiOperation = {
  operationId: string;
  description?: string;
  security?: Array<Record<string, string[]>>;
  requestBody?: unknown;
  responses: Record<string, unknown>;
};

const expectedPaths = [
  "/api",
  "/api/v1/jobs",
  "/api/v1/jobs/{slug}",
  "/api/v1/jobs/{slug}/suggestions",
  "/api/v1/tracker/applications",
  "/api/v1/tracker/applications/{id}",
  "/api/v1/tracker/applications/{id}/events",
  "/api/v1/tokens",
  "/api/v1/tokens/{id}",
  "/oauth/authorize",
  "/oauth/token",
  "/oauth/revoke",
  "/oauth/register",
  "/mcp",
];

describe("OpenAPI document", () => {
  it("publishes an OpenAPI 3.1 document for the configured application origin", () => {
    const document = getOpenApiDocument();

    expect(document.openapi).toBe("3.1.0");
    expect(document.jsonSchemaDialect).toBe("https://json-schema.org/draft/2020-12/schema");
    expect(document.servers).toEqual([{ url: "https://jobs.example.test", description: "IS Jobs" }]);
    expect(document.info).toMatchObject({ title: "IS Jobs API", version: "1.11.0" });
    expect(document.externalDocs).toEqual({
      description: "IS Jobs API, MCP, authentication, errors, and version lifecycle guide",
      url: "https://jobs.example.test/developers",
    });
  });

  it("declares OAuth authorization-code and opaque bearer authentication", () => {
    const securitySchemes = getOpenApiDocument().components.securitySchemes;

    expect(securitySchemes.oauth2).toMatchObject({
      type: "oauth2",
      flows: {
        authorizationCode: {
          authorizationUrl: "/oauth/authorize",
          tokenUrl: "/oauth/token",
          refreshUrl: "/oauth/token",
          scopes: apiScopes,
        },
      },
    });
    expect(securitySchemes.bearerToken).toMatchObject({
      type: "http",
      scheme: "bearer",
      bearerFormat: "Opaque",
    });
  });

  it("exposes the complete contracted path set with unique operation identifiers", () => {
    const document = getOpenApiDocument();
    const paths = document.paths as unknown as Record<string, Record<string, unknown>>;

    expect(Object.keys(paths)).toEqual(expectedPaths);

    const operationIds = operations(paths).map((operation) => operation.operationId);
    expect(operationIds).toEqual([
      "getApiIndex",
      "listJobs",
      "submitJob",
      "getJob",
      "updateJob",
      "unpublishJob",
      "suggestJobEdits",
      "listTrackerApplications",
      "createTrackerApplication",
      "getTrackerApplication",
      "updateTrackerApplication",
      "deleteTrackerApplication",
      "listTrackerApplicationEvents",
      "createTrackerApplicationEvent",
      "listApiTokens",
      "createApiToken",
      "deleteApiToken",
      "authorizeOAuthClient",
      "exchangeOAuthToken",
      "revokeOAuthToken",
      "registerOAuthClient",
      "handleMcpRequest",
    ]);
    expect(new Set(operationIds).size).toBe(operationIds.length);
  });

  it("documents the discoverable API index and actionable JSON errors", () => {
    const document = getOpenApiDocument();
    const paths = document.paths as unknown as Record<
      string,
      Record<string, OpenApiOperation>
    >;
    const errorSchema = document.components.schemas.ErrorResponse as unknown as {
      properties: { error: { required: string[]; properties: Record<string, unknown> } };
    };

    expect(paths["/api"].get).toMatchObject({
      operationId: "getApiIndex",
      security: [],
      responses: {
        "200": {
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/ApiIndex" },
            },
          },
        },
      },
    });
    expect(errorSchema.properties.error.required).toContain("resolution");
    expect(errorSchema.properties.error.properties).toHaveProperty("resolution");
  });

  it("assigns the required OAuth scopes while allowing personal bearer tokens", () => {
    const paths = getOpenApiDocument().paths as unknown as Record<string, Record<string, OpenApiOperation>>;

    expect(paths["/api/v1/jobs"].get.security).toEqual([]);
    expect(paths["/api/v1/jobs/{slug}"].get.security).toEqual([]);
    expect(paths["/api/v1/jobs/{slug}"].patch.security).toEqual([
      { oauth2: ["jobs:edit"] },
      { bearerToken: [] },
    ]);
    expect(paths["/api/v1/jobs/{slug}"].delete.security).toEqual([
      { oauth2: ["jobs:edit"] },
      { bearerToken: [] },
    ]);
    expect(paths["/api/v1/jobs"].post.security).toEqual([
      { oauth2: ["jobs:write"] },
      { bearerToken: [] },
    ]);
    expect(paths["/api/v1/jobs/{slug}/suggestions"].post.security).toEqual([
      { oauth2: ["jobs:suggest"] },
      { bearerToken: [] },
    ]);
    expect(paths["/api/v1/tracker/applications"].get.security).toEqual([
      { oauth2: ["tracker:read"] },
      { bearerToken: [] },
    ]);
    expect(paths["/api/v1/tracker/applications"].post.security).toEqual([
      { oauth2: ["tracker:write"] },
      { bearerToken: [] },
    ]);
    expect(paths["/api/v1/tracker/applications/{id}/events"].get.security).toEqual([
      { oauth2: ["tracker:read"] },
      { bearerToken: [] },
    ]);
    expect(paths["/api/v1/tracker/applications/{id}/events"].post.security).toEqual([
      { oauth2: ["tracker:write"] },
      { bearerToken: [] },
    ]);
  });

  it("documents immediate publication for authenticated job submissions", () => {
    const paths = getOpenApiDocument().paths as unknown as Record<
      string,
      Record<string, OpenApiOperation>
    >;

    expect(paths["/api/v1/jobs"].post.description).toContain("published immediately");
  });

  it("documents strict partial job updates with a dedicated edit permission", () => {
    const document = getOpenApiDocument();
    const paths = document.paths as unknown as Record<
      string,
      Record<string, OpenApiOperation>
    >;
    const operation = paths["/api/v1/jobs/{slug}"].patch;
    const schema = document.components.schemas.JobUpdateRequest as unknown as {
      type: string;
      additionalProperties: boolean;
      minProperties: number;
      required?: string[];
      properties: Record<string, unknown>;
    };

    expect(operation).toMatchObject({
      operationId: "updateJob",
      security: [{ oauth2: ["jobs:edit"] }, { bearerToken: [] }],
      requestBody: {
        required: true,
        content: {
          "application/json": {
            schema: { $ref: "#/components/schemas/JobUpdateRequest" },
          },
        },
      },
      responses: {
        "200": {
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/JobResponse" },
            },
          },
        },
        "400": { $ref: "#/components/responses/InvalidJson" },
        "401": { $ref: "#/components/responses/Unauthorized" },
        "403": { $ref: "#/components/responses/Forbidden" },
        "404": { $ref: "#/components/responses/NotFound" },
        "409": { $ref: "#/components/responses/DuplicateJob" },
        "413": { $ref: "#/components/responses/PayloadTooLarge" },
        "415": { $ref: "#/components/responses/UnsupportedJsonMediaType" },
        "422": { $ref: "#/components/responses/ValidationError" },
      },
    });
    expect(operation.description).toContain("job-management permission");
    expect(schema).toMatchObject({
      type: "object",
      additionalProperties: false,
      minProperties: 1,
      allOf: [{ not: { required: ["seasonId", "seasonSlug"] } }],
    });
    expect(schema.required).toBeUndefined();
    expect(Object.keys(schema.properties)).toEqual([
      "seasonId",
      "seasonSlug",
      "universityId",
      "positionName",
      "university",
      "schoolDepartment",
      "url",
      "applicationUrl",
      "type",
      "tenureTrack",
      "deadline",
      "deadlineIsPriority",
      "postedOn",
      "region",
    ]);
    for (const immutableField of [
      "id",
      "slug",
      "status",
      "source",
      "submittedBy",
      "submitterAnonymous",
      "approvedBy",
      "createdAt",
      "updatedAt",
    ]) {
      expect(schema.properties).not.toHaveProperty(immutableField);
    }
    expect(operation.description).toContain("canonical university determines");
    expect(operation.description).toContain("setting seasonSlug");
    expect(operation.description).toContain("own the submission");
    expect(schema.properties.seasonSlug).toMatchObject({
      pattern: "^\\d{4}$",
      description: expect.stringContaining("destination season"),
    });
    expect(schema.properties.universityId).toMatchObject({
      description: expect.stringContaining("directory name and region"),
    });
    expect(schema.properties.region).toMatchObject({
      description: expect.stringContaining("canonical region"),
    });
  });

  it("documents owner-or-moderator job unpublishing without hard deletion", () => {
    const paths = getOpenApiDocument().paths as unknown as Record<
      string,
      Record<string, OpenApiOperation>
    >;
    const operation = paths["/api/v1/jobs/{slug}"].delete;

    expect(operation).toMatchObject({
      operationId: "unpublishJob",
      security: [{ oauth2: ["jobs:edit"] }, { bearerToken: [] }],
      responses: {
        "204": { description: "Job unpublished and archived." },
        "401": { $ref: "#/components/responses/Unauthorized" },
        "403": { $ref: "#/components/responses/Forbidden" },
        "404": { $ref: "#/components/responses/NotFound" },
        "422": { $ref: "#/components/responses/ValidationError" },
      },
    });
    expect(operation.description).toContain("archiving");
    expect(operation.description).toContain("own the submission");
    expect(operation.description).toContain("moderator authority");
  });

  it("documents strict evidence-backed suggestions without direct job mutation", () => {
    const document = getOpenApiDocument();
    const paths = document.paths as unknown as Record<
      string,
      Record<string, OpenApiOperation>
    >;
    const operation = paths["/api/v1/jobs/{slug}/suggestions"].post;
    const request = document.components.schemas
      .JobEditSuggestionRequest as unknown as {
      type: string;
      additionalProperties: boolean;
      required: string[];
      properties: Record<string, unknown>;
    };
    const changes = document.components.schemas.JobSuggestionChanges as unknown as {
      type: string;
      additionalProperties: boolean;
      minProperties: number;
      properties: Record<string, unknown>;
    };
    const evidence = document.components.schemas.JobSuggestionEvidence as unknown as {
      additionalProperties: boolean;
      required: string[];
      properties: Record<string, unknown>;
    };
    const receipt = document.components.schemas
      .JobEditSuggestionReceipt as unknown as {
      additionalProperties: boolean;
      required: string[];
      properties: Record<string, unknown>;
    };

    expect(operation).toMatchObject({
      operationId: "suggestJobEdits",
      security: [{ oauth2: ["jobs:suggest"] }, { bearerToken: [] }],
      requestBody: {
        required: true,
        content: {
          "application/json": {
            schema: { $ref: "#/components/schemas/JobEditSuggestionRequest" },
          },
        },
      },
      responses: {
        "201": {
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/JobEditSuggestionResponse" },
            },
          },
        },
        "400": { $ref: "#/components/responses/InvalidJson" },
        "401": { $ref: "#/components/responses/Unauthorized" },
        "403": { $ref: "#/components/responses/Forbidden" },
        "404": { $ref: "#/components/responses/NotFound" },
        "409": { $ref: "#/components/responses/SuggestionConflict" },
        "413": { $ref: "#/components/responses/PayloadTooLarge" },
        "415": { $ref: "#/components/responses/UnsupportedJsonMediaType" },
        "422": { $ref: "#/components/responses/SuggestionValidationError" },
        "429": { $ref: "#/components/responses/RateLimited" },
      },
    });
    expect(operation.description).toContain("human moderator review");
    expect(operation.description).toContain("does not change the published job");
    expect(request).toMatchObject({
      type: "object",
      additionalProperties: false,
      required: ["changes", "rationale", "evidence"],
      properties: {
        changes: { $ref: "#/components/schemas/JobSuggestionChanges" },
        rationale: { type: "string", minLength: 1, maxLength: 2000 },
        evidence: { type: "array", minItems: 1, maxItems: 5 },
        confidence: { type: "number", minimum: 0, maximum: 1 },
        externalId: { type: "string", minLength: 1, maxLength: 200 },
      },
    });
    expect(changes).toMatchObject({
      type: "object",
      additionalProperties: false,
      minProperties: 1,
    });
    expect(Object.keys(changes.properties)).toEqual([...publicJobEditFields]);
    for (const internalField of [
      "seasonId",
      "universityId",
      "jobId",
      "slug",
      "status",
      "submittedBy",
      "approvedBy",
    ]) {
      expect(changes.properties).not.toHaveProperty(internalField);
    }
    expect(evidence).toMatchObject({
      additionalProperties: false,
      required: ["url", "title"],
      properties: {
        url: { type: "string", format: "uri", pattern: "^https?://" },
        title: { type: "string", minLength: 1, maxLength: 160 },
        quote: { type: "string", maxLength: 500, default: "" },
      },
    });
    expect(receipt).toMatchObject({
      additionalProperties: false,
      required: ["id", "jobSlug", "status", "submittedAt", "permalink"],
      properties: {
        status: { type: "string", const: "pending" },
        permalink: { type: "string", format: "uri" },
      },
    });
    expect(receipt.properties).not.toHaveProperty("baseValues");
    expect(receipt.properties).not.toHaveProperty("reviewNote");
    expect(receipt.properties).not.toHaveProperty("sourceLabel");
  });

  it("documents opt-in private tracker collection pagination", () => {
    const paths = getOpenApiDocument().paths as unknown as Record<
      string,
      Record<string, OpenApiOperation & { parameters?: Array<Record<string, unknown>> }>
    >;

    for (const path of [
      "/api/v1/tracker/applications",
      "/api/v1/tracker/applications/{id}/events",
    ]) {
      const parameters = paths[path].get.parameters ?? [];
      expect(parameters).toContainEqual(
        expect.objectContaining({
          name: "limit",
          required: false,
          schema: expect.objectContaining({ maximum: 200 }),
        }),
      );
      expect(parameters).toContainEqual(
        expect.objectContaining({
          name: "offset",
          required: false,
          schema: expect.objectContaining({ maximum: 10000 }),
        }),
      );
      const limit = parameters.find((parameter) => parameter.name === "limit");
      const offset = parameters.find((parameter) => parameter.name === "offset");
      expect(limit?.schema).not.toHaveProperty("default");
      expect(offset?.schema).not.toHaveProperty("default");
    }

    for (const schemaName of ["ApplicationListResponse", "ApplicationEventListResponse"] as const) {
      const schema = getOpenApiDocument().components.schemas[schemaName] as {
        required: string[];
        properties: Record<string, unknown>;
      };
      expect(schema.required).not.toEqual(expect.arrayContaining(["limit", "offset"]));
      expect(schema.properties).toEqual(
        expect.objectContaining({ limit: expect.any(Object), offset: expect.any(Object) }),
      );
    }
  });

  it("documents canonical per-season tracker reads, creates, and responses", () => {
    const document = getOpenApiDocument();
    const collection = document.paths["/api/v1/tracker/applications"];
    const seasonParameter = collection.get.parameters.find(
      (parameter) => parameter.name === "season",
    );
    const application = document.components.schemas.Application as unknown as {
      required: string[];
      properties: Record<string, unknown>;
    };
    const createRequest = document.components.schemas.ApplicationCreateRequest as unknown as {
      oneOf: Array<Record<string, unknown>>;
      properties: Record<string, unknown>;
    };

    expect(seasonParameter).toMatchObject({
      in: "query",
      required: false,
      schema: {
        type: "string",
        minLength: 4,
        maxLength: 4,
        pattern: "^\\d{4}$",
      },
    });
    expect(collection.get.parameters).not.toContainEqual(
      expect.objectContaining({ name: "seasonSlug" }),
    );
    expect(collection.get.description).toContain("per-season tracker");
    expect(collection.post.description).toContain("default to the current season");
    expect(application.required).toEqual(
      expect.arrayContaining(["seasonSlug", "seasonName"]),
    );
    expect(application.properties.seasonSlug).toMatchObject({
      type: "string",
      pattern: "^\\d{4}$",
    });
    expect(application.properties.seasonName).toMatchObject({ type: "string" });
    expect(createRequest.properties.seasonSlug).toMatchObject({
      type: "string",
      pattern: "^\\d{4}$",
      description: expect.stringContaining("external"),
    });
    expect(createRequest.oneOf[0]).toMatchObject({
      required: ["jobId"],
      not: {
        anyOf: expect.arrayContaining([{ required: ["seasonSlug"] }]),
      },
    });
  });

  it("documents stable authentication, authorization, ownership, and validation errors", () => {
    const paths = getOpenApiDocument().paths as unknown as Record<string, Record<string, OpenApiOperation>>;
    const securedOperations = operations(paths).filter(
      (operation) => operation.security && operation.security.length > 0,
    );

    for (const operation of securedOperations) {
      expect(operation.responses, operation.operationId).toHaveProperty("401");
      expect(operation.responses, operation.operationId).toHaveProperty("403");
      expect(operation.responses, operation.operationId).toHaveProperty("422");
    }

    for (const [path, method] of [
      ["/api/v1/jobs/{slug}", "get"],
      ["/api/v1/jobs/{slug}", "patch"],
      ["/api/v1/jobs/{slug}/suggestions", "post"],
      ["/api/v1/jobs", "post"],
      ["/api/v1/tracker/applications", "post"],
      ["/api/v1/tracker/applications/{id}", "get"],
      ["/api/v1/tracker/applications/{id}", "patch"],
      ["/api/v1/tracker/applications/{id}", "delete"],
      ["/api/v1/tracker/applications/{id}/events", "get"],
      ["/api/v1/tracker/applications/{id}/events", "post"],
      ["/api/v1/tokens/{id}", "delete"],
    ] as const) {
      expect(paths[path][method].responses, `${method.toUpperCase()} ${path}`).toHaveProperty("404");
    }

    expect(getOpenApiDocument().components.schemas.ErrorResponse).toMatchObject({
      type: "object",
      required: ["error"],
      properties: {
        error: {
          required: ["code", "message", "resolution"],
        },
      },
    });
  });

  it("documents JSON parsing, payload size, media type, duplicate-job, and MCP negotiation errors", () => {
    const paths = getOpenApiDocument().paths as unknown as Record<string, Record<string, OpenApiOperation>>;

    for (const [path, method] of [
      ["/api/v1/jobs", "post"],
      ["/api/v1/jobs/{slug}", "patch"],
      ["/api/v1/jobs/{slug}/suggestions", "post"],
      ["/api/v1/tracker/applications", "post"],
      ["/api/v1/tracker/applications/{id}", "patch"],
      ["/api/v1/tracker/applications/{id}/events", "post"],
      ["/api/v1/tokens", "post"],
    ] as const) {
      expect(paths[path][method].responses, `${method.toUpperCase()} ${path}`).toMatchObject({
        "400": { $ref: "#/components/responses/InvalidJson" },
        "413": { $ref: "#/components/responses/PayloadTooLarge" },
        "415": { $ref: "#/components/responses/UnsupportedJsonMediaType" },
      });
    }

    for (const [path, method] of [
      ["/api/v1/jobs", "post"],
      ["/api/v1/jobs/{slug}", "patch"],
    ] as const) {
      expect(paths[path][method].responses["409"]).toEqual({
        $ref: "#/components/responses/DuplicateJob",
      });
    }
    expect(paths["/mcp"].post.responses).toMatchObject({
      "400": expect.any(Object),
      "406": expect.any(Object),
      "415": expect.any(Object),
    });

    const schemas = getOpenApiDocument().components.schemas;
    expect(schemas.DuplicateJobErrorResponse).toMatchObject({
      properties: {
        error: { properties: { code: { const: "duplicate_job" } } },
      },
    });
    expect(schemas.SuggestionConflictErrorResponse).toMatchObject({
      properties: {
        error: {
          properties: {
            code: {
              enum: ["duplicate_suggestion", "idempotency_conflict"],
            },
          },
        },
      },
    });
    expect(schemas.SuggestionValidationErrorResponse).toMatchObject({
      properties: {
        error: {
          properties: {
            code: {
              enum: ["validation_error", "suggestion_no_effect"],
            },
          },
        },
      },
    });
    expect(schemas.RateLimitedErrorResponse).toMatchObject({
      properties: {
        error: { properties: { code: { const: "rate_limited" } } },
      },
    });
  });

  it("matches OAuth and token metadata interoperability requirements", () => {
    const schemas = getOpenApiDocument().components.schemas;
    const tokenRequest = schemas.OAuthTokenRequest as unknown as {
      oneOf: Array<{ required: string[]; properties: Record<string, unknown> }>;
    };
    const registration = schemas.OAuthClientRegistrationRequest as unknown as {
      additionalProperties: boolean;
      properties: Record<string, unknown>;
    };
    const credential = schemas.ApiTokenCredential as unknown as {
      properties: Record<string, unknown>;
    };

    expect(tokenRequest.oneOf[0].required).not.toContain("redirect_uri");
    expect(tokenRequest.oneOf[0].properties).toHaveProperty("redirect_uri");
    expect(registration.additionalProperties).toBe(true);
    expect(registration.properties).toHaveProperty("scope");
    expect(credential.properties.tokenKind).toEqual({
      type: "string",
      enum: ["personal", "oauth_access"],
    });
    expect(credential.properties.oauthClientId).toMatchObject({
      oneOf: [{ type: "string" }, { type: "null" }],
    });
    expect(credential.properties.resource).toMatchObject({
      oneOf: [{ type: "string", format: "uri" }, { type: "null" }],
    });
  });

  it("keeps contract enums synchronized with domain validation", () => {
    const schemas = getOpenApiDocument().components.schemas;

    expect(schemas.JobType.enum).toEqual([...jobTypes]);
    expect(schemas.TenureTrack.enum).toEqual([...tenureTracks]);
    expect(schemas.Region.enum).toEqual([...regions]);
    expect(schemas.UniversityResearchFilter.enum).toEqual([...universityResearchFilters]);
    expect(schemas.JobStatus.enum).toEqual([...jobStatuses]);
    expect(schemas.ApplicationStatus.enum).toEqual([...applicationStatuses]);
    expect(schemas.ApplicationPriority.enum).toEqual([...applicationPriorities]);
    expect(schemas.ApiScope.enum).toEqual(Object.keys(apiScopes));
  });

  it("documents stable navigation links for jobs, tracker applications, and events", () => {
    const schemas = getOpenApiDocument().components.schemas;
    const job = schemas.Job as unknown as {
      required: string[];
      properties: Record<string, unknown>;
    };
    const application = schemas.Application as unknown as {
      required: string[];
      properties: Record<string, unknown>;
    };
    const applicationJob = schemas.ApplicationJobSummary as unknown as {
      required: string[];
      properties: Record<string, unknown>;
    };
    const submittedJob = schemas.SubmittedJob as unknown as {
      allOf: Array<Record<string, unknown>>;
    };
    const event = schemas.ApplicationEvent as unknown as {
      required: string[];
      properties: Record<string, unknown>;
    };

    expect(job.required).toEqual(expect.arrayContaining(["permalink", "seasonPermalink"]));
    expect(job.properties.url).toMatchObject({
      type: "string",
      format: "uri",
      description: expect.stringContaining("Original employer posting"),
    });
    expect(job.properties.permalink).toMatchObject({
      oneOf: [{ type: "string", format: "uri" }, { type: "null" }],
    });
    expect(job.properties.seasonPermalink).toMatchObject({
      oneOf: [{ type: "string", format: "uri" }, { type: "null" }],
    });
    expect(job.required).not.toContain("submissionPermalink");
    expect(job.properties.submissionPermalink).toMatchObject({
      type: "string",
      format: "uri",
    });
    expect(submittedJob.allOf).toEqual([
      { $ref: "#/components/schemas/Job" },
      expect.objectContaining({ required: ["submissionPermalink"] }),
    ]);
    expect(schemas.JobSubmissionResponse).toMatchObject({
      properties: { job: { $ref: "#/components/schemas/SubmittedJob" } },
    });

    expect(application.required).toEqual(
      expect.arrayContaining(["permalink", "jobPermalink"]),
    );
    expect(application.properties.permalink).toMatchObject({ type: "string", format: "uri" });
    expect(application.properties.jobPermalink).toMatchObject({
      oneOf: [{ type: "string", format: "uri" }, { type: "null" }],
    });
    expect(applicationJob.required).toContain("status");
    expect(applicationJob.properties.status).toEqual({ $ref: "#/components/schemas/JobStatus" });

    expect(event.required).toContain("applicationPermalink");
    expect(event.properties.applicationPermalink).toMatchObject({
      type: "string",
      format: "uri",
    });
  });

  it("documents the best-known original posting date on job responses and submissions", () => {
    const schemas = getOpenApiDocument().components.schemas;
    const job = schemas.Job as unknown as {
      required: string[];
      properties: Record<string, unknown>;
    };
    const submission = schemas.JobSubmissionRequest as unknown as {
      required: string[];
      properties: Record<string, unknown>;
    };

    expect(job.required).toContain("postedOn");
    expect(job.properties.postedOn).toMatchObject({
      description: expect.stringContaining("originally posted"),
      oneOf: [{ type: "string", format: "date" }, { type: "string", const: "" }],
    });
    expect(submission.required).not.toContain("postedOn");
    expect(submission.properties.postedOn).toMatchObject({
      description: expect.stringContaining("if known"),
      oneOf: [{ type: "string", format: "date" }, { type: "string", const: "" }],
    });
  });

  it("documents priority deadline policy across reads, writes, and edit history", () => {
    const schemas = getOpenApiDocument().components.schemas;
    const job = schemas.Job as unknown as {
      required: string[];
      properties: Record<string, unknown>;
    };
    const submission = schemas.JobSubmissionRequest as unknown as {
      required: string[];
      properties: Record<string, unknown>;
    };
    const update = schemas.JobUpdateRequest as unknown as {
      required?: string[];
      properties: Record<string, unknown>;
    };
    const editValue = schemas.JobEditValue as unknown as {
      oneOf: Array<Record<string, unknown>>;
    };

    expect(job.required).toContain("deadlineIsPriority");
    expect(job.properties.deadlineIsPriority).toMatchObject({
      type: "boolean",
      description: expect.stringContaining("remain open"),
    });
    expect(submission.required).not.toContain("deadlineIsPriority");
    expect(submission.properties.deadlineIsPriority).toMatchObject({
      type: "boolean",
      default: false,
      description: expect.stringContaining("priority review date"),
    });
    expect(update.required).toBeUndefined();
    expect(update.properties.deadlineIsPriority).toMatchObject({
      type: "boolean",
      description: expect.stringContaining("remain open"),
    });
    expect(editValue.oneOf).toContainEqual({ type: "boolean" });
  });

  it("documents the original and optional application URLs across job contracts", () => {
    const schemas = getOpenApiDocument().components.schemas;
    const job = schemas.Job as unknown as {
      required: string[];
      properties: Record<string, unknown>;
    };
    const jobDetail = schemas.JobDetail as unknown as {
      required: string[];
      properties: Record<string, unknown>;
    };
    const submission = schemas.JobSubmissionRequest as unknown as {
      required: string[];
      properties: Record<string, unknown>;
    };
    const update = schemas.JobUpdateRequest as unknown as {
      required?: string[];
      properties: Record<string, unknown>;
    };
    const optionalApplicationUrl = {
      oneOf: [
        {
          type: "string",
          format: "uri",
          maxLength: 2048,
          pattern: "^https?://",
        },
        { type: "string", const: "" },
      ],
    };

    expect(job.required).toEqual(expect.arrayContaining(["url", "applicationUrl"]));
    expect(job.properties.url).toMatchObject({
      type: "string",
      format: "uri",
      description: expect.stringContaining("Original employer posting"),
    });
    expect(job.properties.applicationUrl).toMatchObject({
      ...optionalApplicationUrl,
      description: expect.stringContaining("Direct application URL"),
    });
    expect(jobDetail.required).toContain("applicationUrl");
    expect(jobDetail.properties.applicationUrl).toMatchObject(optionalApplicationUrl);

    expect(submission.required).toContain("url");
    expect(submission.required).not.toContain("applicationUrl");
    expect(submission.properties.applicationUrl).toMatchObject({
      ...optionalApplicationUrl,
      description: expect.stringContaining("empty string"),
    });

    expect(update.required).toBeUndefined();
    expect(update.properties.applicationUrl).toMatchObject({
      ...optionalApplicationUrl,
      description: expect.stringContaining("clear"),
    });
  });

  it("documents the public single-job read contract", () => {
    const paths = getOpenApiDocument().paths as unknown as Record<
      string,
      Record<string, OpenApiOperation | Array<Record<string, unknown>>>
    >;
    const jobPath = paths["/api/v1/jobs/{slug}"];
    const operation = jobPath.get as OpenApiOperation;

    expect(jobPath.parameters).toEqual([
      expect.objectContaining({
        name: "slug",
        in: "path",
        required: true,
        schema: {
          type: "string",
          minLength: 1,
          maxLength: 240,
          pattern: "^[a-z0-9]+(?:[-_][a-z0-9]+)*$",
        },
      }),
    ]);
    expect(operation).toMatchObject({
      operationId: "getJob",
      security: [],
      responses: {
        "200": {
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/JobResponse" },
            },
          },
        },
        "404": { $ref: "#/components/responses/NotFound" },
        "422": { $ref: "#/components/responses/ValidationError" },
      },
    });
    expect(getOpenApiDocument().components.schemas.JobResponse).toMatchObject({
      required: ["job"],
      properties: { job: { $ref: "#/components/schemas/JobDetail" } },
    });
    expect(getOpenApiDocument().components.schemas.JobDetail).toMatchObject({
      additionalProperties: false,
      required: expect.arrayContaining(["editHistory"]),
      properties: {
        editHistory: {
          type: "array",
          items: { $ref: "#/components/schemas/JobEdit" },
        },
      },
    });
    expect(getOpenApiDocument().components.schemas.Job.properties).not.toHaveProperty(
      "editHistory",
    );
  });

  it("documents offset pagination for published job search", () => {
    const operation = getOpenApiDocument().paths["/api/v1/jobs"].get;

    expect(operation.parameters).toContainEqual(
      expect.objectContaining({
        name: "offset",
        in: "query",
        schema: {
          type: "integer",
          minimum: 0,
          maximum: 10000,
          default: 0,
        },
      }),
    );
  });

  it("documents repeated Carnegie research filters and missing-data semantics", () => {
    const operation = getOpenApiDocument().paths["/api/v1/jobs"].get;
    const research = operation.parameters.find(
      (parameter) => parameter.name === "research",
    );

    expect(research).toMatchObject({
      in: "query",
      required: false,
      style: "form",
      explode: true,
      description: expect.stringContaining("unavailable"),
      schema: {
        type: "array",
        items: { $ref: "#/components/schemas/UniversityResearchFilter" },
      },
    });
    expect(research?.description).toContain("matched U.S. institutions");
    expect(research?.description).toContain("non-U.S. or unmatched schools");
  });

  it("documents the canonical four-digit season slug", () => {
    const document = getOpenApiDocument();
    const searchSeasonParameter = document.paths["/api/v1/jobs"].get.parameters.find(
      (parameter) => parameter.name === "season",
    );
    const job = document.components.schemas.Job as unknown as {
      properties: Record<string, unknown>;
    };

    expect(searchSeasonParameter?.schema).toMatchObject({
      type: "string",
      minLength: 4,
      maxLength: 4,
      pattern: "^\\d{4}$",
    });
    expect(job.properties.seasonSlug).toMatchObject({
      type: "string",
      pattern: "^\\d{4}$",
    });
  });

  it("documents MCP protocol negotiation and bounded legacy batches", () => {
    const operation = getOpenApiDocument().paths["/mcp"].post;
    const schemas = getOpenApiDocument().components.schemas;

    expect(operation.parameters).toContainEqual(
      expect.objectContaining({
        name: "MCP-Protocol-Version",
        in: "header",
        schema: expect.objectContaining({
          enum: expect.arrayContaining(["2025-11-25", "2025-06-18", "2025-03-26"]),
        }),
      }),
    );
    expect(operation.requestBody).toMatchObject({
      content: { "application/json": { schema: { $ref: "#/components/schemas/McpRequest" } } },
    });
    expect(operation.responses["200"]).toMatchObject({
      content: { "application/json": { schema: { $ref: "#/components/schemas/McpResponse" } } },
    });
    expect(schemas.McpRequest).toMatchObject({
      oneOf: [
        { $ref: "#/components/schemas/JsonRpcRequest" },
        expect.objectContaining({ type: "array", maxItems: 10 }),
      ],
    });
  });

  it("defines every referenced request and response schema", () => {
    const document = getOpenApiDocument();
    const serialized = JSON.parse(JSON.stringify(document)) as unknown;
    const references = collectReferences(serialized);
    const schemaNames = new Set(Object.keys(document.components.schemas));
    const responseNames = new Set(Object.keys(document.components.responses));

    expect(references.length).toBeGreaterThan(0);
    for (const reference of references) {
      if (reference.startsWith("#/components/schemas/")) {
        expect(schemaNames.has(reference.slice("#/components/schemas/".length)), reference).toBe(true);
      } else if (reference.startsWith("#/components/responses/")) {
        expect(responseNames.has(reference.slice("#/components/responses/".length)), reference).toBe(true);
      } else {
        throw new Error(`Unexpected OpenAPI reference: ${reference}`);
      }
    }
  });
});

function operations(paths: Record<string, Record<string, unknown>>): OpenApiOperation[] {
  return Object.values(paths).flatMap((pathItem) =>
    ["get", "post", "patch", "delete"]
      .map((method) => pathItem[method] as OpenApiOperation | undefined)
      .filter((operation): operation is OpenApiOperation => Boolean(operation)),
  );
}

function collectReferences(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap(collectReferences);
  }
  if (!value || typeof value !== "object") {
    return [];
  }

  return Object.entries(value).flatMap(([key, child]) =>
    key === "$ref" && typeof child === "string" ? [child] : collectReferences(child),
  );
}
