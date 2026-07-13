# University Autocomplete Design

## Goal

Replace the submission form's static browser datalist with a complete, accessible university autocomplete that searches the full university database while preserving free-text entry for new institutions. Ship the change to production and verify it on the live public form.

## Current Problem

Both job-submission pages fetch `listUniversityOptions()` once and pass at most 20 arbitrarily UUID-ordered universities to a native `<datalist>`. The form never calls the existing `/api/universities?q=...` endpoint, so typing cannot search beyond that initial batch. Native datalist presentation also varies across browsers and does not provide reliable loading, empty, error, or alias-match feedback.

## Chosen Approach

Build a focused first-party React combobox around the existing university search API. This avoids adding a component-library dependency, keeps the implementation aligned with the project's small UI primitive set, and gives the form explicit control over asynchronous and accessible interaction states.

The alternatives are rejected for these reasons:

- Keeping the native datalist cannot provide full-database search or consistent interaction feedback.
- Adding a general combobox library would add dependency and styling overhead for one bounded use case.

## Component Boundary

Create `src/components/university-combobox.tsx` as the only owner of search and suggestion interaction. It consumes the normal input attributes needed by `JobSubmissionForm`, an optional initial option list, and the existing `UniversityOption` shape. It continues to submit a standard form field named `university`, so the server action and validation contract do not change.

`JobSubmissionForm` replaces its inline input and datalist with this component. Both public and dashboard submission pages keep supplying their initial server-rendered options, which provides useful suggestions before a query and a graceful fallback if client search fails.

## Search Data Flow

1. The user focuses the field or changes its text.
2. The component immediately filters the server-provided initial options for responsive local feedback.
3. For trimmed queries of at least two characters, it waits 250 milliseconds and requests `/api/universities?q=<encoded query>`.
4. The endpoint searches canonical name, city, state/province, country, and university aliases and returns at most 20 `UniversityOption` records.
5. The newest successful response replaces the displayed suggestions. An `AbortController` cancels obsolete requests so an older response cannot replace newer results.
6. Selecting an option writes its canonical university name into the form field and closes the popup. The existing server action resolves the name or alias to `university_id`, canonical name, and region.
7. Text that is not selected remains a valid free-text university value, preserving the new-institution workflow.

The API will rank exact and prefix name matches ahead of substring, location, and alias matches, then order alphabetically for deterministic results. Empty queries may still return a deterministic initial list, but the client will not issue empty-query requests.

## Interaction and Accessibility

Use the ARIA combobox pattern:

- The text field has `role="combobox"`, `aria-autocomplete="list"`, `aria-expanded`, `aria-controls`, and `aria-activedescendant` while an option is active.
- The popup has `role="listbox"`; each result has `role="option"` and `aria-selected`.
- Arrow Down and Arrow Up open the popup and move the active option.
- Enter selects the active option without submitting the outer form.
- Escape closes the popup without changing the typed value.
- Mouse selection occurs on pointer down so input blur cannot dismiss the popup first.
- Focus opens available suggestions; blur closes them after selection events complete.

Each option shows the canonical name, location, and region. Alias matches include a `Matched alias: ...` annotation. The popup explicitly communicates loading, no matches, and temporary search failure. The field remains usable as free text during API failure.

## Error and Race Handling

- Abort the prior request whenever the query changes or the component unmounts.
- Ignore aborted-request errors.
- Associate each request with the current query and accept results only for that query.
- On a non-abort failure, retain locally filtered initial options when available and show a concise retry-on-type message.
- Do not clear user input because of network errors or empty results.

## Server Query

Keep `/api/universities` public and read-only. Update `listUniversityOptions(query)` ordering so matches are useful and deterministic:

1. exact canonical name;
2. canonical-name prefix;
3. canonical-name substring;
4. alias match;
5. location match;
6. canonical name alphabetically.

The existing case-insensitive bounded search and 20-result limit remain. No schema migration is required.

## Testing

Add focused component tests before implementation that prove:

- typing a two-character query performs a debounced encoded API request;
- loading and returned results are displayed;
- alias and location metadata render;
- keyboard navigation and Enter select a canonical name;
- Escape closes without selection;
- stale requests are aborted and cannot win;
- empty results and request failures are communicated while free text remains intact;
- queries shorter than two characters do not fetch;
- the university field retains its form name, required constraint, length limits, and error attributes.

Update query tests to prove relevance ordering. Run the focused tests during red-green development, then run the complete `npm run check` gate. Perform local desktop and mobile browser checks before publishing.

## Deployment and Production Verification

Commit the implementation on `main`, push it to `origin/main`, and wait for GitHub Actions on the exact commit. Deploy Coolify application `wo0kskc840k00k0ssskkkkg8` without forcing an unrelated rebuild. Verify the terminal deployment is for the pushed commit and reports healthy.

On `https://isjobs.cool.zenan.ch/jobs/new`, verify at desktop and mobile widths that:

- a university absent from the former arbitrary initial 20 appears when searched;
- mouse and keyboard selection work;
- canonical name, location, region, and alias information render correctly;
- free text remains enterable;
- loading, empty, and error behavior do not break the form;
- there is no horizontal overflow or unexpected browser error.

Record the commit, CI run, Coolify deployment UUID, health result, live checks, and rollback commit in the existing non-secret IS Jobs operations history.
