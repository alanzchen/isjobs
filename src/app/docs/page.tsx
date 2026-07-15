import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Braces,
  KeyRound,
  ListChecks,
  LockKeyhole,
  Plug,
  ShieldCheck,
  Terminal,
  type LucideIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Documentation",
  description:
    "Learn how IS Jobs permissions, private trackers, MCP connections, and the REST API work.",
};

const pageSections = [
  { href: "#permissions", label: "Permissions" },
  { href: "#trackers", label: "Trackers" },
  { href: "#mcp-api-setup", label: "MCP & API setup" },
] as const;

const accountAccess = [
  {
    title: "Public",
    description: "Browse published jobs and submit a public opening without an account.",
  },
  {
    title: "Member",
    description: "Use the private tracker, manage your submissions, and create API credentials.",
  },
  {
    title: "Publishing",
    description:
      "Trusted submitters can publish authenticated submissions directly. Other authenticated submissions may require review.",
  },
  {
    title: "Moderation",
    description:
      "Moderators and admins can review all jobs; season grants cover assigned seasons. No role can view another user’s tracker.",
  },
] as const;

const scopes = [
  {
    scope: "jobs:read",
    title: "Read jobs",
    description:
      "Use the MCP search_jobs and get_job tools. Published REST job reads are public and do not require this scope.",
  },
  {
    scope: "jobs:write",
    title: "Submit jobs",
    description:
      "Submit a job through REST or MCP as your account. Publication and moderation policy still apply.",
  },
  {
    scope: "tracker:read",
    title: "Read tracker",
    description:
      "Read your applications and their timeline events. It never exposes another account’s records.",
  },
  {
    scope: "tracker:write",
    title: "Manage tracker",
    description:
      "Create, update, and delete your applications, and append events to their timelines.",
  },
] as const;

const trackerStages = [
  { title: "Watch", statuses: "Saved" },
  { title: "Prepare", statuses: "Preparing" },
  { title: "Submitted", statuses: "Applied · Screening" },
  { title: "Interview", statuses: "Interview · Campus visit · Offer" },
  { title: "Closed", statuses: "Accepted · Rejected · Withdrawn" },
] as const;

const credentialSteps = [
  {
    title: "Sign in",
    description: "API credentials belong to your account, so begin with an authenticated browser session.",
  },
  {
    title: "Name the connection",
    description: "Use a name that makes the app or device easy to recognize later.",
  },
  {
    title: "Choose scopes",
    description: "Select only the read and write permissions the integration actually needs.",
  },
  {
    title: "Save the secret",
    description: "A personal token is shown once. Store it securely, then revoke it when it is no longer needed.",
  },
] as const;

const mcpToolGroups = [
  {
    tools: "search_jobs · get_job",
    scope: "jobs:read",
    purpose: "Search and open published jobs",
  },
  {
    tools: "submit_job",
    scope: "jobs:write",
    purpose: "Submit a job as your account",
  },
  {
    tools: "list_tracker · get_tracker_application · list_tracker_events",
    scope: "tracker:read",
    purpose: "Read your private tracker and history",
  },
  {
    tools:
      "create_tracker_application · update_tracker_application · delete_tracker_application · add_tracker_event",
    scope: "tracker:write",
    purpose: "Manage your private tracker",
  },
] as const;

const apiRoutes = [
  {
    methods: "GET",
    path: "/api/v1/jobs · /api/v1/jobs/{slug}",
    access: "Public",
  },
  {
    methods: "POST",
    path: "/api/v1/jobs",
    access: "jobs:write",
  },
  {
    methods: "GET · POST",
    path: "/api/v1/tracker/applications",
    access: "tracker:read · tracker:write",
  },
  {
    methods: "GET · PATCH · DELETE",
    path: "/api/v1/tracker/applications/{id}",
    access: "tracker:read · tracker:write",
  },
  {
    methods: "GET · POST",
    path: "/api/v1/tracker/applications/{id}/events",
    access: "tracker:read · tracker:write",
  },
] as const;

const illustrativeMcpConfig = `{
  "url": "https://your-is-jobs-domain.example/mcp",
  "headers": {
    "Authorization": "Bearer <ISJOBS_TOKEN>"
  }
}`;

const mcpSmokeTest = `curl -X POST "$ISJOBS_BASE/mcp" \\
  -H "Authorization: Bearer $ISJOBS_TOKEN" \\
  -H 'Content-Type: application/json' \\
  -H 'Accept: application/json, text/event-stream' \\
  -H 'MCP-Protocol-Version: 2025-11-25' \\
  --data '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'`;

const apiQuickStart = `export ISJOBS_BASE='https://your-is-jobs-domain.example'
export ISJOBS_TOKEN='<one-time token>'

# Public job search
curl "$ISJOBS_BASE/api/v1/jobs?season=2026&q=security&limit=50"

# Your private tracker
curl "$ISJOBS_BASE/api/v1/tracker/applications" \\
  -H "Authorization: Bearer $ISJOBS_TOKEN"`;

export default function DocsPage() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8"
    >
      <section className="border-b pb-7 sm:pb-9">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-end">
          <div className="max-w-3xl">
            <p className="flex items-center gap-2 text-sm font-medium text-primary">
              <BookOpen className="h-4 w-4" aria-hidden="true" />
              Documentation
            </p>
            <h1 className="mt-3 text-3xl font-semibold tracking-normal sm:text-5xl">
              IS Jobs documentation
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-7 text-muted-foreground">
              Understand who can see what, keep your job search private, and connect tools to IS
              Jobs with only the access they need.
            </p>
            <div className="mt-5 grid gap-2 sm:flex sm:flex-wrap">
              <Button asChild className="w-full sm:w-auto">
                <Link href="/dashboard/settings/api">
                  Manage API access <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
              <Button asChild variant="outline" className="w-full sm:w-auto">
                <Link href="/dashboard/tracker">Open your tracker</Link>
              </Button>
            </div>
          </div>

          <div className="rounded-md border bg-card p-4 sm:p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Quick reference
            </p>
            <dl className="mt-3 divide-y text-sm">
              <QuickReference label="MCP endpoint" value="/mcp" />
              <QuickReference label="REST base" value="/api/v1" />
              <QuickReference label="Authentication" value="OAuth or personal token" />
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-muted-foreground">Contract</dt>
                <dd>
                  <Link href="/openapi.json" className="font-mono text-xs text-primary hover:underline">
                    /openapi.json
                  </Link>
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      <div className="grid gap-8 py-7 sm:py-9 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-10">
        <aside className="lg:sticky lg:top-5 lg:h-fit">
          <nav aria-label="On this page" className="rounded-md border bg-card p-3">
            <p className="px-2 pb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              On this page
            </p>
            <ul className="grid gap-1 sm:grid-cols-3 lg:grid-cols-1">
              {pageSections.map((section) => (
                <li key={section.href}>
                  <a
                    href={section.href}
                    className="flex min-h-9 items-center rounded-md px-2 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
                  >
                    {section.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </aside>

        <div className="min-w-0 divide-y">
          <section id="permissions" className="scroll-mt-6 pb-10 sm:pb-12">
            <SectionHeading
              icon={ShieldCheck}
              eyebrow="01 · Access model"
              title="Permissions"
              description="Account roles decide what you can do in IS Jobs. Integration scopes place a second, narrower boundary around what a token or OAuth connection can do."
            />

            <h3 className="mt-6 text-base font-semibold">Account access</h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {accountAccess.map((item) => (
                <article key={item.title} className="rounded-md border bg-card p-4">
                  <h4 className="text-sm font-semibold">{item.title}</h4>
                  <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{item.description}</p>
                </article>
              ))}
            </div>

            <div className="mt-8 flex items-start gap-3">
              <div className="rounded-md bg-primary/10 p-2 text-primary" aria-hidden="true">
                <KeyRound className="h-4 w-4" />
              </div>
              <div>
                <h3 className="font-semibold">Integration scopes</h3>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">
                  Scopes are independent. A write scope does not include its matching read scope,
                  and a token never promotes the role of the account that created it.
                </p>
              </div>
            </div>
            <dl className="mt-4 grid gap-3 md:grid-cols-2">
              {scopes.map((item) => (
                <div key={item.scope} className="rounded-md border bg-card p-4">
                  <dt className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{item.title}</span>
                    <code className="rounded bg-primary/10 px-2 py-1 text-xs text-primary">
                      {item.scope}
                    </code>
                  </dt>
                  <dd className="mt-2 text-sm leading-6 text-muted-foreground">
                    {item.description}
                  </dd>
                </div>
              ))}
            </dl>

            <div className="mt-4 rounded-md border border-primary/20 bg-primary/5 p-4 text-sm leading-6">
              Start with the smallest scope set. Personal tokens are shown once, stored only as a
              hash, expire after 1–365 days, and can be revoked from{" "}
              <Link href="/dashboard/settings/api" className="font-medium text-primary hover:underline">
                API access settings
              </Link>
              .
            </div>
          </section>

          <section id="trackers" className="scroll-mt-6 py-10 sm:py-12">
            <SectionHeading
              icon={ListChecks}
              eyebrow="02 · Personal workspace"
              title="Trackers"
              description="Your tracker is a private workspace for saved opportunities, application progress, priorities, deadlines, notes, and history."
            />

            <div className="mt-6 flex items-start gap-3 rounded-md border bg-card p-4 sm:p-5">
              <div className="rounded-md bg-secondary p-2" aria-hidden="true">
                <LockKeyhole className="h-4 w-4" />
              </div>
              <div>
                <h3 className="font-semibold">Private by design</h3>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">
                  Tracker records are visible only to their owner. Linking a public job does not
                  reveal that you saved or applied to it. The same owner boundary applies in the
                  browser, REST API, and MCP tools—even for moderators and admins.
                </p>
              </div>
            </div>

            <div className="mt-6 grid gap-3 md:grid-cols-2">
              <article className="rounded-md border bg-card p-4 sm:p-5">
                <h3 className="font-semibold">Linked public job</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  Add a published IS Jobs listing to keep its institution, title, source URL, and
                  deadline connected to the public record.
                </p>
              </article>
              <article className="rounded-md border bg-card p-4 sm:p-5">
                <h3 className="font-semibold">External opportunity</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  Save a private job that is not in the public database. Its title, organization,
                  URL, deadline, priority, and notes stay in your account.
                </p>
              </article>
            </div>

            <h3 className="mt-8 font-semibold">A flexible application lifecycle</h3>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              Switch between board and table views. Move in either direction as your process
              changes, then add status updates or notes to the application timeline.
            </p>
            <ol className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
              {trackerStages.map((stage, index) => (
                <li key={stage.title} className="rounded-md border bg-card p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{stage.title}</span>
                    <span className="font-mono text-xs text-muted-foreground">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-5 text-muted-foreground">{stage.statuses}</p>
                </li>
              ))}
            </ol>

            <Button asChild variant="outline" className="mt-5 w-full sm:w-auto">
              <Link href="/dashboard/tracker">
                Open your private tracker <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </section>

          <section id="mcp-api-setup" className="scroll-mt-6 pt-10 sm:pt-12">
            <SectionHeading
              icon={Plug}
              eyebrow="03 · Integrations"
              title="MCP & API setup"
              description="Use OAuth when your client supports it, or create a personal bearer token for scripts and clients that accept custom headers."
            />

            <ol className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {credentialSteps.map((step, index) => (
                <li key={step.title} className="rounded-md border bg-card p-4">
                  <span className="font-mono text-xs text-primary">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <h3 className="mt-2 text-sm font-semibold">{step.title}</h3>
                  <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
                    {step.description}
                  </p>
                </li>
              ))}
            </ol>
            <Button asChild className="mt-4 w-full sm:w-auto">
              <Link href="/dashboard/settings/api">
                Create a personal token <KeyRound className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>

            <div className="mt-10 grid gap-8 xl:grid-cols-2">
              <article id="mcp-setup" className="min-w-0 scroll-mt-6">
                <SubsectionHeading
                  icon={Plug}
                  title="MCP setup"
                  description="IS Jobs exposes a stateless Streamable HTTP server at /mcp. Every MCP request needs a valid bearer token; each tool then checks its required scope."
                />

                <div className="mt-4 rounded-md border bg-card p-4">
                  <h4 className="text-sm font-semibold">OAuth-capable clients</h4>
                  <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
                    Add the remote server URL ending in <code className="text-foreground">/mcp</code>.
                    IS Jobs advertises protected-resource and authorization-server metadata, uses
                    dynamic client registration, and asks you to approve scopes in the browser with
                    S256 PKCE. The client never receives your sign-in credentials.
                  </p>
                </div>

                <div className="mt-3 rounded-md border bg-card p-4">
                  <h4 className="text-sm font-semibold">Personal-token clients</h4>
                  <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
                    Configure the same endpoint and send the token in the Authorization header. The
                    exact settings format and environment-variable syntax vary by MCP client.
                  </p>
                </div>

                <CodeBlock label="Illustrative client settings" code={illustrativeMcpConfig} />
                <CodeBlock label="Connection smoke test" code={mcpSmokeTest} />

                <h4 className="mt-6 text-sm font-semibold">Tools and required scopes</h4>
                <div className="mt-3 overflow-hidden rounded-md border bg-card">
                  <div className="divide-y">
                    {mcpToolGroups.map((group) => (
                      <div key={group.tools} className="grid gap-2 p-3 sm:grid-cols-[minmax(0,1fr)_auto]">
                        <div className="min-w-0">
                          <code className="break-words text-xs text-foreground">{group.tools}</code>
                          <p className="mt-1 text-xs leading-5 text-muted-foreground">
                            {group.purpose}
                          </p>
                        </div>
                        <code className="h-fit w-fit rounded bg-primary/10 px-2 py-1 text-xs text-primary">
                          {group.scope}
                        </code>
                      </div>
                    ))}
                  </div>
                </div>
              </article>

              <article id="api-setup" className="min-w-0 scroll-mt-6">
                <SubsectionHeading
                  icon={Braces}
                  title="API setup"
                  description="The versioned JSON API lives under /api/v1. Protected routes accept personal tokens and OAuth access tokens in the same bearer header."
                />

                <div className="mt-4 rounded-md border bg-card p-4">
                  <div className="flex items-start gap-3">
                    <Terminal className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    <div>
                      <h4 className="text-sm font-semibold">Start with the contract</h4>
                      <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
                        Request and response schemas, filters, errors, OAuth metadata, and security
                        requirements are defined in the{" "}
                        <Link href="/openapi.json" className="font-medium text-primary hover:underline">
                          OpenAPI 3.1 document
                        </Link>
                        .
                      </p>
                    </div>
                  </div>
                </div>

                <CodeBlock label="Shell quick start" code={apiQuickStart} />

                <h4 className="mt-6 text-sm font-semibold">Core routes</h4>
                <div className="mt-3 overflow-hidden rounded-md border bg-card">
                  <div className="divide-y">
                    {apiRoutes.map((route) => (
                      <div key={`${route.methods}-${route.path}`} className="grid gap-2 p-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-muted px-2 py-1 font-mono text-xs">
                            {route.methods}
                          </span>
                          <code className="break-all text-xs">{route.path}</code>
                        </div>
                        <p className="text-xs text-muted-foreground">Access: {route.access}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="mt-4 rounded-md border border-primary/20 bg-primary/5 p-4 text-sm leading-6">
                  Send protected requests with{" "}
                  <code className="break-all text-foreground">Authorization: Bearer &lt;token&gt;</code>.
                  Server and native clients normally omit the Origin header; browser clients must
                  come from an origin allowed by the IS Jobs operator.
                </div>
              </article>
            </div>

            <section className="mt-10 rounded-md border bg-muted/30 p-4 sm:p-5" aria-labelledby="oauth-details">
              <h3 id="oauth-details" className="font-semibold">
                OAuth discovery details
              </h3>
              <p className="mt-1.5 max-w-4xl text-sm leading-6 text-muted-foreground">
                IS Jobs supports public OAuth clients using authorization code and rotating refresh
                tokens, mandatory S256 PKCE, dynamic registration, browser consent, and revocation.
                Access tokens are bound to either the MCP or API resource. Client credentials,
                device flow, and implicit flow are not supported.
              </p>
              <ul className="mt-4 grid gap-2 text-xs sm:grid-cols-2">
                <DiscoveryPath path="/.well-known/oauth-authorization-server" />
                <DiscoveryPath path="/.well-known/oauth-protected-resource/mcp" />
                <DiscoveryPath path="/.well-known/oauth-protected-resource/api/v1" />
                <DiscoveryPath path="/oauth/register · /oauth/authorize · /oauth/token · /oauth/revoke" />
              </ul>
            </section>
          </section>
        </div>
      </div>
    </main>
  );
}

function SectionHeading({
  icon: Icon,
  eyebrow,
  title,
  description,
}: {
  icon: LucideIcon;
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div className="max-w-3xl">
      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-primary">
        <Icon className="h-4 w-4" aria-hidden="true" />
        {eyebrow}
      </p>
      <h2 className="mt-2 text-2xl font-semibold sm:text-3xl">{title}</h2>
      <p className="mt-2 text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
        {description}
      </p>
    </div>
  );
}

function SubsectionHeading({
  icon: Icon,
  title,
  description,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
}) {
  return (
    <div>
      <div className="flex items-center gap-2">
        <div className="rounded-md bg-primary/10 p-2 text-primary" aria-hidden="true">
          <Icon className="h-4 w-4" />
        </div>
        <h3 className="text-xl font-semibold">{title}</h3>
      </div>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">{description}</p>
    </div>
  );
}

function QuickReference({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-mono text-xs">{value}</dd>
    </div>
  );
}

function CodeBlock({ label, code }: { label: string; code: string }) {
  return (
    <div className="mt-4 overflow-hidden rounded-md border bg-foreground text-background">
      <div className="border-b border-background/20 px-3 py-2 text-xs font-medium text-background/70">
        {label}
      </div>
      <pre className="overflow-x-auto p-3 text-xs leading-5">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function DiscoveryPath({ path }: { path: string }) {
  return (
    <li className="overflow-hidden rounded-md border bg-card px-3 py-2.5">
      <code className="break-words text-foreground">{path}</code>
    </li>
  );
}
