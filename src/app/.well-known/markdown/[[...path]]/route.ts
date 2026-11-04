import { publicReadCacheControl } from "@/lib/api-request";
import { getAgentMarkdown } from "@/lib/agent-content";

type RouteContext = { params: Promise<{ path?: string[] }> };

export async function GET(_request: Request, context: RouteContext): Promise<Response> {
  const { path = [] } = await context.params;
  const document = await getAgentMarkdown(`/${path.join("/")}`);
  const headers = new Headers({
    "cache-control": publicReadCacheControl,
    "content-location": document.canonicalPath,
    "content-type": "text/markdown; charset=utf-8",
    link: "</llms.txt>; rel=\"describedby\"; type=\"text/markdown\"",
    vary: "Accept",
  });
  return new Response(document.body, { status: document.status, headers });
}
