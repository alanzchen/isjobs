import { apiJson } from "@/lib/api-request";
import { getAppUrl } from "@/lib/app-url";
import { apiScopes } from "@/lib/domain";

export function protectedResourceResponse(path: "/mcp" | "/api/v1") {
  const origin = getAppUrl();
  return apiJson({
    resource: `${origin}${path}`,
    authorization_servers: [origin],
    bearer_methods_supported: ["header"],
    scopes_supported: apiScopes,
    resource_documentation: `${origin}/openapi.json`,
  });
}
