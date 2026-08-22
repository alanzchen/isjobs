import { getAgentMarkdown } from "@/lib/agent-content";

type RouteContext = { params: Promise<{ path?: string[] }> };

export async function GET(_request: Request, context: RouteContext): Promise<Response> {
  const { path = [] } = await context.params;
  const document = await getAgentMarkdown(`/${path.join("/")}`);
  const headers = new Headers({
    "cache-control": document.status === 404
      ? "public, max-age=60"
      : "public, s-maxage=300, stale-while-revalidate=3600",
    "content-location": document.canonicalPath,
    "content-type": "text/markdown; charset=utf-8",
    link: "</llms.txt>; rel=\"describedby\"; type=\"text/markdown\"",
    vary: "Accept",
  });
  return new Response(document.body, { status: document.status, headers });
}
