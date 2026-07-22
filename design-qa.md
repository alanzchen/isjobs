# Design QA — Compact job actions

**Comparison target**

- Source visual truth: `tmp/design-qa/option-2.png` (selected Product Design Option 2).
- Browser-rendered implementation: `tmp/design-qa/actions-focus.png`.
- Full-page context: `tmp/design-qa/home-rest.png`.
- Viewport: 1440 × 1024 CSS pixels, light theme, desktop table, editable untracked job, Edit focused.
- Source pixels: 1207 × 1303. The generated concept represents a nominal 332 × 358 component crop.
- Implementation pixels: 332 × 323 at device scale factor 1. The comparison uses the shared 332px component width and the same focused interaction state; the implementation contains one additional live-data row.

**Findings**

- No actionable P0, P1, or P2 differences remain.
- Fonts and typography: the implementation retains the app's existing sans-serif family, weights, and compact table scale; the `Actions` header and tooltip hierarchy match the selected concept.
- Spacing and layout rhythm: both controls measure 36 × 36 CSS pixels, share a one-pixel divider overlap, remain on the same row, and form a 71px connected group. Row density and right alignment are preserved.
- Colors and visual tokens: borders, focus ring, foreground, background, and tooltip colors use the existing IS Jobs semantic tokens and visually match the concept's restrained navy/gray treatment.
- Image quality and asset fidelity: the interface uses the existing Lucide icon library for the pencil and list-plus symbols. No raster placeholders, custom SVGs, CSS drawings, or generated assets are used in the production UI.
- Copy and content: `Actions`, `Edit listing`, and `Add to tracker` are present in the intended states. Contextual screen-reader labels retain the job title.
- Affordances and accessibility: Edit exposes its tooltip on focus; pressing Tab moves to Track and exposes `Add to tracker`. Browser measurement confirmed both controls are 36px square, aligned at the same y-coordinate, and do not wrap.

**Open Questions**

- None.

**Implementation Checklist**

- [x] Connected icon-only Edit and Tracker controls.
- [x] Visible hover/focus tooltips with programmatic descriptions.
- [x] Keyboard focus progression across both controls.
- [x] Responsive no-wrap behavior in the minimum action-column width.
- [x] Browser page load, meaningful content, Next.js overlay, page errors, and console checked.

**Comparison History**

- Initial focused comparison: no P0/P1/P2 findings. The first implementation capture passed without a corrective visual iteration.
- Browser verification: page loaded with meaningful content, no Next.js error overlay, and no page errors. Development analytics emitted two expected offline script-load notices; they do not affect the component.

**Follow-up Polish**

- [P3] The concept includes a small decorative tooltip pointer. The implementation keeps the existing app's simpler tooltip surface; this does not affect clarity or interaction.

final result: passed
