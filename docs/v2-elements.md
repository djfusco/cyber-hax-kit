# Where new HAX elements would help (for version 2)

v1 uses only existing HAX elements. These are the places where something new would
clearly help, collected for a conversation with the HAX team. They are listed
most useful first.

## 1. An embedded terminal

**What happens today.** Lab 1 links to the Browser Linux AI Lab in another tab.
That page sends `X-Frame-Options: SAMEORIGIN`, so even `iframe-loader` can't
embed it. Students switch tabs and copy their commands into the notebook by hand.

**What we'd want.** A HAX element that boots a v86 image (or connects to a hosted
one) inside the page, with the lab's file baked in, and that can append the
command history to a notebook section. It would also let a lab's `hints` sit next
to the terminal.

## 2. Live service status

**What happens today.** "My lab's controls" gives links plus `make status`.
Students run the command and compare its output with the page by eye.

**What we'd want.** A `service-status` element that checks a list of
`http://localhost:<port>` URLs from the browser, shows up, down or unknown for
each, and explains each state. Two details:

- **Showing state.** Each state needs an icon and a label as well as colour,
  following the PRAW meaning-channels rule.
- **Cross-origin limits.** It would need `no-cors` probing or a lab-side `/healthz`
  that answers with CORS headers. The MCP server's `/healthz` is the model for that.

## 3. Answer checking that doesn't reveal the answer

**What happens today.** Every question element carries its answer in the page
(`data-correct`), so v1 labels all checks "practice" and keeps graded answer
keys out of the Workbench.

**What we'd want.** A question mode that checks against a hash, or against a
grader the instructor runs. It should record the outcome under the PRAW tracking
rules: visible to the student, outcome only.

## 4. A shell or plain-text type for `code-sample`

**What happens today.** `code-sample` defaults to `type="html"` and offers no
shell or plain-text type, so a bare command was labelled "Code · HTML". v1 sets
an empty type, which is labelled "Code".

**What we'd want.** `bash` / `shell` and `text` in its type list and highlighter.

## 5. Command and expected-output pairs

**What happens today.** Every setup step is three blocks: a command
(`code-sample`), "You should see" (`code-sample`), and "If it does not match"
(`a11y-collapse`).

**What we'd want.** A `command-step` element that shows the command, its
expected output, and the fixes. It would make the setup pages shorter and easier
for an instructor to edit.

## 6. Diagrams that survive import

**What happens today.** HAXcms treats SVG in `files/` as active content: it
checks the file's content against its extension and serves SVG as a download.
So the "What runs where" picture is a PNG rendered ahead of time, one per
variant.

**What we'd want.** A small diagram element (boxes and arrows from data, like
`lrndesign-imagemap` without the image) that would keep it editable in HAX and
legible in dark mode.

## 7. A `self-reflective-nudge` in the registry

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
