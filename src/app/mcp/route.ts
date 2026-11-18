import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";

import { authenticateApiRequest } from "@/lib/api-auth";
import { ApiError, apiErrorResponse } from "@/lib/api-errors";
import { getAllowedMcpOrigins } from "@/lib/app-url";
import {
  createMcpServer,
  mcpJobSearchDefaultLimit,
  mcpJobSearchMaximumLimit,
} from "@/lib/mcp/server";
import { publicJobCacheTags } from "@/lib/public-cache-tags";
import { readRequestBody, RequestBodyTooLargeError } from "@/lib/request-body";

const maximumMcpBodyBytes = 256 * 1024;
const maximumLegacyMcpBatchMessages = 10;
const maximumLegacyMcpBatchSearchRows = mcpJobSearchMaximumLimit;
const resourceLinkProtocolVersions = new Set(["2025-06-18", "2025-11-25"]);

export async function POST(request: Request): Promise<Response> {
  return handleMcpPost(request);
}

export async function GET(request: Request): Promise<Response> {
  return authenticatedMethodNotAllowed(request);
}

export async function DELETE(request: Request): Promise<Response> {
  return authenticatedMethodNotAllowed(request);
}

export async function OPTIONS(request: Request): Promise<Response> {
  const originFailure = validateOrigin(request);
  if (originFailure) {
    return originFailure;
  }

  return withCors(
    request,
    new Response(null, {
      status: 204,
      headers: {
        allow: "POST, OPTIONS",
        "access-control-allow-methods": "POST, OPTIONS",
        "access-control-allow-headers": [
          "Accept",
          "Authorization",
          "Content-Type",
          "Last-Event-ID",
          "MCP-Protocol-Version",
          "MCP-Session-Id",
        ].join(", "),
        "access-control-expose-headers": "MCP-Protocol-Version, MCP-Session-Id, WWW-Authenticate",
        "access-control-max-age": "86400",
      },
    }),
  );
}

async function handleMcpPost(request: Request): Promise<Response> {
  const originFailure = validateOrigin(request);
  if (originFailure) {
    return originFailure;
  }

  try {
    const principal = await authenticateApiRequest(request);
    const body = await readMcpRequest(request);
    const transport = new WebStandardStreamableHTTPServerTransport({
      enableJsonResponse: true,
      sessionIdGenerator: undefined,
      maxRequestBodySize: maximumMcpBodyBytes,
    });
    const server = createMcpServer(principal, {
      includeResourceLinks: supportsMcpResourceLinks(request.headers.get("mcp-protocol-version")),
      onPublicJobsChanged: async (slugs) => {
        const cacheTags = publicJobCacheTags(slugs);
        for (const cacheTag of cacheTags) {
          revalidateTag(cacheTag, { expire: 0 });
        }
      },
    });
    await server.connect(transport);
    // The SDK owns protocol validation and parse-error responses. Valid JSON is
    // passed through its public parsedBody option, without a tee or second read.
    const transportRequest = body.invalidJsonText === undefined
      ? request
      : new Request(request, { body: body.invalidJsonText });
    const response = await transport.handleRequest(transportRequest, { parsedBody: body.parsedBody });
    return withCors(
      request,
      body.includesToolsList ? await withTopLevelToolSecuritySchemes(response) : response,
    );
  } catch (error) {
    return withCors(request, apiErrorResponse(error, { resource: "mcp" }));
  }
}

export function supportsMcpResourceLinks(protocolVersion: string | null): boolean {
  return protocolVersion !== null && resourceLinkProtocolVersions.has(protocolVersion);
}

async function readMcpRequest(request: Request): Promise<{
  parsedBody?: unknown;
  invalidJsonText?: string;
  includesToolsList: boolean;
}> {
  let text: string;
  try {
    text = await readRequestBody(request, maximumMcpBodyBytes);
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      throw new ApiError(413, "payload_too_large", "The MCP request body is too large.");
    }
    // An unreadable body receives the same SDK parse error as invalid JSON.
    return { invalidJsonText: "", includesToolsList: false };
  }

  let payload: unknown;
  try {
    payload = JSON.parse(text) as unknown;
  } catch {
    return { invalidJsonText: text, includesToolsList: false };
  }

  if (Array.isArray(payload)) {
    const protocolVersion = request.headers.get("mcp-protocol-version");
    if (supportsMcpResourceLinks(protocolVersion)) {
      throw new ApiError(
        400,
        "invalid_request",
        `JSON-RPC batching is not supported by MCP protocol ${protocolVersion}.`,
      );
    }
    if (payload.length > maximumLegacyMcpBatchMessages) {
      throw new ApiError(
        413,
        "payload_too_large",
        `Legacy MCP batches may contain at most ${maximumLegacyMcpBatchMessages} messages.`,
      );
    }
  }

  const messages = Array.isArray(payload) ? payload : [payload];
  let includesToolsList = false;
  let requestedSearchRows = 0;
  for (const message of messages) {
    if (isRecord(message) && message.method === "tools/list") {
      includesToolsList = true;
    }
    if (!isRecord(message) || message.method !== "tools/call" || !isRecord(message.params)) {
      continue;
    }
    const toolName = message.params.name;
    if (typeof toolName !== "string") {
      continue;
    }
    if (toolName === "search_jobs") {
      const args = isRecord(message.params.arguments) ? message.params.arguments : undefined;
      const requestedLimit = args?.limit;
      requestedSearchRows +=
        requestedLimit === undefined
          ? mcpJobSearchDefaultLimit
          : typeof requestedLimit === "number" &&
              Number.isInteger(requestedLimit) &&
              requestedLimit >= 1 &&
              requestedLimit <= mcpJobSearchMaximumLimit
            ? requestedLimit
            : 0;
      if (requestedSearchRows > maximumLegacyMcpBatchSearchRows) {
        throw new ApiError(
          413,
          "payload_too_large",
          `An MCP request may search at most ${maximumLegacyMcpBatchSearchRows} job rows in aggregate.`,
        );
      }
    }
  }
  return { parsedBody: payload, includesToolsList };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

// MCP SDK v1 keeps extension fields under _meta. Mirror the OAuth scheme onto
// the current top-level ChatGPT descriptor without reaching into SDK internals.
async function withTopLevelToolSecuritySchemes(response: Response): Promise<Response> {
  if (
    response.status !== 200 ||
    !response.body ||
    !response.headers.get("content-type")?.includes("application/json")
  ) {
    return response;
  }

  let payload: unknown;
  try {
    payload = await response.clone().json();
  } catch {
    return response;
  }

  let changed = false;
  const messages = Array.isArray(payload) ? payload : [payload];
  for (const message of messages) {
    if (!isRecord(message) || !isRecord(message.result) || !Array.isArray(message.result.tools)) {
      continue;
    }
    for (const tool of message.result.tools) {
      if (!isRecord(tool) || !isRecord(tool._meta)) {
        continue;
      }
      const securitySchemes = tool._meta.securitySchemes;
      if (!Array.isArray(securitySchemes)) {
        continue;
      }
      tool.securitySchemes = securitySchemes;
      changed = true;
    }
  }

  if (!changed) {
    return response;
  }

  const headers = new Headers(response.headers);
  headers.delete("content-length");
  return new Response(JSON.stringify(payload), {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function authenticatedMethodNotAllowed(request: Request): Promise<Response> {
  const originFailure = validateOrigin(request);
  if (originFailure) {
    return originFailure;
  }

  try {
    await authenticateApiRequest(request);
    return withCors(
      request,
      NextResponse.json(
        {
          error: {
            code: "method_not_allowed",
            message: "Use POST for stateless MCP requests.",
            resolution: "Send a JSON-RPC request with POST or use OPTIONS for CORS discovery.",
          },
        },
        { status: 405, headers: { allow: "POST, OPTIONS" } },
      ),
    );
  } catch (error) {
    return withCors(request, apiErrorResponse(error, { resource: "mcp" }));
  }
}

function validateOrigin(request: Request): Response | undefined {
  const origin = request.headers.get("origin");
  if (!origin || getAllowedMcpOrigins().has(origin)) {
    return undefined;
  }

  return NextResponse.json(
    {
      error: {
        code: "invalid_origin",
        message: "Origin is not allowed.",
        resolution:
          "Send the request without a browser Origin header or use an origin allowed by the service.",
      },
    },
    { status: 403, headers: { "cache-control": "no-store", vary: "Origin" } },
  );
}

function withCors(request: Request, response: Response): Response {
  const headers = new Headers(response.headers);
  const origin = request.headers.get("origin");
  if (origin) {
    headers.set("access-control-allow-origin", origin);
    headers.set(
      "access-control-expose-headers",
      "MCP-Protocol-Version, MCP-Session-Id, WWW-Authenticate",
    );
  }
  headers.set("cache-control", "no-store");
  headers.append("vary", "Origin");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
