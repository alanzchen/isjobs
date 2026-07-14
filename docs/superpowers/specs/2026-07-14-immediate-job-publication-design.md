# Immediate Job Publication Design

## Goal

Publish every newly submitted public job immediately, regardless of whether it is submitted through the public form, signed-in dashboard, REST API, or MCP. A submission explicitly saved with “Keep private” remains a private tracker entry and does not create a public job.

## Publication Flow

The shared job-submission workflow is the single publication-policy boundary. Every call that creates a job record returns a submission with `published` status and the `job.published.direct` audit action. The workflow continues to validate fields, normalize job data, detect duplicates, retain signed-in ownership, and honor anonymous attribution.

The optional `publishImmediately` input and role-based pending branch are removed because publication is no longer caller- or role-dependent. Callers cannot accidentally create a pending job by omitting a flag.

The browser action continues to handle “Keep private” before invoking the public-job workflow. That path creates only an application record for the signed-in user. All other valid form submissions create a published job and redirect to its public detail page.

Authenticated REST and MCP submissions use the same shared workflow. Their successful responses therefore contain `published` status and a canonical public job permalink immediately after persistence.

## Existing Records and Moderation

Existing pending records are not migrated or automatically published. The pending status remains in the data model so historical records can still be represented, and existing moderation actions remain available for pending, rejected, published, and archived records. Moderators can continue rejecting or archiving inappropriate jobs after publication.

## User Interface and Documentation

Submission-page copy must state that valid public submissions appear immediately. Dashboard copy must no longer mention pre-publication moderation. API documentation must describe authenticated submissions as immediately published rather than role- or moderation-dependent.

No new visual treatment is required. Existing success redirects, public job pages, and private-tracker controls are reused.

## Error Handling

Existing validation, university resolution, duplicate detection, persistence-error handling, and safe correlation references remain unchanged. Immediate publication does not bypass these checks. A forged guest request for “Keep private” still fails without creating either a job or tracker record.

## Testing

Implementation follows test-driven development:

- Update the shared workflow test first to require a regular member submission without any publication flag to be `published` with the direct-publication audit action.
- Update the dashboard action test first to require a normal signed-in submission to persist a published job and redirect to `/jobs/<slug>`.
- Update the REST/MCP service test first to require authenticated submissions to persist and return a published job with a canonical public permalink.
- Retain coverage proving “Keep private” creates only a tracker entry and public guest submissions remain immediately published.
- Run focused tests, then the full lint, typecheck, test, and build verification appropriate to the repository.

## Out of Scope

- Publishing or otherwise changing existing pending records.
- Removing status values, moderation routes, or moderator archive/reject capabilities.
- Changing duplicate detection, validation rules, attribution, authentication, or private-tracker behavior.
- Adding CAPTCHA, rate limiting, reputation systems, or other moderation controls.
