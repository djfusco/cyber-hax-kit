# HAX elements the Kit writes

These were checked against the hax 26.8.1 registry (`wc-registry.json`) and each
element's published `haxProperties` (`@haxtheweb/*@26.11.0`). The test
`pages use only real HAX elements` enforces this list: a generated page may
contain only these, plus plain HTML.

| Element | Package | Used for |
|---|---|---|
| `stop-note` (`status`: info, tip, warning, success) | `@haxtheweb/stop-note` | Callouts; each status has its own icon and title, not just a colour |
| `code-sample` (`copy-clipboard-button`, `type=""`) | `@haxtheweb/code-sample` | Commands and expected output |
| `ddd-steps-list`, `ddd-steps-list-item` | `@haxtheweb/d-d-d` | Numbered setup checklists |
| `a11y-collapse` (`heading-button`) | `@haxtheweb/a11y-collapse` | Hint ladders, "If it does not match" |
| `multiple-choice` (`single-option`, `randomize`) | `@haxtheweb/multiple-choice` | Practice checks |
| `short-answer-question` | `@haxtheweb/multiple-choice` | Exact-match answers (lab 3 challenges) |
| `sorting-question` | `@haxtheweb/sorting-question` | Ordering (guardrail layers, attack timeline) |
| `mark-the-words` | `@haxtheweb/mark-the-words` | Selecting evidence in a log line |
| `self-check` | `@haxtheweb/self-check` | Explain-in-your-own-words questions |
| `media-image` | `@haxtheweb/media-image` | The "What runs where" picture (PNG) |
| `iframe-loader` (`source`, `height`, `width`) | `@haxtheweb/iframe-loader` | Embeds the Kit's lab pages (terminal, CyberChef, SOC console); see `docs/hosting.md` |
| `simple-cta`, `lrndesign-sidenote` | | Available in `src/html.js`, not used by v1 pages yet |

Every question element fills its `feedbackIncorrect` and `feedbackCorrect`
slots. Most also fill `hint` and `evidence`. That's the novice, elaborative
feedback level from `hax-feedback-design`.

## Considered and not used

- `link-preview-card`, `check-it-out`, `future-terminal-text`: in the registry,
  but they have no `haxProperties`, so HAX can't author them.
- `self-reflective-nudge`: recommended by the skills, but not in the 26.8.1
  registry.
- `grid-plate`: fine for layout, but not needed in v1.

## Theme

`polaris-flex-theme`, which HAX ships. The theme is not custom code. A site
with `<cyber-lab>` exercise pages (the Advanced choice "Labs as editable
exercises") carries the lab elements as its own code
(`custom/build/custom.es6.js`, docs/packaging-elements.md), so
`hax-site-check` reports one `CUSTOM_CODE` warning for it; the default
embedded pages carry none. The theme meets the
"edit mode on a phone" rule. That was checked at 360px in browser.hax.cloud: a
308px content column with no sideways scroll.
