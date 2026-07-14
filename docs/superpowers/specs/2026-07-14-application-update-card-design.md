# Application Update Card Design

## Goal

Make the tracker detail page's status-and-note form immediately understandable and remove the excess visual space around its action.

## Scope

This change is limited to `ApplicationStatusForm` on the private tracker detail page. Status options, note validation, server actions, feedback behavior, and timeline rendering remain unchanged.

## Design

Render the form as one compact, bordered card with a semantic section heading:

- Heading: **Add update or note**
- Supporting text: **Record a status change or add context to the timeline.**
- Action label: **Save update**

Action feedback appears directly below the heading and supporting text so success and error messages remain associated with the form.

The Status and Note controls remain side by side on large screens and stack on smaller screens. The submit button moves into the main content grid, aligned to the bottom-right on large screens and full width on small screens. The separate full-width footer and its excess empty space are removed.

## Accessibility

Use an `h2` for the form heading so the tracker detail page has a clear section hierarchy. Preserve the existing explicit labels, live feedback roles, pending state, disabled state, and keyboard-native form controls.

## Testing

Update the component test first to require the new heading, supporting text, and **Save update** button label. Verify the test fails before changing the component, then implement the compact layout and run the focused test followed by the broader test and lint checks.

## Acceptance Criteria

- The form section is titled **Add update or note**.
- The purpose of the section is explained in one short sentence.
- The submit action reads **Save update**.
- The submit button no longer sits in a separate full-width footer.
- Desktop and mobile layouts remain usable without changing application update behavior.
