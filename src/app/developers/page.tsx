import type { Metadata } from "next";
import Link from "next/link";

import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "IS Jobs API, MCP, WebMCP & developer guide",
  description:
    "Developer resources for the IS Jobs REST API, OpenAPI contract, MCP and WebMCP tools, authentication, errors, and version lifecycle.",
  alternates: { canonical: "/developers" },
};

const interfaces = [
  {
    name: "REST API",
    address: "https://isjobs.xyz/api/v1/jobs",
    description:
      "Search and read published academic Information Systems jobs without authentication. Scoped bearer tokens enable submissions, corrections, and private tracker operations.",
  },
  {
    name: "OpenAPI 3.1",
    address: "https://isjobs.xyz/openapi.json",
    description:
      "The machine-readable source of truth for REST paths, schemas, OAuth scopes, error envelopes, and response status codes.",
  },
  {
    name: "MCP server",
    address: "https://isjobs.xyz/mcp",
    description:
      "A Streamable HTTP Model Context Protocol server for assistants that need job discovery, evidence-backed suggestions, submissions, or an authorized private tracker.",
  },
  {
    name: "WebMCP site tools",
    address: "Available on season and tracker-detail pages",
    description:
      "Page-bound tools let a compatible browser work with the visible job results or the signed-in tracker without installing a separate MCP connection.",
  },
] as const;

const listJobsExample = `curl --get 'https://isjobs.xyz/api/v1/jobs' \\
  --data-urlencode 'q=information systems' \\
  --data-urlencode 'region=North America' \\
  --data-urlencode 'research=r1' \\
  --data-urlencode 'limit=10' \\
  -H 'Accept: application/json'`;

const errorExample = `{
  "error": {
    "code": "not_found",
    "message": "Job not found.",
    "resolution": "Check the request URL and use the API index or OpenAPI document to find a supported endpoint."
  }
}`;

export default function DevelopersPage() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8"
    >
      <header className="border-b pb-7 sm:pb-9">
        <p className="text-sm font-medium text-primary">IS Jobs developer resources</p>
        <h1 className="mt-2 max-w-4xl text-3xl font-semibold tracking-normal sm:text-5xl">
          IS Jobs API, MCP, WebMCP &amp; developer guide
        </h1>
        <p className="mt-4 max-w-3xl text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
          Use the public REST API for portable HTTP integrations, the OpenAPI contract for generated
          clients and tool discovery, the MCP server for off-page integrations, or WebMCP site tools
          when an AI assistant is working with the page already open in its browser.
        </p>
        <div className="mt-5 grid gap-2 sm:flex sm:flex-wrap">
          <Button asChild><a href="/openapi.json">Open the IS Jobs API contract</a></Button>
          <Button asChild variant="outline"><a href="https://isjobs.xyz/api">Inspect the API index</a></Button>
          <Button asChild variant="ghost"><a href="/llms.txt">Read llms.txt</a></Button>
        </div>
      </header>

      <section className="py-8 sm:py-10">
        <h2 className="text-2xl font-semibold">Choose an interface</h2>
        <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {interfaces.map((item) => (
            <article key={item.name} className="rounded-md border bg-card p-4 sm:p-5">
              <h3 className="font-semibold">IS Jobs {item.name}</h3>
              <code className="mt-2 block break-all text-xs text-primary">{item.address}</code>
              <p className="mt-3 text-sm leading-6 text-muted-foreground">{item.description}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="site-tools" className="border-t py-8 sm:py-10">
        <h2 className="text-2xl font-semibold">Work with the open page through WebMCP</h2>
        <div className="mt-3 grid max-w-3xl gap-3 text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
          <p>
            In a compatible browser, an IS Jobs season page registers site tools that read exactly
            the visible result page and apply its filters and sorting. A signed-in user can also ask
            the browser agent to add one of those visible jobs to the private tracker. On a tracker
            detail page, a tool can update only the application already open. An optional private
            note replaces its saved notes and also records a new timeline event.
          </p>
          <p>
            These tools use the same page data, session, validation, ownership checks, and Server
            Actions as the human interface. Public page reads need no token; tracker actions require
            the existing signed-in session. Use the MCP server instead when an integration must work
            without an open IS Jobs page or needs OAuth-scoped operations.
          </p>
        </div>
        <ul className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
          <li><code>read_current_job_results</code> — read the visible season results.</li>
          <li><code>apply_current_job_filters</code> — update the visible filters and sort.</li>
          <li><code>ensure_visible_job_in_tracker</code> — save a visible job without duplicates.</li>
          <li><code>update_current_tracker_application</code> — update the open private application.</li>
        </ul>
        <Button asChild variant="outline" className="mt-5">
          <a href="https://learn.chatgpt.com/docs/webmcp">Read the official WebMCP documentation</a>
        </Button>
      </section>

      <section className="border-t py-8 sm:py-10">
        <h2 className="text-2xl font-semibold">Start with a public read</h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
          Published job reads require no account, API key, sales contact, or trial. Query the versioned
          endpoint directly, then follow each result’s canonical IS Jobs permalink or original employer
          URL. Public records are production data, so clients should treat them as read-only unless they
          intentionally call a documented write operation.
        </p>
        <pre className="mt-4 overflow-x-auto rounded-md border bg-muted/40 p-4 text-xs leading-6"><code>{listJobsExample}</code></pre>
      </section>

      <section className="border-t py-8 sm:py-10">
        <h2 className="text-2xl font-semibold">Authentication and agent onboarding</h2>
        <div className="mt-3 grid max-w-3xl gap-3 text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
          <p>
            Accounts are free and self-service. Sign in, open API access settings, and create a personal
            bearer token with only the scopes the integration needs. OAuth clients can use authorization
            code with PKCE, dynamic client registration, protected-resource metadata, refresh rotation,
            and revocation. MCP clients discover the same OAuth flow from the server metadata.
          </p>
          <p>
            Use REST for deterministic list, record, and tracker calls. Use MCP when an assistant benefits
            from tool descriptions and an interactive consent screen. Choose <code>jobs:suggest</code> for
            evidence-backed corrections that require human review; it grants less authority than direct
            editing. IS Jobs does not currently offer a separate write sandbox, so integrations should use
            public reads while developing and avoid mutation tools until their production intent is clear.
          </p>
        </div>
        <Button asChild variant="outline" className="mt-5">
          <Link href="/dashboard/settings#api-access">Open self-service API access</Link>
        </Button>
      </section>

      <section className="border-t py-8 sm:py-10">
        <h2 className="text-2xl font-semibold">Structured errors and recovery</h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
          REST failures use a JSON envelope with a stable machine code, a human-readable message, and a
          resolution hint. Validation failures may add field details, and unexpected failures add a request
          ID that can be shared without exposing server internals. Unknown <code>/api</code> paths also use
          this envelope instead of returning an HTML page.
        </p>
        <pre className="mt-4 overflow-x-auto rounded-md border bg-muted/40 p-4 text-xs leading-6"><code>{errorExample}</code></pre>
      </section>

      <section id="versioning" className="scroll-mt-6 border-t py-8 sm:py-10">
        <h2 className="text-2xl font-semibold">Versioning and deprecation policy</h2>
        <div className="mt-3 grid max-w-3xl gap-3 text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
          <p>
            Stable REST operations are versioned in the URL under <code>/api/v1</code>. Compatible additions,
            such as optional response fields or new endpoints, may ship within v1. A breaking request or
            response change will use a new major path so existing clients can continue calling v1.
          </p>
          <p>
            If a stable version is deprecated, IS Jobs will publish a migration guide and keep the version
            available for at least six months. Affected responses will use the standardized
            <code> Deprecation</code> header and a <code>rel=&quot;deprecation&quot;</code> link. When a shutdown date is
            known, they will also include a <code>Sunset</code> header. The OpenAPI description and this page
            will identify the replacement. No v1 REST operation is currently deprecated.
          </p>
        </div>
      </section>

      <section className="border-t pt-8 sm:pt-10">
        <h2 className="text-2xl font-semibold">Related IS Jobs documentation</h2>
        <ul className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
          <li><a className="font-medium text-primary hover:underline" href="/openapi.json">OpenAPI 3.1 contract</a></li>
          <li><a className="font-medium text-primary hover:underline" href="#site-tools">WebMCP site tools</a></li>
          <li><Link className="font-medium text-primary hover:underline" href="/docs#mcp-api-setup">MCP and API setup guide</Link></li>
          <li><a className="font-medium text-primary hover:underline" href="/.well-known/oauth-authorization-server">OAuth authorization-server metadata</a></li>
          <li><a className="font-medium text-primary hover:underline" href="/.well-known/oauth-protected-resource/api/v1">OAuth protected-resource metadata</a></li>
        </ul>
      </section>
    </main>
  );
}
