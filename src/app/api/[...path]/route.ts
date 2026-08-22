import { apiCorsPreflight, validateApiOrigin, withApiCors } from "@/lib/api-cors";
import { apiErrorResponse, notFoundError } from "@/lib/api-errors";

export function GET(request: Request): Response {
  return unknownApiEndpoint(request);
}

export function POST(request: Request): Response {
  return unknownApiEndpoint(request);
}

export function PUT(request: Request): Response {
  return unknownApiEndpoint(request);
}

export function PATCH(request: Request): Response {
  return unknownApiEndpoint(request);
}

export function DELETE(request: Request): Response {
  return unknownApiEndpoint(request);
}

export function OPTIONS(request: Request): Response {
  const originFailure = validateApiOrigin(request);
  if (originFailure) return originFailure;
  return apiCorsPreflight(request, "GET, POST, PUT, PATCH, DELETE, OPTIONS");
}

function unknownApiEndpoint(request: Request): Response {
  const originFailure = validateApiOrigin(request);
  if (originFailure) return originFailure;
  return withApiCors(
    request,
    apiErrorResponse(notFoundError("API endpoint")),
  );
}
