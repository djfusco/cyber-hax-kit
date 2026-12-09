# Where new HAX elements would help (for version 2)

v1 uses only existing HAX elements. These are the places where something new would
clearly help, collected for a conversation with the HAX team. They are listed
most useful first.

## 1. iframe-loader options for embedded labs (most useful)

Version 1 now embeds its labs (the terminal, CyberChef and the SOC console)
with `iframe-loader`. Testing that inside browser.hax.cloud found four limits.
Small changes to `iframe-loader` would remove them:

- **A `credentialless` attribute on the frame.** HAX serves site pages with
  `Cross-Origin-Embedder-Policy: credentialless`, so an embedded page from another
  address is blocked unless its host sends COEP and CORP headers. GitHub Pages
  can't, which is why the Kit moved to Vercel (see `docs/hosting.md`). With
  `<iframe credentialless>`, any static host would work.
- **`allow="local-network-access"`.** Without it, Chrome may block an embedded lab
  from reaching the student's Ollama on `localhost`.
- **An opt-in for wider sandbox flags** (`allow-forms`, `allow-modals`,
  `allow-downloads`, `allow-popups`), for trusted embeds only. Today an embedded
  lab can't submit forms, show `confirm()` dialogs or download files.
- **Lazy loading.** It's good, but it should be documented: a frame below the fold
  loads only when scrolled into view.

The redesign's `<lab-embed>` (`elements/lab-embed/`) does the first two for
new pages: `credentialless` on a cross-origin isolated page, and
`local-network-access; local-network; loopback-network` when a lab's manifest
entry says `needs.localAI`. Since then, browser.hax.cloud stopped sending COEP
and `iframe-loader` makes frames `credentialless` itself; its local network
and sandbox opt-ins, then lab manifests, are haxtheweb/issues#3496. It keeps
`iframe-loader`'s sandbox. Pages the wizard writes today still use
`iframe-loader`.

## 2. A native terminal element

Lab 1's terminal is a whole Next.js app, embedded. A `<linux-lab>` HAX element
that boots the v86 image would make the terminal editable and configurable as an
ordinary HAX block, and could append the command history to a notebook section.

## 3. Live service status

**What happens today.** "My lab's controls" gives links plus `make status`.
Students run the command and compare its output with the page by eye.

**What we'd want.** A `service-status` element that checks a list of
`http://localhost:<port>` URLs from the browser, shows up, down or unknown for
each, and explains each state. Two details:

- **Showing state.** Each state needs an icon and a label as well as colour,
  following the PRAW meaning-channels rule.
- **Cross-origin limits.** It would need `no-cors` probing or a lab-side `/healthz`
  that answers with CORS headers. The MCP server's `/healthz` is the model for that.

## 4. Answer checking that doesn't reveal the answer

**What happens today.** Every question element carries its answer in the page
(`data-correct`), so v1 labels all checks "practice" and keeps graded answer
keys out of the site.
The practice questions use their own made-up data (a separate practice log
extract, their own CyberChef strings), so no question, hint or sorting item
holds a lab answer; lab answers are checked only by the runner, against hashes.
`test/no-answers-in-pages.test.js` enforces it.

**What we'd want.** A question mode that checks against a hash, or against a
grader the instructor runs. It should record the outcome under the PRAW tracking
rules: visible to the student, outcome only.

## 5. A shell or plain-text type for `code-sample`

**What happens today.** `code-sample` defaults to `type="html"` and offers no
shell or plain-text type, so a bare command was labelled "Code · HTML". v1 sets
an empty type, which is labelled "Code".

**What we'd want.** `bash` / `shell` and `text` in its type list and highlighter.

## 6. Command and expected-output pairs

**What happens today.** Every setup step is three blocks: a command
(`code-sample`), "You should see" (`code-sample`), and "If it does not match"
(`a11y-collapse`).

**What we'd want.** A `command-step` element that shows the command, its
expected output, and the fixes. It would make the setup pages shorter and easier
for an instructor to edit.

## 7. Diagrams that survive import

**What happens today.** HAXcms treats SVG in `files/` as active content: it
checks the file's content against its extension and serves SVG as a download.
So the "What runs where" picture is a PNG rendered ahead of time, one per
variant.

**What we'd want.** A small diagram element (boxes and arrows from data, like
`lrndesign-imagemap` without the image) that would keep it editable in HAX and
legible in dark mode.

## 8. A `self-reflective-nudge` in the registry

The PRAW skills recommend `self-reflective-nudge` for routing learners to a
refresher page or a challenge page, but it isn't in the 26.8.1 registry. The
notebook pages would use it once it ships.

## Issues to report upstream (not new elements)

- **Merlin's search box.** In edit mode, `super-daemon-search` fails axe's
  `aria-required-attr` rule on every page. This is HAX's own chrome, not
  generated content.
- **SVG that works in a page.** A note in the `hax-site-generator` skill that SVG
  in `files/` doesn't work as an `<img>` after import would have saved a debugging
  round.
- **The `hax skills install` flag.** PRAW's docs and `hax skills list` both say
  `hax skills install --all`, but hax 26.8.1 only accepts `--skill-name all`.
