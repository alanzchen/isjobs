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

vi.mock("@/lib/app-url", () => ({
  getAppUrl: () => "https://jobs.example.test",
}));

type OpenApiOperation = {
  operationId: string;
  security?: Array<Record<string, string[]>>;
  requestBody?: unknown;
  responses: Record<string, unknown>;
};

const expectedPaths = [
  "/api/v1/jobs",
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
    expect(document.info).toMatchObject({ title: "IS Jobs API", version: "1.0.0" });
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
      "listJobs",
      "submitJob",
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

  it("assigns the required OAuth scopes while allowing personal bearer tokens", () => {
    const paths = getOpenApiDocument().paths as unknown as Record<string, Record<string, OpenApiOperation>>;

    expect(paths["/api/v1/jobs"].get.security).toEqual([]);
    expect(paths["/api/v1/jobs"].post.security).toEqual([
      { oauth2: ["jobs:write"] },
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
          required: ["code", "message"],
        },
      },
    });
  });

  it("documents JSON parsing, payload size, media type, duplicate-job, and MCP negotiation errors", () => {
    const paths = getOpenApiDocument().paths as unknown as Record<string, Record<string, OpenApiOperation>>;

    for (const [path, method] of [
      ["/api/v1/jobs", "post"],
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

    expect(paths["/api/v1/jobs"].post.responses["409"]).toEqual({
      $ref: "#/components/responses/DuplicateJob",
    });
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
    expect(schemas.JobStatus.enum).toEqual([...jobStatuses]);
    expect(schemas.ApplicationStatus.enum).toEqual([...applicationStatuses]);
    expect(schemas.ApplicationPriority.enum).toEqual([...applicationPriorities]);
    expect(schemas.ApiScope.enum).toEqual(Object.keys(apiScopes));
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
