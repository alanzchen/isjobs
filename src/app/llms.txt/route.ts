import { llmsText } from "@/lib/agent-content";

export function GET(): Response {
  return new Response(llmsText, {
    headers: {
      "cache-control": "public, s-maxage=300, stale-while-revalidate=3600",
      "content-type": "text/markdown; charset=utf-8",
    },
  });
}
