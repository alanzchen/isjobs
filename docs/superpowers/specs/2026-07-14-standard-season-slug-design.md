# Standard Season Slug Design

Date: 2026-07-14

## Goal

Use one simple season identifier internally and derive the public academic-year label automatically.

The canonical slug is the four-digit starting year. For example, the 2026–2027 hiring season uses `2026` in storage, routes, filters, and internal APIs, while public interfaces display `2026-27`.

## Decisions

- A season slug is exactly four decimal digits, such as `2026`.
- Routes remain `/seasons/2026`; there are no aliases or redirects for display labels.
- Season filters and internal lookups continue using `2026`.
- A shared formatter derives `2026-27` from the slug. The ending year is the final two zero-padded digits of the following year.
- Interfaces that need a full title may render the derived label as `2026-27 Job Market`.
- Public display does not depend on manually keeping a stored season name synchronized with its slug.
- Existing season slugs are migrated from each record's `starts_on` year, then PostgreSQL enforces the four-digit format.

## Architecture

`src/lib/seasons.ts` will own the season-slug contract:

- a reusable validator or schema for exactly four digits;
- a formatter that converts a valid slug such as `2026` to `2026-27`;
- a full-name formatter that returns `2026-27 Job Market`.

Season presentation will use these helpers at the shared record or public-record mapping boundary so pages, navigation, exports, REST responses, and MCP responses receive the same derived display name. The database slug remains the lookup key. The existing stored `name` column can remain for schema compatibility, but it is not the source of truth for the standardized public label.

External season input will be validated before it reaches filtering or lookup logic. Invalid API filter values produce the existing validation-error response. Invalid season page and export route values use the existing not-found behavior.

Migration `0011_standard_season_slug.sql` derives every stored slug from the season's starting date. It aborts rather than guessing if multiple rows share a starting year, then validates constraints requiring both four digits and equality with the year of `starts_on`. Once migrated, internal formatters fail fast on invariant violations instead of falling back to stale stored labels.

## Testing

- Accept `2026` as a season slug.
- Reject `2026-27`, `26`, whitespace, signs, letters, and other non-four-digit values.
- Format `2026` as `2026-27` and a full title as `2026-27 Job Market`.
- Verify public season records and representative UI/API surfaces use the derived display name while URLs continue using `/seasons/2026`.
- Keep current-season resolution and season-scoped queries operating on the four-digit slug.
- Verify legacy stored slugs are normalized from `starts_on` and future non-four-digit slugs are rejected by PostgreSQL.

## Out of Scope

- Changing route shapes.
- Supporting alternate or legacy season slugs at runtime.
- Removing the existing `seasons.name` column.
