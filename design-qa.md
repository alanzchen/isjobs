# Mobile tracker design QA

## Scope

- Source truth: the user-provided mobile screenshot and the approved three-state ImageGen wireframe.
- Implementation viewport: 390 × 844 CSS pixels, dark theme, reduced motion.
- Verified states: empty tracker, populated List view with two applications, and authenticated menu open.
- Final combined comparison: `tmp/mobile-dashboard-qa-comparison-final.png` (ignored QA artifact).
- Final captures: `tmp/mobile-dashboard-qa-pass3/13-dashboard-tracker-list-mobile.png`, `14-dashboard-tracker-empty-mobile.png`, and `15-dashboard-menu-open-mobile.png` (ignored QA artifacts).

## Comparison results

- Layout and spacing: the workspace card is absent on mobile; Tracker and season stay above the fold; actions, view controls, and cards remain within the 390px frame without horizontal overflow. The global footer is below the first dashboard viewport.
- Typography: the heading, card titles, organization labels, badges, dates, and supporting copy retain the product type scale and remain readable without clipping. The current-season label fits in the compact selector.
- Colors and surfaces: dark product tokens, existing radii, borders, and accent colors are preserved. The selected Tracker row intentionally uses the product accent token seen in the original UI rather than inventing a new selection color.
- Icons and assets: visible controls use the existing Lucide icon family; no placeholder, CSS-art, or custom SVG substitutes were introduced.
- Copy: the empty state uses the approved explicit labels “Browse public jobs” and “Add private application.” Populated-state actions remain compact.
- Empty state: Board/List and Display controls are suppressed until applications exist, leaving one focused explanation and two actions.
- Populated state: List is the initial mobile view, two cards establish scan rhythm, and status, priority, deadline, and notes are visible in a compact hierarchy.
- Menu state: the drawer includes account context, complete role-aware Workspace navigation, the posting action, Site navigation, current theme, and sign out. Tracker is visibly selected and the background is dimmed.
- Accessibility: primary mobile controls are at least 44px tall; the drawer traps and restores focus through Radix Dialog; compact status and deadline metadata have screen-reader labels; native selects use 16px mobile text; reduced motion is honored by capture coverage.
- Responsive resilience: desktop/tablet navigation remains available from `sm` upward, while the drawer and compact tracker layout are mobile-only.

## Comparison history

1. Initial capture exposed light-only coverage, one populated card, no menu-open frame, footer noise in the first viewport, and shortened empty-state labels.
2. The next pass added dark mode, two realistic applications, the drawer capture, focused dashboard viewport height, and approved CTA copy. It also exposed a clipped visible “Current” season suffix.
3. The final pass widened the compact selector and verified all three states together against the wireframe. No P0, P1, or unresolved P2 visual findings remain.

## Interaction and code verification

- Targeted component, page, layout, and database-safety tests passed (49 tests).
- TypeScript, targeted ESLint, script syntax, and whitespace checks passed.
- Automated captures completed against a migrated disposable loopback database using synthetic users and data.
- Server responses for the captured journey completed without 5xx errors.
- The full `npm run check` release gate passed: ESLint (no errors), TypeScript, 875 tests, production build, and high-severity dependency audit (0 vulnerabilities).

final result: passed
