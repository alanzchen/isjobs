import {
  getPublicPublishedJobBySlug,
  getPublicSeasonBySlug,
  getPublicUniversityBySlug,
  listPublicSeasons,
  listPublicUniversitiesPage,
  listPublicUniversityJobsPage,
} from "@/lib/public-data";
import {
  aboutPageContent,
  contactPageContent,
  informationPageMarkdown,
  privacyPageContent,
} from "@/lib/site-content";
import { formatSeasonLabel } from "@/lib/seasons";
import {
  safeExternalHttpUrl,
  type UniversityClassificationRecord,
  type UniversityProfileRecord,
} from "@/lib/university-records";

export type AgentMarkdownDocument = {
  body: string;
  canonicalPath: string;
  status: 200 | 404;
};

const siteOrigin = "https://isjobs.xyz";

export const llmsText = `# IS Jobs

> IS Jobs is a community-maintained database of academic Information Systems openings, with a public REST API, an OpenAPI 3.1 contract, an authenticated MCP server, page-bound WebMCP site tools, and optional private application tracking.

Use IS Jobs when an agent needs to find current or historical academic Information Systems jobs, compare structured public listings, follow an employer's original posting, submit a missing opening, propose an evidence-backed correction for human review, or manage a user's private tracker with explicit authorization. Public job reads require no account. Prefer the versioned REST API for deterministic HTTP access and MCP for interactive assistants that need scoped tools. Employer postings remain authoritative.

## When to use IS Jobs

- [Search published Information Systems jobs](${siteOrigin}/api/v1/jobs): Use for structured, unauthenticated job discovery with query, season, type, region, Carnegie research designation, limit, and offset filters.
- [Read the IS Jobs OpenAPI contract](${siteOrigin}/openapi.json): Use to generate clients or inspect exact request, response, authentication, and error schemas.
- [Connect to the IS Jobs MCP server](${siteOrigin}/mcp): Use when an AI assistant needs described tools, OAuth consent, evidence-backed corrections, submissions, or an authorized private tracker.
- [Open the current IS Jobs season](${siteOrigin}/jobs): In a compatible browser, use page-bound WebMCP tools to read or filter the visible results and, with a signed-in session, save a visible job to the private tracker.
- [Read the IS Jobs developer guide](${siteOrigin}/developers): Use for interface selection, self-service authentication, error recovery, and version lifecycle guidance.

## Public site

- [IS Jobs homepage](${siteOrigin}/): Project overview and current-season entry point.
- [Browse current jobs](${siteOrigin}/jobs): Human-readable public job search.
- [Browse universities](${siteOrigin}/universities): Cross-season university profiles and Carnegie classifications when available.
- [Browse job-market seasons](${siteOrigin}/seasons): Current and historical IS Jobs databases.
- [Submit a missing job](${siteOrigin}/jobs/new): Public contribution form; no account required.

## Trust and support

- [About IS Jobs](${siteOrigin}/about): Ownership, purpose, public-data model, and project boundaries.
- [Contact IS Jobs](${siteOrigin}/contact): Routes for listing corrections, software issues, access questions, and security-sensitive reports.
- [IS Jobs privacy information](${siteOrigin}/privacy): Public and private data boundaries, operator access, vendors, and security limits.

## Optional

- [Human-facing IS Jobs guide](${siteOrigin}/docs): Candidate, contributor, moderator, authentication, MCP, and privacy documentation.
- [XML sitemap](${siteOrigin}/sitemap.xml): Indexable canonical pages, universities, seasons, and published job records.
- [Public source repository](https://github.com/alanzchen/isjobs): Application source and public issue tracker.
`;

const homeMarkdown = `# IS Jobs

> A community-maintained database for the academic Information Systems job market, with optional private application tracking.

IS Jobs collects public academic Information Systems openings into season-specific databases. Candidates can search by position, university, department, job type, region, tenure-track status, or Carnegie research designation and then follow the original employer posting to verify requirements and deadlines. Carnegie covers U.S. institutions: matched schools outside R1/R2/RCU have no research designation, while non-U.S. or unmatched schools are explicitly unavailable. Public job discovery does not require an account.

## Public job discovery

- [Browse current jobs](${siteOrigin}/jobs)
- [Browse universities across seasons](${siteOrigin}/universities)
- [Browse current and historical seasons](${siteOrigin}/seasons)
- [Search structured jobs through REST](${siteOrigin}/api/v1/jobs)

## Contribute public information

Anyone can [submit a missing public job](${siteOrigin}/jobs/new). Signed-in contributors may attribute submissions to their display name or publish anonymously. Evidence-backed REST and MCP correction suggestions enter a human moderation queue and never update a listing automatically.

## Private workflow

An optional free account provides saved searches, contribution history, self-service API tokens, and a private application tracker. Tracker jobs, stages, notes, deadlines, and history are not included in public listings.

## For agents and developers

- [IS Jobs API, MCP & developer guide](${siteOrigin}/developers)
- [OpenAPI 3.1 document](${siteOrigin}/openapi.json)
- [MCP Streamable HTTP endpoint](${siteOrigin}/mcp)
- [Agent instructions](${siteOrigin}/llms.txt)

Employer postings remain the authoritative source. Verify each opportunity before applying.
`;

const docsMarkdown = `# How to use IS Jobs

> A practical guide to public academic Information Systems job discovery, private tracking, community contributions, moderation, authentication, REST, and MCP.

## Find jobs

Open [current jobs](${siteOrigin}/jobs), narrow results by text, type, region, tenure-track status, or Carnegie research designation, and open a listing for its original employer link. Carnegie covers U.S. institutions: matched schools outside R1/R2/RCU have no research designation, while non-U.S. or unmatched schools are explicitly unavailable. [Past seasons](${siteOrigin}/seasons) remain available for historical research, but their jobs may no longer be active.

## Track applications privately

A free account can save public jobs or private unlisted jobs to a personal tracker. Stages, deadlines, notes, and history are account-private. IS Jobs does not collect login email addresses, so users should retain at least one working passkey or password.

## Contribute and correct listings

Anyone can [submit a missing public job](${siteOrigin}/jobs/new). For automated corrections, request the least-privilege \`jobs:suggest\` scope and include a rationale plus one to five evidence links. Suggestions require moderator review. Direct editing uses \`jobs:edit\` and is limited to an owned submission or authorized moderation scope.

## Connect an agent

Use the [developer guide](${siteOrigin}/developers), [OpenAPI contract](${siteOrigin}/openapi.json), or [MCP endpoint](${siteOrigin}/mcp). Public REST reads require no token. Personal bearer tokens are created from account settings, while OAuth and MCP clients use interactive authorization and scoped consent.

## Privacy and support

Read [privacy information](${siteOrigin}/privacy), [project ownership and purpose](${siteOrigin}/about), and [contact routes](${siteOrigin}/contact) before storing sensitive information or reporting an issue.
`;

export const developersMarkdown = `# IS Jobs API, MCP, WebMCP & developer guide

> Machine interfaces and integration guidance for the IS Jobs academic Information Systems jobs database.

## Interfaces

- [REST API index](${siteOrigin}/api): Discover the current version, public jobs endpoint, OpenAPI contract, MCP server, token settings, and lifecycle policy.
- [Public jobs endpoint](${siteOrigin}/api/v1/jobs): Search published jobs without authentication.
- [OpenAPI 3.1 contract](${siteOrigin}/openapi.json): Exact REST operations, schemas, OAuth scopes, and errors.
- [MCP server](${siteOrigin}/mcp): Streamable HTTP tools with OAuth authorization.
- [WebMCP site tools](${siteOrigin}/developers#site-tools): Contextual tools registered by open season and signed-in tracker-detail pages.

## Authentication

Public job reads require no account or API key. Accounts are free and self-service. A signed-in user can create a scoped personal token in [API access settings](${siteOrigin}/dashboard/settings#api-access). OAuth clients use authorization code with PKCE, dynamic client registration, refresh rotation, and revocation. Use only the scopes an integration needs.

## Error recovery

REST failures return JSON with \`error.code\`, \`error.message\`, and \`error.resolution\`. Validation failures may add field details. Unexpected failures add a request ID. Unknown \`/api\` paths use the same JSON envelope.

## Version lifecycle

Stable REST operations use URL versioning under \`/api/v1\`. Compatible additions may ship within v1; breaking changes use a new major path. A deprecated stable version receives at least six months of migration time, standardized \`Deprecation\` and deprecation-link headers, and a \`Sunset\` header when shutdown is scheduled. No v1 operation is currently deprecated.

IS Jobs does not currently provide a separate write sandbox. Use public reads during development and avoid mutation operations until production intent is explicit.
`;

export async function getAgentMarkdown(pathname: string): Promise<AgentMarkdownDocument> {
  const canonicalPath = normalizePath(pathname);
  const staticBody = staticMarkdown(canonicalPath);
  if (staticBody) return { body: staticBody, canonicalPath, status: 200 };

  if (canonicalPath === "/universities") {
    const { universities, totalCount } = await listPublicUniversitiesPage({
      q: "",
      research: null,
      page: 1,
    });
    const links = universities.map((university) => {
      const research = university.researchClassification?.label ?? "Carnegie research classification not available";
      return `- [${escapeMarkdown(university.name)}](${siteOrigin}/universities/${encodeURIComponent(university.slug)}): ${escapeMarkdown(research)}; ${university.publishedJobCount} published ${university.publishedJobCount === 1 ? "opening" : "openings"} across ${university.publishedSeasonCount} ${university.publishedSeasonCount === 1 ? "season" : "seasons"}.`;
    }).join("\n");
    return {
      canonicalPath,
      status: 200,
      body: `# IS Jobs universities\n\n> Universities represented by canonical, published IS Jobs records across all job-market seasons.\n\nCarnegie Research Activity Designations and Institutional Classifications are separate dimensions. Missing classification data does not imply that a university is teaching-only.\n\n${links || "No universities with published IS Jobs records are currently available."}\n\n${totalCount > universities.length ? `This representation lists the first ${universities.length} of ${totalCount} universities. Use the [human-readable directory](${siteOrigin}/universities) to search and filter the complete directory.\n` : ""}`,
    };
  }

  const universityMatch = canonicalPath.match(/^\/universities\/([^/]+)$/);
  if (universityMatch) {
    const slug = decodeURIComponent(universityMatch[1]);
    const [university, jobsPage] = await Promise.all([
      getPublicUniversityBySlug(slug),
      listPublicUniversityJobsPage(slug, 1),
    ]);
    if (!university || !jobsPage) return notFoundMarkdown(canonicalPath);
    return {
      canonicalPath,
      status: 200,
      body: universityMarkdown(university, jobsPage.jobs, jobsPage.totalCount),
    };
  }

  if (canonicalPath === "/seasons") {
    const seasons = await listPublicSeasons();
    const links = seasons.map((season) =>
      `- [${escapeMarkdown(formatSeasonLabel(season.slug))}](${siteOrigin}/seasons/${encodeURIComponent(season.slug)}): ${escapeMarkdown(season.description || season.name)}`,
    ).join("\n");
    return {
      canonicalPath,
      status: 200,
      body: `# IS Jobs seasons\n\n> Current and historical academic Information Systems job-market databases.\n\n${links || "No public seasons are currently available."}\n`,
    };
  }

  const seasonMatch = canonicalPath.match(/^\/seasons\/(\d{4})$/);
  if (seasonMatch) {
    const season = await getPublicSeasonBySlug(seasonMatch[1]);
    if (!season) return notFoundMarkdown(canonicalPath);
    return {
      canonicalPath,
      status: 200,
      body: `# ${escapeMarkdown(formatSeasonLabel(season.slug))} IS Jobs\n\n> ${escapeMarkdown(season.description || season.name)}\n\nUse the [public jobs API](${siteOrigin}/api/v1/jobs?season=${encodeURIComponent(season.slug)}) to retrieve structured listings for this season, or open the [human-readable season page](${siteOrigin}${canonicalPath}). Employer postings remain authoritative.\n`,
    };
  }

  const jobMatch = canonicalPath.match(/^\/jobs\/([^/]+)$/);
  if (jobMatch && jobMatch[1] !== "new") {
    const slug = decodeURIComponent(jobMatch[1]);
    const job = await getPublicPublishedJobBySlug(slug);
    if (!job) return notFoundMarkdown(canonicalPath);
    const employerUrl = safeMarkdownUrl(job.url);
    const applicationUrl = job.applicationUrl ? safeMarkdownUrl(job.applicationUrl) : undefined;
    return {
      canonicalPath,
      status: 200,
      body: `# ${escapeMarkdown(job.positionName)} at ${escapeMarkdown(job.university)}\n\n> A published ${escapeMarkdown(job.seasonName)} listing in the IS Jobs academic Information Systems database.\n\n- University: ${escapeMarkdown(job.university)}\n- Department: ${escapeMarkdown(job.schoolDepartment || "Not provided")}\n- Job type: ${job.type.map(escapeMarkdown).join(", ")}\n- Region: ${escapeMarkdown(job.region)}\n- Tenure track: ${escapeMarkdown(job.tenureTrack)}\n- Posted: ${escapeMarkdown(job.postedOn || "Not provided")}\n- Deadline: ${escapeMarkdown(job.deadline || "Not provided")}\n- [Original employer posting](${employerUrl})${applicationUrl ? `\n- [Direct application page](${applicationUrl})` : ""}\n\nVerify all requirements and dates with the employer before applying. [Read this record through the API](${siteOrigin}/api/v1/jobs/${encodeURIComponent(job.slug)}).\n`,
    };
  }

  return notFoundMarkdown(canonicalPath);
}

function staticMarkdown(pathname: string): string | undefined {
  const pages: Record<string, string> = {
    "/": homeMarkdown,
    "/about": informationPageMarkdown(aboutPageContent),
    "/contact": informationPageMarkdown(contactPageContent),
    "/developers": developersMarkdown,
    "/docs": docsMarkdown,
    "/jobs": `# Browse IS Jobs\n\n> Search the current academic Information Systems job market.\n\nUse the [human job search](${siteOrigin}/jobs) or query [GET /api/v1/jobs](${siteOrigin}/api/v1/jobs) for structured records. Public reads require no token. Filter by \`q\`, \`season\`, repeated \`type\`, repeated \`region\`, repeated \`research\` (\`r1\`, \`r2\`, \`rcu\`, \`none\`, or \`unavailable\`), \`limit\`, and \`offset\`. Carnegie research designations cover matched U.S. institutions.\n`,
    "/jobs/new": `# Submit a job to IS Jobs\n\n> Add a missing academic Information Systems opening to the public community database.\n\nThe [public form](${siteOrigin}/jobs/new) requires the position, university, original employer URL, job type, and region. An account is optional. Automated clients can use [POST /api/v1/jobs](${siteOrigin}/openapi.json) with a bearer token carrying \`jobs:write\`. Successful submissions publish immediately; verify the source before submitting.\n`,
    "/privacy": informationPageMarkdown(privacyPageContent),
    "/sign-in": `# Sign in to IS Jobs\n\n> Access saved searches, self-service API tokens, contribution history, and a private application tracker.\n\nUse the [interactive sign-in page](${siteOrigin}/sign-in) with a passkey or username and password. Never send credentials to an agent or third-party integration. Connected tools use scoped bearer tokens or OAuth instead.\n`,
    "/sign-up": `# Create an IS Jobs account\n\n> Free self-service access to private tracking and scoped developer credentials.\n\nUse the [interactive account page](${siteOrigin}/sign-up). IS Jobs does not collect login email addresses and cannot recover a locked-out account by email, so retain a working sign-in method.\n`,
  };
  return pages[pathname];
}

function universityMarkdown(
  university: UniversityProfileRecord,
  jobs: Array<{
    slug: string;
    positionName: string;
    seasonName: string;
    schoolDepartment: string;
  }>,
  totalCount: number,
): string {
  const websiteUrl = safeExternalHttpUrl(university.website);
  const website = websiteUrl
    ? `\n- [University website](${safeMarkdownUrl(websiteUrl)})`
    : "";
  const jobLinks = jobs.map((job) =>
    `- [${escapeMarkdown(job.positionName)}](${siteOrigin}/jobs/${encodeURIComponent(job.slug)}) — ${escapeMarkdown(job.seasonName)}${job.schoolDepartment ? `; ${escapeMarkdown(job.schoolDepartment)}` : ""}`,
  ).join("\n");
  const additionalJobs = totalCount > jobs.length
    ? `\n\nThis representation lists the first ${jobs.length} of ${totalCount} published openings. Browse the [complete university history](${siteOrigin}/universities/${encodeURIComponent(university.slug)}) for pagination.`
    : "";

  return `# ${escapeMarkdown(university.name)}\n\n> A cross-season university profile based on canonical, published IS Jobs records.\n\n- Region: ${escapeMarkdown(university.region)}\n- Published openings: ${university.publishedJobCount}\n- Job-market seasons: ${university.publishedSeasonCount}${website}\n\n## Carnegie classifications\n\nResearch activity and institutional classification are separate dimensions. Missing research data does not imply that an institution is teaching-only.\n\n${classificationMarkdown("Research Activity Designation", university.researchClassification)}\n\n${classificationMarkdown("Institutional Classification", university.institutionalClassification)}\n\n## Published job history\n\n${jobLinks || "No published jobs are available."}${additionalJobs}\n`;
}

function classificationMarkdown(
  heading: string,
  classification: UniversityClassificationRecord | null,
): string {
  if (!classification) {
    return `### ${heading}\n\nCarnegie classification not available. IS Jobs does not infer a classification when no matched Carnegie record is available.`;
  }
  const sourceUrl = safeExternalHttpUrl(classification.sourceUrl);
  const details = [
    `- Classification: ${escapeMarkdown(classification.label)}`,
    `- Edition: ${classification.editionYear}`,
    sourceUrl
      ? `- Source: [${escapeMarkdown(classification.sourceName)}](${safeMarkdownUrl(sourceUrl)})`
      : `- Source: ${escapeMarkdown(classification.sourceName || "Not provided")}`,
  ];
  if (classification.publishedOn) {
    details.push(`- Published: ${escapeMarkdown(classification.publishedOn)}`);
  }
  if (classification.retrievedOn) {
    details.push(`- Retrieved: ${escapeMarkdown(classification.retrievedOn)}`);
  }
  if (classification.license) {
    details.push(`- License: ${escapeMarkdown(classification.license)}`);
  }
  return `### ${heading}\n\n${details.join("\n")}`;
}

function notFoundMarkdown(canonicalPath: string): AgentMarkdownDocument {
  return {
    canonicalPath,
    status: 404,
    body: `# 404: Page not found\n\nThe requested IS Jobs path does not exist or is no longer public.\n\n- [IS Jobs sitemap](${siteOrigin}/sitemap.xml)\n- [Agent instructions](${siteOrigin}/llms.txt)\n- [IS Jobs developer guide](${siteOrigin}/developers)\n- [Browse public jobs](${siteOrigin}/jobs)\n`,
  };
}

function normalizePath(pathname: string): string {
  if (!pathname || pathname === "/") return "/";
  return `/${pathname.replace(/^\/+|\/+$/g, "")}`;
}

function escapeMarkdown(value: string): string {
  return value.replace(/([\\`*_[\]<>#])/g, "\\$1").replace(/\r?\n/g, " ");
}

function safeMarkdownUrl(value: string): string {
  const safeUrl = safeExternalHttpUrl(value);
  return safeUrl ? new URL(safeUrl).href.replace(/\)/g, "%29") : "#";
}
