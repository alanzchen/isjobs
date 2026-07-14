# Local Time Displays Design

Date: 2026-07-14

## Goal

Make every user-facing display of an instant use the browser or device's local timezone automatically, without adding an account-level timezone setting or briefly showing the server's timezone.

## Selected Approach

Add one shared client component for semantic, hydration-safe timestamp rendering. The component will format timestamps with the browser's `Intl.DateTimeFormat` defaults after hydration. Server output will use a neutral placeholder because a first request does not contain the browser timezone.

This approach is preferred over a timezone cookie, which is unavailable on the first request and requires synchronization, and an inline timestamp-rewriting script, which would duplicate React rendering behavior and add brittle pre-hydration DOM mutation.

## Scope

Use the shared component for every current user-facing value that represents an instant:

- API and OAuth token creation, expiry, last-use, and revocation timestamps;
- private tracker timeline event timestamps;
- public job freshness timestamps;
- submission creation timestamps; and
- tracker-record creation timestamps.

True calendar dates, including job and application deadlines, remain unchanged. A deadline such as `2026-10-01` describes the same calendar day everywhere and must not shift across timezones.

API, MCP, OpenAPI, database, import, and audit timestamp values remain canonical ISO timestamps. This change affects presentation only.

## Component Design

Create a focused client component that accepts an ISO timestamp and a display variant:

- `dateTime` renders a medium date, short time, and short timezone name;
- `date` renders a medium date resolved in the same local timezone.

The component owns the semantic `<time>` element and preserves the original timestamp in its `dateTime` attribute. It will:

1. render a neutral placeholder during server rendering and the first client render;
2. switch to the browser-formatted value after hydration;
3. omit an explicit `timeZone` option so `Intl.DateTimeFormat` selects the browser or device timezone; and
4. display the original value if it cannot be parsed, rather than throwing during page rendering.

English month-name formatting remains consistent with the existing interface. Full timestamps include a short timezone suffix, for example `Jul 14, 2026, 7:00 AM CDT`, so the applied zone is visible. Date variants omit the suffix while still deriving the calendar date in the local zone.

## Integration

Replace the existing forced-UTC and server-local formatters on the five timestamp surfaces with the shared component. Timestamp-derived creation dates must receive the complete ISO value; callers must no longer truncate them with `slice(0, 10)` before formatting.

Existing empty metadata labels such as `Never`, `Not revoked`, and `Unknown` remain the responsibility of their current callers. Existing status calculations continue comparing the underlying timestamp with `Date.now()` and are not presentation behavior.

## Accessibility And Hydration

The server and initial client render must match to avoid hydration warnings. The neutral placeholder must not claim a timezone or calendar date before the browser can resolve one. Once mounted, the component exposes readable localized text inside valid `<time dateTime="…">` markup.

No timezone picker, cookie, geolocation lookup, network request, or new dependency is introduced.

## Testing

Development follows red-green-refactor cycles:

- add focused component tests that prove an instant crosses to the preceding local calendar day in a timezone west of UTC;
- prove full timestamps include the local time and short zone while date variants use the local calendar date;
- prove the formatter does not force UTC and invalid values fail safely;
- update each affected surface test to require semantic local-time rendering and complete ISO input; and
- run lint, TypeScript, the full Vitest suite, and the production build.

## Acceptance Criteria

- Every current user-facing instant is formatted in the browser or device timezone.
- No user-facing formatter hard-codes UTC.
- Full time displays include a short local timezone name.
- Date-only views derived from timestamps use the local calendar date.
- Calendar-only deadlines never shift by timezone.
- Server rendering does not expose the deployment server's timezone or cause hydration mismatches.
- ISO values and application behavior outside presentation remain unchanged.
