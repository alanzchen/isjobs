# Mobile Deadline Policy Design QA

## Evidence

- Source visual truth: `tmp/design-qa/reference-mobile.png`
- Browser-rendered implementation: `tmp/design-qa/priority-deadline-mobile.png`
- Combined comparison: `tmp/design-qa/priority-deadline-comparison.png`
- Route: deployed `/jobs/new` preview
- State: dark theme; mobile deadline set to August 15, 2026; deadline-policy sheet open; `Priority, then rolling` selected
- CSS viewport: 390 × 844
- Implementation pixels: 390 × 844 at device scale factor 1
- Source pixels: 852 × 1846, normalized to 390 × 844 for comparison
- Comparison layout: implementation on the left; source visual on the right
- Focused region: not needed because each side of the combined comparison remains at the 390 × 844 target size and the sheet typography, radio controls, dividers, and button are legible at 1:1.

## Findings

No actionable P0, P1, or P2 differences remain.

- Fonts and typography: the implementation preserves the existing Geist-based product typography, with matching hierarchy and readable wrapping in both option descriptions.
- Spacing and layout rhythm: sheet height, edge treatment, handle, option spacing, dividers, and safe-area padding match the lightweight mobile direction without crowding or horizontal overflow.
- Colors and visual tokens: the final dark scrim dims the form instead of lightening it; sheet, divider, muted copy, selected radio, and primary button use the product tokens consistently.
- Image quality and asset fidelity: this state contains no new raster imagery. Existing product branding and library icons remain sharp; no placeholder or hand-drawn replacement assets were introduced.
- Copy and content: title, option names, explanations, and Done action match the selected design direction.
- Accessibility and interaction: the sheet exposes a dialog title and description, a named radio group, checked state, and a full-width Done action. Selecting Done persisted `deadlineIsPriority=true`; the compact trigger updated to `Priority, then rolling`.

## Comparison History

1. Initial pass found two P2 polish issues: the dark-mode overlay lightened the underlying page, and the bordered radio group made the transient sheet feel heavier than the selected direction.
2. Fixes: changed the overlay to a true black dimming scrim and removed the radio-group perimeter border while retaining a single divider.
3. Post-fix evidence: `tmp/design-qa/priority-deadline-mobile.png` and `tmp/design-qa/priority-deadline-comparison.png`. The final sheet is visually lighter, the underlying form recedes correctly, and all option copy remains readable.

## Verification

- Primary interaction tested: set deadline → open policy sheet → select priority policy → close with Done.
- Persisted form value: `deadlineIsPriority=true`.
- Responsive check: no horizontal overflow at 390 × 844.
- Console check: no application errors or warnings after clearing the earlier Vercel login-page console.
- Focused component test and TypeScript check passed after the visual refinement.

## Follow-up Polish

- P3: native radio rendering varies slightly by browser, but the control remains clear and accessible and does not warrant a custom visual control.

final result: passed
