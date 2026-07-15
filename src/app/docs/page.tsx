import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Check,
  HeartHandshake,
  KeyRound,
  ListChecks,
  LockKeyhole,
  Plug,
  Search,
  ShieldCheck,
  UserRound,
  type LucideIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "How to use IS Jobs",
  description:
    "A practical guide to finding academic IS jobs, organizing your search privately, and contributing openings to the community.",
};

const pageSections = [
  { href: "#find-jobs", label: "Find jobs" },
  { href: "#tracker", label: "Use your tracker" },
  { href: "#contribute", label: "Contribute" },
  { href: "#permissions", label: "Account & privacy" },
  { href: "#mcp-api-setup", label: "Technical tools" },
] as const;

const trackerStages = [
  { title: "Watch", statuses: "Saved" },
  { title: "Prepare", statuses: "Preparing" },
  { title: "Submitted", statuses: "Applied · Screening" },
  { title: "Interview", statuses: "Interview · Campus visit · Offer" },
  { title: "Closed", statuses: "Accepted · Rejected · Withdrawn" },
] as const;

const accessRows = [
  { action: "Browse current and past job-market seasons", account: "No" },
  { action: "Submit a missing public job", account: "No" },
  { action: "Save a set of search filters", account: "Yes" },
  { action: "Use the private application tracker", account: "Yes" },
  { action: "See your contribution history", account: "Yes" },
  { action: "Let a connected tool use your tracker or submit jobs", account: "Yes" },
] as const;

const integrationPermissions = [
  {
    permission: "jobs:write",
    label: "Submit jobs",
    description: "Let a connected tool submit a job using your account.",
  },
  {
    permission: "tracker:read",
    label: "Read tracker",
    description: "Let a connected tool view your private tracker and its history.",
  },
  {
    permission: "tracker:write",
    label: "Manage tracker",
    description: "Let a connected tool add, update, or remove tracker information.",
  },
] as const;

export default function DocsPage() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8"
    >
      <section className="border-b pb-8 sm:pb-10">
        <div className="max-w-4xl">
          <p className="flex items-center gap-2 text-sm font-medium text-primary">
            <BookOpen className="h-4 w-4" aria-hidden="true" />
            IS Jobs guide
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-normal sm:text-5xl">
            How to use IS Jobs
          </h1>
          <p className="mt-4 max-w-3xl text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
            The academic job market can already feel like a lot. IS Jobs brings together a
            community-maintained list of Information Systems openings and a private place to
            organize your own search.
          </p>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-muted-foreground sm:text-base">
            You can browse and contribute without an account. Sign in only when you want personal
            features such as saved searches or the tracker. Technical setup is optional.
          </p>
          <div className="mt-6 grid gap-2 sm:flex sm:flex-wrap">
            <Button asChild className="w-full sm:w-auto">
              <Link href="/jobs">
                Browse current jobs <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild variant="outline" className="w-full sm:w-auto">
              <Link href="/jobs/new">Submit a missing job</Link>
            </Button>
            <Button asChild variant="ghost" className="w-full sm:w-auto">
              <Link href="/dashboard/tracker">Open my tracker</Link>
            </Button>
          </div>
        </div>

        <div className="mt-8 grid gap-3 md:grid-cols-3">
          <WelcomeCard
            icon={Search}
            title="Browse freely"
            description="Search every public season without creating an account."
          />
          <WelcomeCard
            icon={LockKeyhole}
            title="Keep your search private"
            description="Save opportunities, statuses, and notes in your own tracker."
          />
          <WelcomeCard
            icon={HeartHandshake}
            title="Share what you find"
            description="Add a missing opening so the next candidate can find it too."
          />
        </div>
      </section>

      <div className="grid gap-8 py-8 sm:py-10 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-10">
        <aside className="lg:sticky lg:top-5 lg:h-fit">
          <nav aria-label="On this page" className="rounded-md border bg-card p-3">
            <p className="px-2 pb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              On this page
            </p>
            <ul className="grid gap-1 sm:grid-cols-2 lg:grid-cols-1">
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
          <section id="find-jobs" className="scroll-mt-6 pb-10 sm:pb-12">
            <SectionHeading
              icon={Search}
              eyebrow="01 · Start here"
              title="Find jobs that fit your search"
              description="The current season is the best place to begin. Past seasons stay available when you want to look back at earlier markets."
            />

            <ol className="mt-6 grid gap-3 md:grid-cols-3">
              <StepCard
                number="1"
                title="Open the current season"
                description="The Jobs link takes you to this academic year’s public list of openings."
              />
              <StepCard
                number="2"
                title="Narrow the list"
                description="Open Filters, then search by position, university, or department, or choose a job type and region. Select Show results when you are ready."
              />
              <StepCard
                number="3"
                title="Check the original posting"
                description="Open a job to review its details, then follow the employer’s posting to confirm the deadline, requirements, and application instructions."
              />
            </ol>

            <div className="mt-5 rounded-md border bg-muted/25 p-4 text-sm leading-6 sm:p-5">
              <strong className="font-semibold text-foreground">Want to come back to a search?</strong>{" "}
              <span className="text-muted-foreground">
                Sign in, apply your filters, and choose Save filter. This saves the search on IS
                Jobs; it does not send email alerts or notifications.
              </span>
            </div>

            <div className="mt-5 grid gap-2 sm:flex sm:flex-wrap">
              <Button asChild variant="outline" className="w-full sm:w-auto">
                <Link href="/jobs">
                  Browse current jobs <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
              <Button asChild variant="ghost" className="w-full sm:w-auto">
                <Link href="/seasons">View past seasons</Link>
              </Button>
            </div>
          </section>

          <section id="tracker" className="scroll-mt-6 py-10 sm:py-12">
            <SectionHeading
              icon={ListChecks}
              eyebrow="02 · Your workspace"
              title="Keep your search organized"
              description="When a position interests you, add it to your tracker. It gives you one place for your shortlist, application stage, deadline, notes, and history."
            />

            <div className="mt-6 rounded-md border border-primary/20 bg-primary/5 p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <div className="rounded-md bg-primary/10 p-2 text-primary" aria-hidden="true">
                  <LockKeyhole className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-semibold">Your tracker is not public</h3>
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">
                    IS Jobs limits tracker access to your signed-in account and any connected tools
                    you authorize. Adding a public job to your tracker does not reveal your interest,
                    status, or notes on the public listing.
                  </p>
                </div>
              </div>
            </div>

            <h3 className="mt-7 font-semibold">Move at your own pace</h3>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
              The board groups each opportunity by stage. Drag a card or use its status menu when
              something changes. You can move backward to correct a mistake, and the table view is
              there when you prefer a compact list.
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

            <div className="mt-6 grid gap-3 md:grid-cols-2">
              <article className="rounded-md border bg-card p-4">
                <h3 className="font-semibold">From the public list</h3>
                <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
                  Open a listing and choose Add to tracker. If you had to sign in first, return to
                  the listing and choose Add to tracker once more.
                </p>
              </article>
              <article className="rounded-md border bg-card p-4">
                <h3 className="font-semibold">A job that is not listed</h3>
                <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
                  Choose Add private job from the tracker and leave Keep private checked. It will be
                  saved only to your tracker, not added to the community list.
                </p>
              </article>
            </div>

            <div className="mt-5 grid gap-2 sm:flex sm:flex-wrap">
              <Button asChild variant="outline" className="w-full sm:w-auto">
                <Link href="/dashboard/tracker">
                  Open my tracker <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
              <Button asChild variant="ghost" className="w-full sm:w-auto">
                <Link href="/dashboard/jobs/new?private=true">Add a private job</Link>
              </Button>
            </div>
          </section>

          <section id="contribute" className="scroll-mt-6 py-10 sm:py-12">
            <SectionHeading
              icon={HeartHandshake}
              eyebrow="03 · Community"
              title="Help keep the shared list complete"
              description="IS Jobs becomes more useful when people share openings they find. If an Information Systems job is missing, you can add it for the rest of the community—with or without an account."
            />

            <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
              <div>
                <h3 className="font-semibold">Before you submit</h3>
                <ul className="mt-3 grid gap-3 text-sm leading-6 text-muted-foreground">
                  <ChecklistItem>Search the current season so you do not add a second copy.</ChecklistItem>
                  <ChecklistItem>
                    Use the original university or employer posting, rather than a social media or
                    search-result link.
                  </ChecklistItem>
                  <ChecklistItem>
                    Copy the position title and university carefully, and include the deadline when
                    the posting gives one.
                  </ChecklistItem>
                </ul>
              </div>

              <aside className="rounded-md border bg-card p-4" aria-label="What happens next">
                <h3 className="font-semibold">What happens next</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  The public submission form publishes a valid listing right away. If the same
                  posting link is already in the current season, the form asks you not to submit it
                  again.
                </p>
              </aside>
            </div>

            <div className="mt-7 grid gap-3 md:grid-cols-3">
              <SmallInfoCard
                title="No account"
                description="Your contribution is anonymous and still helps everyone using the list."
              />
              <SmallInfoCard
                title="Signed in"
                description="You can receive public credit and keep the contribution in your history, or choose Submit anonymously."
              />
              <SmallInfoCard
                title="Just for you"
                description="Choose Keep private while signed in to save the job only to your tracker."
              />
            </div>

            <div className="mt-7 rounded-md border bg-muted/25 p-4 sm:p-5">
              <h3 className="font-semibold">Found something outdated or incorrect?</h3>
              <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
                Open the existing listing and follow its Season maintainers link. When a contact
                link is available, send the IS Jobs listing, the exact correction, and the original
                employer source. Please do not submit the same job again as a correction.
              </p>
              <Link
                href="/seasons"
                className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
              >
                Find the relevant season <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            <Button asChild className="mt-5 w-full sm:w-auto">
              <Link href="/jobs/new">
                Submit a missing job <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </section>

          <section id="permissions" className="scroll-mt-6 py-10 sm:py-12">
            <SectionHeading
              icon={ShieldCheck}
              eyebrow="04 · Permissions"
              title="Your account and privacy"
              description="Most of the shared job list is open to everyone. An account is for the parts that belong to you."
            />

            <div className="mt-6 overflow-hidden rounded-md border bg-card">
              <div className="grid grid-cols-[minmax(0,1fr)_5.5rem] border-b bg-muted/30 px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <span>What you want to do</span>
                <span className="text-right">Account?</span>
              </div>
              <dl className="divide-y">
                {accessRows.map((row) => (
                  <div
                    key={row.action}
                    className="grid grid-cols-[minmax(0,1fr)_5.5rem] gap-3 px-4 py-3 text-sm"
                  >
                    <dt>{row.action}</dt>
                    <dd className="text-right font-medium">{row.account}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="mt-6 grid gap-3 md:grid-cols-2">
              <article className="rounded-md border bg-card p-4 sm:p-5">
                <div className="flex items-center gap-2">
                  <UserRound className="h-4 w-4 text-primary" aria-hidden="true" />
                  <h3 className="font-semibold">Your account uses a passkey</h3>
                </div>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  A passkey usually uses your fingerprint, face scan, device screen lock, or password
                  manager. IS Jobs does not ask you to create an email-and-password login.
                </p>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  There is no self-service account recovery, so create the passkey on a device or
                  in a password manager you expect to keep using.
                </p>
                <Link
                  href="/sign-up"
                  className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
                >
                  Create an account <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </article>

              <article className="rounded-md border bg-card p-4 sm:p-5">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                  <h3 className="font-semibold">Public and private stay separate</h3>
                </div>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  Public job listings are visible to everyone. Your display name appears on a
                  contribution only when you submit while signed in and do not choose Submit
                  anonymously.
                </p>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  Tracker pages and tracker APIs are tied to their owner. Moderator permissions are
                  for maintaining the public list; they do not provide a way to browse another
                  candidate’s tracker.
                </p>
              </article>
            </div>
          </section>

          <section id="mcp-api-setup" className="scroll-mt-6 pt-10 sm:pt-12">
            <SectionHeading
              icon={Plug}
              eyebrow="05 · Optional"
              title="MCP & API setup"
              description="You can skip this section if you only use the website. These tools are for connecting an AI assistant, research tool, or script to IS Jobs."
            />

            <div className="mt-6 grid gap-3 lg:grid-cols-2">
              <details className="group rounded-md border bg-card p-4 open:bg-card sm:p-5">
                <summary className="cursor-pointer font-semibold marker:text-primary">
                  Connect an AI assistant with MCP
                </summary>
                <div className="mt-4 border-t pt-4 text-sm leading-6 text-muted-foreground">
                  <p>
                    MCP lets a compatible assistant search published jobs and, with your permission,
                    work with your private tracker.
                  </p>
                  <p className="mt-3">
                    Add this site’s address followed by <code className="text-foreground">/mcp</code>{" "}
                    to your MCP client. If it supports OAuth, IS Jobs opens in your browser so you can
                    sign in and review the requested permissions. The client does not receive your
                    passkey.
                  </p>
                  <p className="mt-3">
                    If the client asks for a personal token instead, create one in API access
                    settings and follow that client’s instructions for adding a bearer token.
                  </p>
                </div>
              </details>

              <details className="group rounded-md border bg-card p-4 open:bg-card sm:p-5">
                <summary className="cursor-pointer font-semibold marker:text-primary">
                  Use the REST API
                </summary>
                <div className="mt-4 border-t pt-4 text-sm leading-6 text-muted-foreground">
                  <p>
                    Published jobs are available from{" "}
                    <code className="text-foreground">/api/v1/jobs</code> without a token. Submitting
                    a job or accessing a tracker requires an OAuth connection or personal token.
                  </p>
                  <p className="mt-3">
                    The full list of routes, filters, request fields, and responses is in the{" "}
                    <Link href="/openapi.json" className="font-medium text-primary hover:underline">
                      OpenAPI 3.1 document
                    </Link>
                    .
                  </p>
                </div>
              </details>
            </div>

            <div className="mt-7">
              <h3 className="font-semibold">Permissions for connected tools</h3>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
                Choose only what the tool needs. Reading and changing your tracker are separate
                permissions.
              </p>
              <dl className="mt-3 grid gap-3 md:grid-cols-3">
                {integrationPermissions.map((item) => (
                  <div key={item.permission} className="rounded-md border bg-card p-4">
                    <dt>
                      <span className="block text-sm font-semibold">{item.label}</span>
                      <code className="mt-2 inline-block rounded bg-primary/10 px-2 py-1 text-xs text-primary">
                        {item.permission}
                      </code>
                    </dt>
                    <dd className="mt-2 text-sm leading-6 text-muted-foreground">
                      {item.description}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="mt-6 rounded-md border border-primary/20 bg-primary/5 p-4 text-sm leading-6 sm:p-5">
              <div className="flex items-start gap-3">
                <KeyRound className="mt-1 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <p className="text-muted-foreground">
                  Personal tokens are shown once. Treat one like a password, keep it out of shared
                  documents and source code, and revoke it from API access settings when you no
                  longer use that connection.
                </p>
              </div>
            </div>

            <div className="mt-5 grid gap-2 sm:flex sm:flex-wrap">
              <Button asChild variant="outline" className="w-full sm:w-auto">
                <Link href="/dashboard/settings/api">
                  Open API access settings <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
              <Button asChild variant="ghost" className="w-full sm:w-auto">
                <Link href="/openapi.json">View the API reference</Link>
              </Button>
            </div>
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

function WelcomeCard({
  icon: Icon,
  title,
  description,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
}) {
  return (
    <article className="rounded-md border bg-card p-4">
      <div className="flex items-center gap-2">
        <div className="rounded-md bg-primary/10 p-2 text-primary" aria-hidden="true">
          <Icon className="h-4 w-4" />
        </div>
        <h2 className="text-sm font-semibold">{title}</h2>
      </div>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>
    </article>
  );
}

function StepCard({ number, title, description }: { number: string; title: string; description: string }) {
  return (
    <li className="rounded-md border bg-card p-4">
      <span className="font-mono text-xs text-primary">0{number}</span>
      <h3 className="mt-2 text-sm font-semibold">{title}</h3>
      <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{description}</p>
    </li>
  );
}

function ChecklistItem({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <span className="mt-1 rounded-full bg-primary/10 p-1 text-primary" aria-hidden="true">
        <Check className="h-3 w-3" />
      </span>
      <span>{children}</span>
    </li>
  );
}

function SmallInfoCard({ title, description }: { title: string; description: string }) {
  return (
    <article className="rounded-md border bg-card p-4">
      <h3 className="text-sm font-semibold">{title}</h3>
      <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{description}</p>
    </article>
  );
}
