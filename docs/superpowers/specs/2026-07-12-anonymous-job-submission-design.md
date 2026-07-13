# Anonymous Job Submission Design

## Goal

Allow visitors to submit jobs without creating an account. Public submissions from guests and signed-in users publish immediately. Signing in provides contribution recognition through submission history and public display-name credit.

## Routes and User Experience

- Add a public `/jobs/new` page and point public “Submit a job” links to it.
- Keep `/dashboard/jobs/new` for the existing dashboard and private-tracker workflow.
- Show the standard job fields to guests and signed-in users.
- Show a sign-in nudge to guests explaining that signing in records the contribution in their submission history and displays their name publicly.
- Show “Keep private” to everyone. Disable it for guests and explain, with a sign-in link, that private tracking requires an account.
- Enable “Keep private” for signed-in users. When selected, create only a private tracker entry and do not publish a job.
- Let signed-in users choose “Submit anonymously.” This retains account ownership and submission history but suppresses their public display name.
- Treat guests as anonymous automatically; they do not need an additional anonymity control.
- Redirect successful public submissions to the newly published job page.

## Submission and Publication Flow

The public page loads the current user when a session exists and passes the minimum account state needed by the form. The submission action uses an optional actor instead of requiring authentication.

For a public submission:

1. Resolve the current season and university.
2. Validate the submitted fields with the existing schema.
3. Run the existing duplicate checks.
4. Create the job with `published` status for both guests and signed-in users.
5. Store `submitted_by` as `null` for a guest or as the user ID for a signed-in contributor.
6. Mark guest submissions anonymous. Honor the anonymity choice for signed-in submissions.
7. Revalidate public job and season pages, then redirect to the job detail page.

For a private submission, require a signed-in user on the server even though the guest control is disabled in the browser. A forged guest request that selects “Keep private” returns a recoverable sign-in-required error and creates no record.

## Public Recognition and Privacy

Public job records expose an optional `submitterName` derived from the associated account only when `submitter_anonymous` is false. They never expose the submitter’s email address, account ID, role, or other account fields.

The job detail page displays the contributor’s name when `submitterName` exists. Anonymous and guest jobs omit contributor credit. Signed-in submissions remain visible in the contributor’s private submission history even when public credit is suppressed.

## Architecture

Use one shared validation and persistence pipeline with an optional actor. This avoids a synthetic guest account and avoids duplicating the guest and member submission paths.

The workflow result and persistence query accept nullable submitter ownership. Audit logging accepts a nullable actor for guest publication while retaining the job ID, action, status, and anonymous flag. Existing database support for nullable `jobs.submitted_by` is reused; no sentinel user is introduced.

The public form receives an explicit mode or capability state so it can:

- hide the guest anonymity checkbox because anonymity is automatic;
- show the signed-in anonymity checkbox;
- disable and explain private tracking for guests; and
- keep private tracking functional for signed-in users.

The dashboard route retains its existing account-specific behavior unless it reuses presentation pieces that do not alter that behavior.

## Validation, Errors, and Moderation

- Preserve field/schema validation, canonical URL handling, and duplicate detection.
- Preserve safe form values after recoverable validation errors.
- Preserve correlation references for unexpected errors without leaking infrastructure details.
- Enforce the private-tracker authentication boundary in the server action.
- Keep moderator archive and removal capabilities unchanged so immediately published jobs can be removed afterward.

## Testing

Use test-driven development for each behavior. Coverage includes:

- guests can render and submit the public form without authentication;
- guest submissions publish immediately with no owner and no public credit;
- signed-in public submissions publish immediately, retain ownership, and expose display-name credit;
- signed-in anonymous submissions retain ownership but suppress public credit;
- the private-tracker option is disabled for guests and includes a sign-in explanation;
- forged guest private-tracker requests fail without persistence;
- signed-in private-tracker submissions still create only an application entry;
- public serialization exposes only the optional display name, never private account identifiers;
- duplicate, validation, redirect, and unexpected-error behavior remains intact; and
- existing dashboard submission and moderation tests remain green.

## Out of Scope

- CAPTCHA, rate limiting, reputation scoring, and pre-publication moderation.
- Contributor badges, leaderboards, or aggregate contribution statistics.
- Public email addresses or public account profile pages.
- Changes to moderator archive and rejection workflows.
