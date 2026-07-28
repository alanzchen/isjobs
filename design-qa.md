# AI edit suggestions design QA

## Evidence

- Source visual truth path:
  `ISJobs_AI_Edit_Suggestions_Handoff_Bundle.zip`
  - `isjobs_ai_edit_suggestions_handoff/ISJobs_AI_Edit_Suggestions_Desktop.png`
  - `isjobs_ai_edit_suggestions_handoff/ISJobs_AI_Edit_Suggestions_Mobile.png`
- Implementation screenshot path:
  - `.next/visual/implementation-desktop.png`
  - `.next/visual/implementation-mobile.png`
- Full-view comparison evidence:
  - `.next/visual/desktop-comparison.png`
  - `.next/visual/mobile-comparison.png`
- Viewport:
  - Desktop: `1440 × 1100` CSS pixels
  - Mobile: `390 × 844` CSS pixels
- Pixel dimensions:
  - Desktop source: `1440 × 2337`
  - Desktop implementation: `1440 × 2448`
  - Mobile source: `390 × 3535`
  - Mobile implementation: `390 × 3770`
- CSS size and density normalization:
  - Chromium captured both implementation views at `deviceScaleFactor: 1`.
  - Source and implementation widths already matched their CSS viewports, so no
    density resampling was needed.
- State:
  - Light theme, authenticated moderator, published synthetic job, two pending
    suggestions, evidence collapsed, no dialog open.
  - Ready fields are selected; conflicting dependency-group fields are disabled.
  - The implementation intentionally orders pending suggestions oldest first
    and fields by the authoritative domain field list, as required by the
    engineering handoff. The illustrative source image uses a different order.

## Findings

No actionable P0, P1, or P2 findings remain.

The final implementation preserves the source hierarchy, native ISJobs card and
token language, visible provenance, selectable field diffs, conflict warnings,
evidence disclosures, primary and destructive actions, edit-history placement,
and responsive single-column mobile layout.

Intentional integration differences are accepted:

- The production ISJobs header, footer, page width, mobile menu, and existing job
  actions replace the prototype-only shell.
- Pending suggestions use the specified oldest-first ordering even though the
  source mock places the newer ready suggestion first.
- Field rows use the canonical domain ordering from the handoff.
- Public edit history retains the existing application rendering rather than
  duplicating prototype-only presentation.

## Required fidelity surfaces

- Fonts and typography: the implementation uses the existing ISJobs font stack,
  weights, sizes, line heights, and text tokens. Headings, metadata, labels, and
  compact badges preserve the source hierarchy without truncation or overflow.
- Spacing and layout rhythm: card borders, compact radii, section gaps, field-row
  dividers, padding, and mobile stacking map to the existing product scale. The
  source and implementation differ in total page height because the live page
  includes the production shell and follows domain ordering, not because content
  is cropped.
- Colors and visual tokens: navy actions, muted blue-gray borders, neutral
  surfaces, emerald ready states, and amber conflict states use the application's
  semantic tokens with readable contrast.
- Image quality and asset fidelity: this flow has no photographic or raster
  product imagery. Visible interface symbols use the project's Lucide icon
  library; no emoji, text-glyph, handcrafted SVG, or CSS-drawn substitute was
  introduced.
- Copy and content: required moderator-only explanatory copy, source kind,
  confidence label, field counts, current/proposed values, rationale, evidence,
  safe-apply summary, and apply/decline wording are present. Dynamic timestamps
  are rendered as explicit UTC values in the live application.

## Focused region comparison evidence

A separate crop was not needed. The combined mobile comparison preserves the
suggestion panel at a one-to-one `390`-pixel width, making typography, spacing,
icons, field states, and controls directly readable. The desktop comparison was
used for overall composition and the mobile comparison for component-level
inspection.

## Comparison history

### Iteration 1

- Earlier finding: P2 — the deadline-policy row inherited a dependency-group
  conflict but displayed `Job changed since suggestion` and repeated a base
  value, implying that the policy itself had changed.
- Fix: detect a deadline-group-only conflict by comparing that field's current
  and captured base values, suppress the redundant base line, and display
  `Grouped with deadline`.
- Post-fix visual evidence:
  - `.next/visual/desktop-comparison.png`
  - `.next/visual/mobile-comparison.png`
- Post-fix result: the directly changed deadline remains labeled
  `Job changed since suggestion`; its unchanged dependent policy is labeled
  `Grouped with deadline`, matching the source semantics.

### Iteration 2

- Earlier findings: none.
- Fixes made: none.
- Post-fix visual evidence: the final combined desktop and mobile comparison
  files listed above.
- Post-fix result: no actionable P0, P1, or P2 mismatch.

## Interaction and browser checks

- Chromium browser-rendered evidence captured from
  `http://127.0.0.1:3101/jobs/teaching-faculty-information-systems-visual-fixture`.
- Primary interactions tested:
  - expand evidence and expose the supporting source;
  - open and dismiss the multi-field apply confirmation;
  - open and dismiss the decline dialog;
  - render desktop and mobile responsive states.
- Console errors checked. No application page errors remained. The capture
  excluded the existing missing `/favicon.ico` request and development-only
  Vercel analytics CSP messages because neither belongs to this feature.

## Open questions

- None.

## Implementation checklist

- [x] Match the source moderator-review hierarchy within the existing job page.
- [x] Preserve conflict-safe disabled states and grouped-field semantics.
- [x] Verify desktop and mobile rendering at equal source widths.
- [x] Exercise evidence, apply-confirmation, and decline-dialog interactions.
- [x] Check browser errors and responsive overflow.

## Follow-up polish

- No feature-blocking polish remains. Prototype-only shell differences should
  not be ported into the production page.

final result: passed
