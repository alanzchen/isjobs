# Design QA: Job detail action band

## Comparison setup

- Source visual truth: attached Option 3 desktop/mobile concept board, inspected as a temporary local QA artifact and not committed
- Desktop implementation: temporary browser capture of the rendered job detail page, inspected during QA and not committed
- Mobile implementation: temporary browser capture of the rendered responsive page, inspected during QA and not committed
- Mobile menu state: temporary browser capture with the job action menu open, inspected during QA and not committed
- Route: `/jobs/assistant-professor-information-systems-university-of-minnesota-sample-1`
- Viewports: desktop `1440 x 1000` CSS px; mobile `390 x 844` CSS px
- Pixels and density: source `1536 x 1024` px design board at 1x; desktop implementation `1440 x 1000` px at `devicePixelRatio: 1`; mobile implementation `390 x 844` px at `devicePixelRatio: 1`. The source is a combined desktop/mobile concept board rather than a browser capture, so comparison used its content frames and action regions instead of treating the board dimensions as a CSS viewport.
- State: light theme. The implementation capture is signed out and uses a local sample listing; the source shows an authorized contributor with a different listing. Authentication-dependent labels (`Sign in to track` versus `Save to tracker`) and the absence of `Edit listing` in the signed-out capture are expected state differences. Unit coverage verifies the signed-in save and authorized edit states.

## Full-view comparison evidence

The desktop implementation preserves the source hierarchy: contextual back link, full-width title block, a distinct edge-to-edge action band, primary apply action anchored on the right, two-column metadata, and quieter provenance/history content below. The mobile implementation changes the band to a full-width primary apply action followed by two equal-width secondary controls, then collapses metadata to one column. No horizontal overflow was present at the mobile viewport.

## Focused region comparison evidence

The action strip and mobile overflow menu were inspected at readable size. Desktop controls align on one baseline and use the intended primary/secondary/quiet hierarchy. Mobile controls measure `44px` high, maintain equal secondary widths, and the menu opens below its trigger without clipping. The original-posting link keeps its external-link affordance and secure `_blank` relationship. Keyboard focus reaches the native summary control and Space toggles it.

## Findings

- No actionable P0, P1, or P2 differences.
- Fonts and typography: the existing application sans-serif stack, weights, line heights, and responsive title wrapping preserve the reference hierarchy. The title wraps naturally on mobile without truncation.
- Spacing and layout rhythm: card insets, band borders, control gaps, metadata rhythm, and responsive stacking are consistent with the source direction. The implementation is intentionally denser than the concept board to match the existing product shell.
- Colors and visual tokens: the navy primary, pale secondary, quiet link treatment, borders, and muted band background use existing semantic tokens and retain sufficient contrast.
- Image quality and asset fidelity: this screen has no photographic or raster assets. Existing Lucide vector icons are sharp and match the source's bookmark, edit, chevron, back, and external-link affordances.
- Copy and content: `Apply on employer site`, `Save to tracker`, `View original posting`, `Edit listing`, `More actions`, and the season-aware back label follow the selected design. Signed-out copy is intentionally `Sign in to track`.

## Open questions

- None.

## Implementation checklist

- [x] Keep apply as the singular primary action.
- [x] Move supporting actions into a full-width band.
- [x] Collapse original/edit actions into the mobile overflow menu.
- [x] Preserve 44px mobile touch targets and prevent horizontal overflow.
- [x] Verify desktop, mobile, menu interaction, page errors, and console output.

## Follow-up polish

- No blocking or P3 visual refinements identified.

## Comparison history

- Pass 1: no P0/P1/P2 findings; no visual fixes were required after the rendered comparison.

## Browser verification

- Meaningful page content rendered and the job action links had the expected destinations.
- Primary interactions tested: responsive layout, mobile overflow toggle, and keyboard toggle.
- Next.js error overlays: none.
- Page errors: none.
- Console errors: none; development-only React DevTools informational messages were present.

final result: passed
