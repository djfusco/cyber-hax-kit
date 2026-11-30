# Accessibility audit (WCAG 2.0 AA)

Done 30 November 2026, following the `hax-a11y-audit` skill (read-only review),
plus automated checks with axe-core 4.10.2. axe was used for testing only and is
never shipped.

## 📊 WCAG 2.0 AA diagnostics

| Surface | Automated (axe, wcag2a + wcag2aa) | Manual review |
|---|---|---|
| Wizard, steps 1 to 4 (light) | 0 violations | Pass |
| Wizard (dark): colour pairs computed from the CSS tokens | All ≥ 4.5:1 text, ≥ 3:1 UI (lowest: 3.64 for borders) | Pass |
| Workbench in local HAX: Start here, AI choices, lab 1 hints, lab 3 tasks and check, Troubleshooting | 0 violations in generated content | Pass |
| HAX's own editor chrome | 1 violation (`aria-required-attr` on `super-daemon-search`) | Upstream issue, not Kit content |

## 🔍 Findings and how the Kit meets them

- **Labels and focus.** Every wizard control has a visible label or a legend. The
  focus ring is a 3px DDD keystone-yellow outline plus a navy shadow, visible on
  both themes. All targets are at least 44px tall.
- **Steps.** The stepper marks the current step with `aria-current="step"`, bold
  text and an underline, not colour alone. Moving between steps sends focus to the
  step's heading.
- **Labs that can't run.** These are disabled and also shown with a dashed border,
  a diagonal hatch and a ⊘ marker, with the reason linked by `aria-describedby`.
  This follows PRAW's meaning channels: colour is never the only signal.
- **Results.** Results and checker output are announced in `aria-live` regions,
  and each carries its own icon and words. The colours are green for OK and purple
  for a problem, never red, as HAX requires.
- **Reduced motion.** Transitions only run under
  `prefers-reduced-motion: no-preference`, and last 120ms.
- **Phone width.** At 360px the wizard reflows to one column, and the buttons go
  full width.
- **Workbench content:**
  - every page starts at `h2` under the theme's `h1`;
  - tables have a `caption` and `th scope="col"`;
  - the one image has alt text that describes it for the student's own choices;
  - links that open a new tab say so in their text;
  - callouts (`stop-note`) carry a title and an icon as well as colour.
- **Workbench editing.** Editing works in HAX at 360px: in edit mode, the content
  column is 308px with no sideways scroll.

## 🛠 Follow-ups

- **Report upstream.** Report the `super-daemon-search` ARIA finding to
  https://github.com/haxtheweb/issues (not filed: this needs the owner's go-ahead).
- **A human pass.** Do one screen-reader pass (VoiceOver) through the wizard and
  one Workbench before students use it.
