# Unified Submission Options Design

## Goal

Make the submission-options area read as one coherent control group. Recognition, anonymity, and privacy should use the same card treatment, while the available choices still adapt clearly to authentication state and submission context.

## Visual Structure

Keep the existing bordered submission-options container, heading, and short explanatory copy. Inside it, render every option or account prompt as a consistent card with the same border, background, padding, title, supporting text, and disabled treatment.

Remove the separate blue sign-in callout. For signed-out visitors, replace it with a full-width recognition card containing:

- the title “Get recognition”;
- supporting text explaining that signing in adds the contribution to submission history and provides public credit; and
- a compact “Sign in” action that returns the visitor to `/jobs/new` after authentication.

The “Keep private” card uses the same structure. For signed-out visitors it remains visibly disabled, includes a lock indicator, and states that sign-in is required. Its disabled appearance must not obscure the explanation.

The footer contains only the submission button for the public form, aligned right on wider screens and full width on mobile. The introductory copy remains the single place explaining that public submissions appear immediately.

## Authentication States

### Signed-out public submission

Show two full-width cards in a vertical stack:

1. “Get recognition,” with an active sign-in link.
2. “Keep private,” disabled and marked as requiring sign-in.

Guests remain anonymous automatically, so no anonymity checkbox appears.

### Signed-in public submission

Show two selectable cards:

1. “Submit anonymously,” which suppresses public name credit while retaining submission history.
2. “Keep private,” which saves only to the user’s tracker and skips the public listing.

Place the cards in two columns on wider screens and stack them on mobile.

### Dashboard submission

Keep the existing dashboard choices and publication guidance. Reuse the unified selectable-card presentation without changing dashboard behavior or permissions.

## Interaction and Accessibility

- The entire selectable card remains associated with its checkbox and is clickable when enabled.
- The disabled private card uses a native disabled checkbox so it cannot be selected through pointer or keyboard input.
- The recognition card is informational rather than a checkbox. Its sign-in link is a normal keyboard-focusable link with a visible focus state and sufficiently descriptive surrounding text.
- Disabled styling preserves readable contrast and does not rely on color alone; the lock indicator and explanatory copy communicate the restriction.
- Cards must not cause horizontal overflow at mobile widths.
- Existing form values, validation messages, and server-side authentication enforcement remain unchanged.

## Component Design

Extract or generalize the current option-card presentation so selectable cards, the recognition prompt, and the disabled private option share a single visual shell. Keep semantic controls explicit inside that shell rather than simulating checkbox behavior on the recognition prompt.

The component API should distinguish content and state from layout. Authentication-state branches decide which cards render; the shared card component owns consistent spacing, borders, disabled styling, and responsive sizing.

## Testing

Add or update component tests to verify:

- signed-out public forms render “Get recognition” with the sign-in return URL;
- the old standalone sign-in callout copy is removed;
- signed-out forms render a disabled “Keep private” card with a sign-in-required explanation;
- guests do not see “Submit anonymously”;
- signed-in public forms render the two selectable options without the recognition prompt;
- dashboard option behavior and guidance remain intact;
- public footer copy is not duplicated; and
- the university and department alignment fix remains covered.

Run the focused component tests, the full project check, and a desktop/mobile visual verification before deployment.

## Out of Scope

- Changes to submission persistence, attribution rules, authentication, or private-tracker authorization.
- New account, profile, or recognition features.
- Changes to fields outside the submission-options and existing institution-alignment fixes.
