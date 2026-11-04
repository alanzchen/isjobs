import { llmsText } from "@/lib/agent-content";
import { publicReadCacheControl } from "@/lib/api-request";

export function GET(): Response {
  return new Response(llmsText, {
    headers: {
      "cache-control": publicReadCacheControl,
      "content-type": "text/markdown; charset=utf-8",
    },
  });
}
