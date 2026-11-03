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
  ShieldAlert,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";

import { CopyableAddress } from "@/components/copyable-address";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "How to use IS Jobs",
  description:
    "A practical guide to finding academic IS jobs, organizing your search privately, and contributing openings to the community.",
};

const pageSections = [
  { href: "#find-jobs", label: "Find a job" },
  { href: "#tracker", label: "Track applications" },
  { href: "#contribute", label: "Add or correct a listing" },
  { href: "#moderators", label: "Moderators" },
  { href: "#permissions", label: "Accounts & sign-in" },
  { href: "#mcp-api-setup", label: "Connect another tool (optional)" },
  { href: "#privacy-security", label: "Privacy & security" },
] as const;

const mcpServerUrl = "https://isjobs.xyz/mcp";
const restSuggestionExample = `POST /api/v1/jobs/{slug}/suggestions
{
  "changes": { "postedOn": "2026-07-15" },
  "rationale": "The employer posting supplies the original posting date.",
  "evidence": [{
    "url": "https://example.edu/careers/123",
    "title": "Official employer posting"
  }],
  "externalId": "audit-example-123-v1"
}`;
const mcpSuggestionExample = `suggest_job_edits({
  "slug": "assistant-professor-example-university-job-1",
  "changes": { "postedOn": "2026-07-15" },
  "rationale": "The employer posting supplies the original posting date.",
  "evidence": [{
    "url": "https://example.edu/careers/123",
    "title": "Official employer posting"
  }],
  "externalId": "audit-example-123-v1"
})`;

const trackerStages = [
  { title: "Watch & Prepare", statuses: "Jobs you may apply to · Applications in progress" },
  { title: "Submitted", statuses: "Applied · Screening" },
  { title: "Interview", statuses: "Interview · Offer" },
  { title: "Campus Visit", statuses: "On-campus interview visits" },
  { title: "Closed", statuses: "Accepted · Rejected · Withdrawn" },
] as const;

const accessRows = [
  { action: "Browse current and past job-market seasons", requirement: "No account needed" },
  { action: "Submit a missing public job", requirement: "No account needed" },
  {
    action: "Edit a public job you submitted",
    requirement: "Sign in required",
  },
  {
    action: "Manage jobs in an authorized season",
    requirement: "Moderator permission required",
  },
  { action: "Save a set of search filters", requirement: "Sign in required" },
  { action: "Use the private application tracker", requirement: "Sign in required" },
  { action: "See your contribution history", requirement: "Sign in required" },
  { action: "Connect an AI assistant through MCP", requirement: "Sign in required" },
] as const;

const integrationPermissions = [
  {
    permission: "jobs:read",
    label: "Read jobs",
    description:
      "Search and open published jobs through MCP. Public REST job reads do not need a token.",
  },
  {
    permission: "jobs:write",
    label: "Submit jobs",
    description:
      "Submit a job to the shared list using your account. Successful submissions appear immediately.",
  },
  {
    permission: "jobs:suggest",
    label: "Suggest job corrections",
    description:
      "Propose evidence-backed public metadata corrections for moderator review without changing the listing.",
  },
  {
    permission: "jobs:edit",
    label: "Edit or unpublish jobs",
    description:
      "Edit or unpublish listings you submitted. Accounts with moderator authority can also manage listings within that authority; moving or republishing listings requires moderator authority.",
  },
  {
    permission: "tracker:read",
    label: "Read tracker",
    description: "View your private tracker and its history.",
  },
  {
    permission: "tracker:write",
    label: "Manage tracker",
    description: "Add, edit, or permanently delete tracker entries and their history.",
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
            You can browse and contribute without an account. Sign in when you want to save a
            search, track applications, or connect an AI assistant to your account.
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
      </section>

      <div className="grid gap-8 py-8 sm:py-10 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-10">
        <aside className="lg:sticky lg:top-5 lg:h-fit">
          <nav aria-label="What do you need help with?" className="rounded-md border bg-card p-3">
            <p className="px-2 pb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              What do you need help with?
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
              eyebrow="Browse"
              title="Find jobs that fit your search"
              description="IS Jobs groups openings by academic job-market season. The Jobs link opens the current season. Seasons lets you look back at earlier years, though those openings may no longer be active."
            />

            <ol className="mt-6 divide-y border-y">
              <StepRow
                number="1"
                title="Start with the current season"
                description="Open Jobs to see positions published for this academic hiring year."
              />
              <StepRow
                number="2"
                title="Narrow the results"
                description="Search by position, university, or department, or choose a job type, region, tenure-track status, or Carnegie research designation. Carnegie covers U.S. institutions: matched schools outside R1/R2/RCU have no research designation, while non-U.S. or unmatched schools appear as unavailable. Results update automatically. If you sign in, Save filter keeps that search for later; it does not send alerts."
              />
              <StepRow
                number="3"
                title="Check the employer’s posting"
                description="Open a job on IS Jobs, then follow the original posting to confirm the deadline, requirements, and application instructions."
              />
            </ol>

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
              eyebrow="Private tracker"
              title="Keep your search organized"
              description="The tracker is your private application list. Use it to keep jobs, stages, deadlines, notes, and history together. You need an account to use it."
            />

            <div className="mt-6 rounded-md border border-primary/20 bg-primary/5 p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <div className="rounded-md bg-primary/10 p-2 text-primary" aria-hidden="true">
                  <LockKeyhole className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-semibold">Your tracker is not public</h3>
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">
                    Jobs you save, application stages, deadlines, notes, and history do not appear
                    on public listings. The website shows your tracker only in your signed-in
                    account.
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-8">
              <h3 className="font-semibold">How would you like to add a job?</h3>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
                Start with one question: is the opening already listed on IS Jobs?
              </p>
              <div className="mt-4 grid gap-3 md:grid-cols-2">
                <TrackerPath
                  eyebrow="Already listed on IS Jobs"
                  title="Add it from the public listing"
                  description="Open the job and select Save to tracker. If you are not signed in, select Sign in to track. After signing in, you will return to the listing; select Save to tracker once more."
                  href="/jobs"
                  linkLabel="Browse public jobs"
                />
                <TrackerPath
                  eyebrow="Not listed on IS Jobs"
                  title="Keep it only in your tracker"
                  description="Select Add private job. If you need to sign in first, open Tracker afterward and choose Add private job. Keep private is already selected, so the job will not be added to the community list."
                  href="/dashboard/jobs/new?private=true"
                  linkLabel="Add a private job"
                />
              </div>
              <p className="mt-3 text-sm leading-6 text-muted-foreground">
                Want other candidates to find an unlisted job too?{" "}
                <a href="#contribute" className="font-medium text-primary hover:underline">
                  Add it to the community list
                </a>
                .
              </p>
            </div>

            <h3 className="mt-8 font-semibold">Then update it as your search changes</h3>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
              Every tracked job starts in Watch. On the board, drag a card or use its status menu
              when something changes; switch to the table for a compact list. You can move a job
              backward to correct a mistake, and open it to add a note or review its history.
            </p>
            <ul className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
              {trackerStages.map((stage) => (
                <li key={stage.title} className="rounded-md border bg-card p-3">
                  <span className="text-sm font-semibold">{stage.title}</span>
                  <p className="mt-2 text-xs leading-5 text-muted-foreground">{stage.statuses}</p>
                </li>
              ))}
            </ul>

            <Button asChild variant="outline" className="mt-5 w-full sm:w-auto">
              <Link href="/dashboard/tracker">
                Open my tracker <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </section>

          <section id="contribute" className="scroll-mt-6 py-10 sm:py-12">
            <SectionHeading
              icon={HeartHandshake}
              eyebrow="Community list"
              title="Add or correct a listing"
              description="If an Information Systems job is missing, you can share it with the community. You do not need an account to submit a public listing."
            />

            <p className="mt-4 text-sm leading-6 text-muted-foreground">
              Only saving a job for yourself? Use{" "}
              <Link
                href="/dashboard/jobs/new?private=true"
                className="font-medium text-primary hover:underline"
              >
                Add a private job
              </Link>{" "}
              instead.
            </p>

            <h3 className="mt-7 font-semibold">How to add a public listing</h3>
            <ol className="mt-3 divide-y border-y">
              <StepRow
                number="1"
                title="Check whether it is already listed"
                description="Search the current season first. The form also checks for likely duplicates."
              />
              <StepRow
                number="2"
                title="Use the original employer posting"
                description="Copy the position title and university carefully. Include the original posting link, the posted date, and the deadline when provided. If applications continue after priority review, mark the date as Priority, then rolling."
              />
              <StepRow
                number="3"
                title="Submit the form"
                description="After the form accepts the submission, the listing appears immediately—there is no review step."
              />
            </ol>

            <Button asChild className="mt-5 w-full sm:w-auto">
              <Link href="/jobs/new">
                Submit a missing job <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>

            <div className="mt-8">
              <h3 className="font-semibold">Choose whether your name appears</h3>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
                Signing in is optional. It changes how your contribution is credited, not whether
                the job can be published.
              </p>
              <div className="mt-3 divide-y rounded-md border bg-card">
                <InfoRow
                  title="Submit without signing in"
                  description="The listing is published without your name. It cannot be added to an account’s contribution history later."
                />
                <InfoRow
                  title="Submit while signed in"
                  description="The listing shows your display name by default, and the submission appears in your account’s contribution history. Select Submit anonymously to hide your name from the public listing."
                />
              </div>
            </div>

            <div className="mt-8 border-t pt-6">
              <h3 className="font-semibold">Correct or unpublish an existing listing</h3>
              <p className="mt-1.5 max-w-3xl text-sm leading-6 text-muted-foreground">
                A listing submitted while signed in belongs to that account and can be edited from
                its contribution history. API and MCP clients with{" "}
                <code className="text-foreground">jobs:edit</code> can also edit or unpublish
                listings within the account’s authority; unpublishing archives rather than deletes
                the record. Moderators, admins, and people with a moderator grant for the listing’s
                season can manage it directly. Republishing archived listings requires moderator
                authority.
              </p>
              <p className="mt-3 max-w-3xl text-sm leading-6 text-muted-foreground">
                A connected tool that should only recommend a correction can request{" "}
                <code className="text-foreground">jobs:suggest</code> instead. Its evidence-backed
                suggestion enters a private moderator queue and never changes the public listing
                automatically. For a listing you do not own or moderate, you can also follow its
                Season maintainers link and send the exact correction with the employer’s original
                posting. Do not submit the same job again as a correction.
              </p>
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
                <a
                  href="#mcp-api-setup"
                  className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
                >
                  Learn about AI suggestions <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </a>
                <Link
                  href="/seasons"
                  className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
                >
                  Find the relevant season <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </section>

          <section id="moderators" className="scroll-mt-6 py-10 sm:py-12">
            <SectionHeading
              icon={ShieldCheck}
              eyebrow="For moderators"
              title="Moderate public listings"
              description="Moderators keep the shared job list accurate without gaining access to candidates’ private account data. Sign in with the account that has your moderator permission to open the moderation queue."
            />

            <div className="mt-6">
              <h3 className="font-semibold">Who can moderate?</h3>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <article className="rounded-md border bg-card p-4 sm:p-5">
                  <h4 className="font-semibold">Season moderator</h4>
                  <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
                    Season moderators can manage public listings only for seasons assigned to their
                    account. The moderation queue automatically limits them to jobs within those
                    seasons.
                  </p>
                </article>
                <article className="rounded-md border bg-card p-4 sm:p-5">
                  <h4 className="font-semibold">Global moderator or administrator</h4>
                  <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
                    Global moderators and administrators can manage listings across every season.
                    Administrators can separately manage accounts; the global moderator role cannot.
                  </p>
                </article>
              </div>
            </div>

            <div className="mt-8">
              <h3 className="font-semibold">Use the moderation queues</h3>
              <p className="mt-1.5 max-w-3xl text-sm leading-6 text-muted-foreground">
                The Jobs and AI suggestions tabs separate listing review from agent-proposed
                corrections. Attention counts show how many items need review, and both views
                include only jobs within your moderation authority.
              </p>
              <div className="mt-3 divide-y rounded-md border bg-card">
                <InfoRow
                  title="Pending listing"
                  description="Verify the source posting, then approve the listing for publication or reject it."
                />
                <InfoRow
                  title="Published listing"
                  description="Edit incorrect details or archive a stale or invalid opening. Archiving removes it from public views and archives the record instead of deleting it."
                />
                <InfoRow
                  title="Archived or rejected listing"
                  description="Republish an archived listing, or reopen a rejected listing so it can be reviewed again."
                />
                <InfoRow
                  title="AI suggestion"
                  description="Suggestions are grouped by job. Compare the current and proposed values, review the agent’s rationale and evidence, then apply selected corrections or decline the suggestion."
                />
              </div>
              <p className="mt-3 max-w-3xl text-sm leading-6 text-muted-foreground">
                Moving a listing to another season requires authority for the destination season as
                well as its current season. A season moderator cannot use a move to extend their
                access beyond assigned seasons.
              </p>
              <p className="mt-3 max-w-3xl text-sm leading-6 text-muted-foreground">
                If a job changed after a suggestion was submitted, conflicting fields cannot be
                applied from the queue. Open the full edit form to review those fields directly.
              </p>
              <div className="mt-5 grid gap-2 sm:flex sm:flex-wrap">
                <Button asChild variant="outline" className="w-full sm:w-auto">
                  <Link href="/moderation/jobs">
                    Open job moderation <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
                <Button asChild variant="ghost" className="w-full sm:w-auto">
                  <Link href="/moderation/jobs/suggestions">
                    Open AI suggestion queue <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
              </div>
            </div>

            <div className="mt-8 grid gap-3 lg:grid-cols-2">
              <article className="rounded-md border bg-card p-4 sm:p-5">
                <h3 className="font-semibold">How moderator credits appear</h3>
                <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
                  Each public season page credits its assigned season moderators. It also credits
                  global moderators after they record a moderation action on a job in that season.
                </p>
              </article>
              <article className="rounded-md border border-primary/20 bg-primary/5 p-4 sm:p-5">
                <div className="flex items-start gap-3">
                  <LockKeyhole
                    className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  <div>
                    <h3 className="font-semibold">Moderation does not include account access</h3>
                    <p className="mt-1 text-sm leading-6 text-muted-foreground">
                      Moderator permission does not reveal account information, private trackers,
                      or saved searches. It also does not allow account management, which is
                      restricted to administrators.
                    </p>
                  </div>
                </div>
              </article>
            </div>
          </section>

          <section id="permissions" className="scroll-mt-6 py-10 sm:py-12">
            <SectionHeading
              icon={ShieldCheck}
              eyebrow="Account access"
              title="Sign in for the parts that belong to you"
              description="The shared job list is open to everyone. An account is for saved searches, your private tracker, contribution history, and connecting an AI assistant through MCP."
            />

            <h3 className="mt-6 font-semibold">What needs an account?</h3>
            <div className="mt-3 overflow-hidden rounded-md border bg-card">
              <table aria-label="Account requirements" className="w-full text-left text-sm">
                <thead className="border-b bg-muted/30 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-4 py-2.5">
                      What you want to do
                    </th>
                    <th scope="col" className="w-36 px-4 py-2.5 text-right sm:w-44">
                      Access
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {accessRows.map((row) => (
                    <tr key={row.action}>
                      <th scope="row" className="px-4 py-3 font-normal">
                        {row.action}
                      </th>
                      <td className="px-4 py-3 text-right font-medium">{row.requirement}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-8">
              <h3 className="font-semibold">Choose how you want to sign in</h3>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
                Both choices create a full IS Jobs account. Passkey appears first because it avoids
                creating another password, but you can use a username and password instead.
              </p>
              <div className="mt-4 grid gap-3 md:grid-cols-2">
                <article className="rounded-md border bg-card p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-semibold">Passkey</h4>
                    <span className="rounded-full bg-primary/10 px-2 py-1 text-xs font-medium text-primary">
                      Recommended
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    Use the fingerprint, face scan, screen lock, or password manager already
                    connected to your device. You do not create an IS Jobs username or password
                    during sign-up. After signing in, you can name and connect up to 10 passkeys.
                  </p>
                </article>

                <article className="rounded-md border bg-card p-4 sm:p-5">
                  <h4 className="font-semibold">Username and password</h4>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    On the sign-in or sign-up page, choose Use username and password. Pick a
                    password of at least 15 characters; a long passphrase works well. IS Jobs does
                    not collect an email address for login, but you can change your password while
                    signed in by entering your current password.
                  </p>
                </article>
              </div>

              <div className="mt-3 rounded-md border border-primary/20 bg-primary/5 p-4 sm:p-5">
                <div className="flex items-start gap-3">
                  <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <div>
                    <h4 className="font-semibold">Keep at least one way to sign in</h4>
                    <p className="mt-1 text-sm leading-6 text-muted-foreground">
                      While signed in, you can change your password and add or revoke up to 10
                      passkeys. Changing your password requires your current password. Adding a
                      username and password to a passkey-only account requires verification with an
                      existing passkey. A passkey change requires your current password when one is
                      connected, or verification with an existing passkey otherwise.
                    </p>
                    <p className="mt-2 text-sm leading-6 text-muted-foreground">
                      Successful credential changes sign out your other browser sessions while this
                      browser stays signed in. IS Jobs cannot recover a locked-out account by email,
                      so keep at least one working sign-in method connected.
                    </p>
                    <p className="mt-2 text-sm leading-6 text-muted-foreground">
                      After signing in, open{" "}
                      <Link
                        href="/dashboard/settings/sign-in"
                        className="font-medium text-primary hover:underline"
                      >
                        Dashboard → Account → Sign-in methods
                      </Link>{" "}
                      to manage your password and passkeys. Every connected method opens this same
                      account and private tracker.
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-5 grid gap-2 sm:flex sm:flex-wrap">
                <Button asChild variant="outline" className="w-full sm:w-auto">
                  <Link href="/sign-up">
                    Create an account <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
                <Button asChild variant="ghost" className="w-full sm:w-auto">
                  <Link href="/sign-in">Sign in</Link>
                </Button>
              </div>
            </div>

            <div className="mt-8">
              <h3 className="font-semibold">What other people can see</h3>
              <ul className="mt-3 grid gap-3 rounded-md border bg-card p-4 text-sm leading-6 text-muted-foreground sm:p-5">
                <PrivacyItem>
                  Public job listings are visible to everyone. Your display name appears only when
                  you submit while signed in and do not select Submit anonymously.
                </PrivacyItem>
                <PrivacyItem>
                  Your tracker stays tied to your account and does not appear on public job pages.
                  Moderator access is for maintaining the public list, not browsing candidate
                  trackers.
                </PrivacyItem>
                <PrivacyItem>
                  A connected tool can reach your tracker only when you approve tracker permissions
                  for that connection.
                </PrivacyItem>
              </ul>
            </div>
          </section>

          <section id="mcp-api-setup" className="scroll-mt-6 py-10 sm:py-12">
            <SectionHeading
              icon={Plug}
              eyebrow="Optional"
              title="MCP & API setup"
              description="Most people can stop here. This section is only for connecting an AI assistant, research tool, or script to IS Jobs."
            />

            <h3 className="mt-6 font-semibold">Choose the option that matches your tool</h3>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
              Use MCP for a compatible AI assistant. Use the REST API when you are writing code or
              working with a research script.
            </p>
            <div className="mt-4 grid gap-3 lg:grid-cols-2">
              <details className="group rounded-md border bg-card p-4 open:bg-card sm:p-5">
                <summary className="cursor-pointer font-semibold marker:text-primary">
                  Connect an AI assistant with MCP
                </summary>
                <div className="mt-4 border-t pt-4 text-sm leading-6 text-muted-foreground">
                  <p>
                    MCP lets a compatible assistant search and open published jobs, submit a missing
                    listing, propose evidence-backed corrections for moderator review, and work with
                    your private tracker. It can edit or unpublish listings you submitted only when
                    you separately grant edit access; accounts with moderator authority can also
                    manage listings within that authority. Republishing archived listings requires
                    moderator authority.
                  </p>
                  <p className="mt-3">Copy this MCP server address into your assistant:</p>
                  <div className="mt-2">
                    <CopyableAddress value={mcpServerUrl} label="MCP server address" />
                  </div>
                  <p className="mt-3">
                    If your assistant supports OAuth, IS Jobs opens in your browser so you can sign
                    in and approve access. The connected tool does not receive your passkey,
                    username, or password.
                  </p>
                  <p className="mt-3">
                    If the client asks for a personal token instead, create one in API access
                    settings and follow the client’s instructions for adding a bearer token.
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
                    a job, proposing a correction through{" "}
                    <code className="text-foreground">
                      /api/v1/jobs/{"{slug}"}/suggestions
                    </code>
                    {", "}or accessing a tracker requires an OAuth connection or personal token.
                  </p>
                  <p className="mt-3">
                    The full list of routes, filters, request fields, and responses is in the{" "}
                    <a href="/openapi.json" className="font-medium text-primary hover:underline">
                      OpenAPI 3.1 document
                    </a>
                    .
                  </p>
                </div>
              </details>
            </div>

            <div className="mt-7">
              <h3 className="font-semibold">When a tool asks for access</h3>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
                Choose only the permissions it needs. Job access and tracker access are separate,
                and reading does not automatically include changing anything.
              </p>
              <div className="mt-3 overflow-hidden rounded-md border bg-card">
                <table aria-label="Connected tool permissions" className="w-full text-left text-sm">
                  <thead className="border-b bg-muted/30 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th scope="col" className="w-40 px-4 py-2.5 sm:w-48">
                        Permission
                      </th>
                      <th scope="col" className="px-4 py-2.5">
                        What it allows
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {integrationPermissions.map((item) => (
                      <tr key={item.permission}>
                        <th scope="row" className="px-4 py-3 align-top font-normal">
                          <span className="block font-medium text-foreground">{item.label}</span>
                          <code className="mt-1 inline-block rounded bg-primary/10 px-2 py-1 text-xs text-primary">
                            {item.permission}
                          </code>
                        </th>
                        <td className="px-4 py-3 align-top leading-6 text-muted-foreground">
                          {item.description}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="mt-7">
              <h3 className="font-semibold">Propose a correction for moderator review</h3>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
                Grant <code className="text-foreground">jobs:suggest</code> when a connected agent
                should identify corrections without receiving edit access. Every suggestion must
                include the proposed public-field changes, a plain-text rationale, and one to five
                HTTP or HTTPS evidence links. Submitting a suggestion creates a private moderation
                record; it never changes the public job automatically. An authorized moderator can
                apply selected proposed fields or decline the suggestion from the AI suggestions
                queue.
              </p>
              <p className="mt-3 max-w-3xl text-sm leading-6 text-muted-foreground">
                Include a stable <code className="text-foreground">externalId</code> for idempotent
                retries. Reusing it with the same complete request returns the original receipt;
                reusing it with any different request data is rejected.
              </p>
              <div className="mt-4 grid gap-3 xl:grid-cols-2">
                <article className="min-w-0 rounded-md border bg-card p-4">
                  <h4 className="text-sm font-semibold">REST</h4>
                  <pre className="mt-3 overflow-x-auto rounded-md bg-muted/50 p-3 text-xs leading-5">
                    <code>{restSuggestionExample}</code>
                  </pre>
                </article>
                <article className="min-w-0 rounded-md border bg-card p-4">
                  <h4 className="text-sm font-semibold">MCP</h4>
                  <pre className="mt-3 overflow-x-auto rounded-md bg-muted/50 p-3 text-xs leading-5">
                    <code>{mcpSuggestionExample}</code>
                  </pre>
                </article>
              </div>
            </div>

            <div className="mt-6 rounded-md border border-primary/20 bg-primary/5 p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <div>
                  <h3 className="font-semibold">Keep your token private</h3>
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">
                    A personal token is shown once. Treat it like a password, keep it out of shared
                    documents and source code, and revoke it when you no longer use the connection.
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-5 grid gap-2 sm:flex sm:flex-wrap">
              <Button asChild variant="outline" className="w-full sm:w-auto">
                <Link href="/dashboard/settings#api-access">
                  Open API access settings <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
              <Button asChild variant="ghost" className="w-full sm:w-auto">
                <a href="/openapi.json">View the API reference</a>
              </Button>
              <Button asChild variant="ghost" className="w-full sm:w-auto">
                <Link href="/developers">Read the developer guide</Link>
              </Button>
            </div>
          </section>

          <section id="privacy-security" className="scroll-mt-6 pt-10 sm:pt-12">
            <SectionHeading
              icon={ShieldAlert}
              eyebrow="Owner disclosure"
              title="Privacy & security"
              description="A candid explanation of who operates IS Jobs, who can access account data, and the security limits to consider before saving private information."
            />

            <div className="mt-6">
              <h3 className="font-semibold">Who can access account information</h3>
              <p className="mt-1.5 max-w-3xl text-sm leading-6 text-muted-foreground">
                IS Jobs is currently owned and operated solely by me, Zenan Chen. Community
                maintainers or moderators may help with different job-market seasons, but their
                permissions are limited to moderating public job posts. IS Jobs does not give them
                access to account information or private trackers.
              </p>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
                Information you deliberately make public—such as a display name attached to an
                attributed job submission—remains public as described above. Apart from those
                choices, community maintainers and moderators cannot view account-level
                information.
              </p>
            </div>

            <div className="mt-8 rounded-md border border-primary/20 bg-primary/5 p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <LockKeyhole
                  className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <div>
                  <h3 className="font-semibold">What owner access means</h3>
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">
                    There is no administrative interface for conveniently looking up a person and
                    browsing their private tracker, and I do not intend to inspect individual
                    tracker records. The information is nevertheless stored in the database. As
                    the person who administers that database, I remain technically capable of
                    accessing its contents; a database cannot meaningfully hide its data from its
                    administrator.
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-8">
              <h3 className="font-semibold">Privacy-conscious ways to use IS Jobs</h3>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
                If you are uncomfortable associating your identity with private tracker data, you
                can choose how much information to keep on IS Jobs.
              </p>
              <div className="mt-3 divide-y rounded-md border bg-card">
                <InfoRow
                  title="Use a pseudonym"
                  description="Your tracker account does not need a recognizable display name. Use a pseudonym if you do not want private tracker entries associated with your public identity."
                />
                <InfoRow
                  title="Separate public and private use"
                  description="Use one account under your public name for attributed job submissions and another account under a pseudonym for your private tracker. IS Jobs does not link the two accounts, so it does not identify them as belonging to the same person."
                />
                <InfoRow
                  title="Keep your tracker elsewhere"
                  description="Use the public API with a coding agent or your own software to build a private tracker that stores no tracker data on IS Jobs. If you open-source or share an IS Jobs-compatible tracker, I would be happy to feature it."
                />
              </div>
              <a
                href="/openapi.json"
                className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
              >
                Explore the public API <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>

            <div className="mt-8 rounded-md border bg-card p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <ShieldAlert
                  className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <div>
                  <h3 className="font-semibold">No guarantee of perfect security</h3>
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">
                    A breach is unlikely, but it is possible. IS Jobs or the services it depends
                    on—including Supabase for the database, Cloudflare for hosting, GitHub for source
                    code and development infrastructure, and open-source packages—could be
                    compromised. Supply-chain attacks and rapidly evolving threats, including
                    AI-enabled attacks, add further uncertainty.
                  </p>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    I do my best to secure the application, but neither I nor any vendor can
                    guarantee that data will remain 100% secure. Please avoid storing information
                    you would consider unacceptable to have exposed.
                  </p>
                </div>
              </div>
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

function StepRow({
  number,
  title,
  description,
}: {
  number: string;
  title: string;
  description: string;
}) {
  return (
    <li className="grid gap-2 py-4 sm:grid-cols-[2rem_minmax(0,1fr)] sm:gap-3">
      <span className="font-mono text-xs text-primary">0{number}</span>
      <div>
        <p className="text-sm font-semibold text-foreground">{title}</p>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">{description}</p>
      </div>
    </li>
  );
}

function TrackerPath({
  eyebrow,
  title,
  description,
  href,
  linkLabel,
}: {
  eyebrow: string;
  title: string;
  description: string;
  href: string;
  linkLabel: string;
}) {
  return (
    <article className="flex flex-col rounded-md border bg-card p-4 sm:p-5">
      <p className="text-xs font-semibold uppercase tracking-wide text-primary">{eyebrow}</p>
      <h4 className="mt-2 font-semibold">{title}</h4>
      <p className="mt-1.5 flex-1 text-sm leading-6 text-muted-foreground">{description}</p>
      <Link
        href={href}
        className="mt-4 inline-flex items-center gap-1 self-start text-sm font-medium text-primary hover:underline"
      >
        {linkLabel} <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </article>
  );
}

function InfoRow({ title, description }: { title: string; description: string }) {
  return (
    <div className="grid gap-1 px-4 py-3 sm:grid-cols-[13rem_minmax(0,1fr)] sm:gap-4">
      <h4 className="text-sm font-semibold">{title}</h4>
      <p className="text-sm leading-6 text-muted-foreground">{description}</p>
    </div>
  );
}

function PrivacyItem({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <span className="mt-1 rounded-full bg-primary/10 p-1 text-primary" aria-hidden="true">
        <Check className="h-3 w-3" />
      </span>
      <span>{children}</span>
    </li>
  );
}
