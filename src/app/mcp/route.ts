import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { NextResponse } from "next/server";

import { assertApiScope, authenticateApiRequest } from "@/lib/api-auth";
import { ApiError, apiErrorResponse } from "@/lib/api-errors";
import { getAllowedMcpOrigins } from "@/lib/app-url";
import { createMcpServer, requiredScopeForMcpTool } from "@/lib/mcp/server";

export const dynamic = "force-dynamic";
const maximumMcpBodyBytes = 256 * 1024;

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
    await assertRequestedToolScopes(request, principal);
    const transport = new WebStandardStreamableHTTPServerTransport({
      enableJsonResponse: true,
      sessionIdGenerator: undefined,
    });
    const server = createMcpServer(principal);
    await server.connect(transport);
    return withCors(request, await transport.handleRequest(request));
  } catch (error) {
    return withCors(request, apiErrorResponse(error, { resource: "mcp" }));
  }
}

async function assertRequestedToolScopes(
  request: Request,
  principal: Awaited<ReturnType<typeof authenticateApiRequest>>,
): Promise<void> {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > maximumMcpBodyBytes) {
    throw new ApiError(413, "payload_too_large", "The MCP request body is too large.");
  }

  let text: string;
  try {
    text = await request.clone().text();
  } catch {
    return;
  }
  if (Buffer.byteLength(text, "utf8") > maximumMcpBodyBytes) {
    throw new ApiError(413, "payload_too_large", "The MCP request body is too large.");
  }

  let payload: unknown;
  try {
    payload = JSON.parse(text) as unknown;
  } catch {
    return;
  }

  const messages = Array.isArray(payload) ? payload : [payload];
  for (const message of messages) {
    if (!isRecord(message) || message.method !== "tools/call" || !isRecord(message.params)) {
      continue;
    }
    const toolName = message.params.name;
    if (typeof toolName !== "string") {
      continue;
    }
    const scope = requiredScopeForMcpTool(toolName);
    if (scope) {
      assertApiScope(principal, scope);
    }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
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
        { error: { code: "method_not_allowed", message: "Use POST for stateless MCP requests." } },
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
    { error: { code: "invalid_origin", message: "Origin is not allowed." } },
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
