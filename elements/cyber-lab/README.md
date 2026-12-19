# `<cyber-lab>`: a cyber lab exercise for HAX

A lab block for a HAX page: the tool the learner works in (a terminal, a log
console), the goals they work toward, hints, and **Check my progress**.

![The lab in a page, after a check](../../screenshots/cyber-lab/light-desktop.png)

It is practice, not grading. Checks run in the learner's browser, so the
results are feedback for the learner, not proof for anyone else.

## For instructors: making a lab in HAX

1. Add a **Cyber lab** block (Blocks, then search "cyber").
2. In its settings:
   - **Lab id**: a short id, such as `linux-file-permissions` (up to 60
     characters). Set it first: answers are hashed with it. If you change it
     later, each goal with answers says "These answers were set for lab X.
     Type them again for this lab.", and learners see that the goal can't be
     checked until you do. The new answers replace the old ones.
   - **Tool address**: the tool's lab supplier file, an address that ends
     in `/.well-known/lab-supplier.json`, or the tool's own address. The
     tool must be on a different site from your course. With its own
     address only, the tool is a plain embed: it can't send the lab your
     work, so only typed answers are checked.
   - **Tool lab**: the lab, as `<supplier>#<id>`, such as
     `cyber-hax-kit.vercel.app#soc` for the SOC console. Leave it empty for
     the supplier's default lab. **Check the lab**, in the block while you
     edit, fills it in: it shows the supplier's labs with their tags and
     what each says it needs, and **Approve and use** stores the lab and
     what you approved (`tool-approved`). If the lab later needs more, the
     published page doesn't load it until you approve it again. Pages saved
     before version 1 (`/.well-known/hax-lab.json`, `tool-lab="soc"` or
     none) keep working, and Check the lab moves them to the new file.
   - **Tool version**: such as `1.2.0`, so the lab keeps working the same
     way. Leave it empty for the tool's current version.
   - **Title**: shown at the top of the lab.
3. Write the goals. Each goal is a **Cyber lab goal** block inside the lab:
   type the goal in it, then open its settings.
   - **Goal id**: short and unique in the lab, such as `find-file`. Keep it
     when you reword the goal, so learners keep their progress. A goal with
     a missing, repeated or reserved id (such as `constructor`) is hidden
     from learners and listed for you to fix.
   - **How it is checked**:
     - **Accepted answers**: the learner types an answer in a box. Add each
       answer the goal accepts in **Add an accepted answer**, one at a time.
       When you leave the goal or save the page, the answer is hashed and
       only the hash is kept. The answer itself is never in the page. Typed
       one by mistake? **Discard this answer** under the goal drops it
       before it is added.
       Capitals, spaces at the ends, quotes and a final full stop don't
       matter. **Answer box label** says what to type.
     - **Name any N of these**: an accepted-answers goal with **How many
       are needed** set. Add every answer that counts, one at a time. The
       learner types several in one box, separated by commas, and the goal
       is met when N different ones are accepted ("Partly" with fewer).
       Each item counts as itself or as a word in it, so "from
       203.0.113.77 at night" names the address.
     - **A command the learner runs**: a **Command pattern** (a regular
       expression, such as `\bchmod\s+600\b`) tested against the
       commands the tool reports. Never against anything the learner types
       in the page. Capitals don't matter, and each command is tested on its
       own. The pattern is in the page source, and that's fine: it says
       how, not an answer. Patterns are kept simple so they can't hang a
       learner's browser: up to 300 characters, no nested repeats such as
       `(a+)+`, no back-references or look-arounds. The lab lists a pattern
       it refuses, and why, while you edit.
     - **Judged by the learner's AI**: for goals with no single answer
       ("explain why it is a risk"). The learner's own AI judges it from what
       they did in the tool. It is used only if the learner turns AI on.
       **Rubric for the AI** says what counts as met. It is sent to the AI
       with the goal and not shown on the page, but it **is in the page
       source, so it isn't secret**: never put an answer in it. The AI must
       still quote the learner's own work to mark it met.
4. Add hints as details blocks (a summary line, then the hint) in the
   lab's **Hints** slot.

While you edit, the lab shows how each goal is checked and lists anything to
fix, such as a goal with no accepted answers.

![Editing a lab in HAX](../../screenshots/cyber-lab/edit-mode.png)

**Hashes can be guessed.** A hash keeps the answer out of view-source, but
an answer from a small set (a port number, a yes or no) can be found by
trying each one. That is fine for practice. Don't use these labs for grades.

## For learners: what happens

- **The tool** says what it needs before it loads (other sites it talks
  to, an AI app on your computer, a camera). Press **Start the lab** to load
  it. This is `<lab-embed>` (`elements/lab-embed/`).
- **Check my progress** asks the tool what you did (your commands and
  searches), checks your typed answers, and, if you set up an AI, asks it
  to judge the other goals. Each goal then shows Met, Partly or Not yet, in
  words and with an icon.
- **Your AI** (OpenRouter with your own key, or Ollama on your computer) is
  set up once for the whole site: every lab's **AI settings** button opens
  the same settings, and a site can also put them on a page with the
  **Cyber lab AI settings** block (`<cyber-lab-settings>`). Your key is kept
  in the page's memory only. Moving between the site's pages keeps it (a
  HAX site doesn't reload between pages); closing or reloading the page, or
  a new tab, means typing it again. In the copy a site carries there is no
  Remember. On the Kit's own pages, **Remember my key** keeps it in this
  browser, where anything else on that web address can read it; leave it
  off on a shared computer. **Forget my key** clears it everywhere. It is never sent to the tool.
- **The AI sees only what the tool sent** (commands, searches, notes), never
  your typed answers. It can only mark a goal Met by quoting at least 12
  characters and 3 words of that, word for word. Text in your work can still
  mislead it, so a Met from the AI is feedback, not proof.
- **What is recorded about you** opens a list of what is kept and where.

## How it is built (for developers)

```html
<cyber-lab lab-id="linux-file-permissions" tool="https://labs.example.edu/.well-known/lab-supplier.json" tool-lab="labs.example.edu#linux" tool-version="1.2.0">
  <h3 slot="title">Find the world-writable file</h3>
  <cyber-lab-goal goal-id="find-file" match="sha256:…" match-lab="linux-file-permissions" prompt="Which file?">Find the file anyone can write to.</cyber-lab-goal>
  <cyber-lab-goal goal-id="explain" kind="judgement">Explain why it is a risk.</cyber-lab-goal>
  <details slot="hint"><summary>Hint</summary><p>Look at <code>find -perm</code>.</p></details>
</cyber-lab>
```

Lit and DDD (`DDDSuper(I18NMixin(LitElement))`), as the `hax webcomponent`
scaffold makes. Content stays in light DOM, so it reads as plain HTML
without HAX. Checking needs the element's JavaScript.

**The tool is a `<lab-embed>`** (`elements/lab-embed/`) that `<cyber-lab>`
renders in its own shadow DOM from `tool`, `tool-lab`, `tool-version` and
`tool-approved`. It is not
nested in light DOM, because it is runtime, not content: saved pages keep
exactly the markup they had, HAX never offers it as a separate block that
could be moved or deleted, and `tool` stays the one place the address is
set. A lab supplier file address (`/.well-known/lab-supplier.json`, or
draft 0's `/.well-known/hax-lab.json`) becomes `supplier`, with `tool-lab`
as its `lab` and `tool-approved` as its `approved`; any other address
becomes `src`, a Tier 0 plain embed that never speaks the protocol (and
`tool-lab` is not used). The catalog's SOC mission names its lab:
`tool-lab="cyber-hax-kit.vercel.app#soc"`. While HAX is editing, the lab
block shows Check the lab (`.editing`), and `<cyber-lab>` cancels its
`lab-embed-approve` event and stores the approval on itself, where HAX
saves it. `<cyber-lab>` listens for `lab-embed-ready`, and
on Check my progress calls the embed's `requestEvidence()`. It ignores
`lab-embed-outcome`: what the tool says about itself is shown under the
tool, never counted.

| File | What it does |
|---|---|
| `cyber-lab.js` | The element: renders, restores, runs the check, records the outcome. |
| `lib/cyber-lab-goal.js` | One goal: its status, the answer box, the write-only answer setting. |
| `lib/model.js` | Reads the lab from light DOM. Pure, so tests can feed it hostile markup. |
| `lib/check.js` | Check my progress, on top of `labs/shared/assess.js`. |
| `lib/outcome.js` | The xAPI statement, and putting saved results back. |
| `lib/answer-key.js` | The write-only "Add an accepted answer" setting. |
| `lib/ai-store.js` | The learner's AI settings; the key in memory unless remembered. |
| `lib/cyber-lab-settings.js` | The site's AI settings (`<cyber-lab-settings>`), and the one dialog every lab opens. |
| `lib/pattern.js` | Command patterns: a linear-time matcher, never `RegExp` on the pattern. |
| `lib/local.js` | Results and typed answers in this browser, as `cl--<lab id>`. |
| `lib/ai-complete.js` | The learner's AI call, on the site's origin. |
| `lib/strings.js` | English chrome for `this.t`. |
| `lib/*.haxProperties.json` | HAX settings, slots and `demoSchema`. |

The element imports `labs/shared/` by relative path. A site carries it in
`custom/build/custom.es6.js` (`docs/packaging-elements.md`).

**Not going into HAX core yet** (Bryan, haxtheweb/issues#3494). In core,
HAX would ship a bring-your-own-key store: "Remember my key" keeps the key
where anything on the site's address can read it, and on Make every site
shares that address. It would also ship its own xAPI recording. Both need
deciding first. And it imports `labs/shared/` from outside its folder, so it
needs packaging as a normal element. Lab supplier files go into `iframe-loader`
instead (haxtheweb/issues#3496).

### Security rules

- **No answer in the page.** Answer goals hold
  `sha256("<lab id>:<normalized answer>")` (`labs/shared/hash.js`), never
  `data-correct`. HAX writes the "Add an accepted answer" setting as an
  `answer` attribute; the goal removes it at once, keeps the text in memory,
  and at the next commit point (leaving the goal, saving, leaving edit mode)
  adds only the hash to `match`. `answer` is also in
  `saveOptions.unsetAttributes`. Hashing waits for a commit point because
  HAX writes the field on every pause in typing. `match-lab` records the
  lab id the hashes were made with; when it differs from `lab-id` the goal
  is stale and never checked.
- **Command patterns can't hang the page.** A pattern from the page and
  commands from another origin are both untrusted, and a backtracking
  `RegExp` can take forever on a pattern such as `(a+)+$`. So patterns
  never reach `RegExp`: `lib/pattern.js` compiles a known subset into a
  small automaton and runs it in time linear in the input (a Pike VM). It
  caps the pattern at 300 characters and 2000 states, and refuses nested
  quantifiers, back-references, look-arounds, named groups and `\p{}`.
  Only the tool's `commands` are tested, never typed text, notes or
  queries.
- **The rubric is hidden, not secret.** It goes to the AI with its goal and
  is never rendered, but it is in the page source. Grounding is unchanged:
  quoting the rubric back is not evidence. A learner who reads the source
  could still echo its phrases into the tool, so the AI would find them in
  real evidence: a judged goal's outcome is a claim, not proof.
- **Any N can't be won by guessing.** Each comma-separated item is matched
  only as a whole (normalized), never word by word, so it counts for one
  accepted answer at most, and repeating items adds nothing. More than `max(need × 3, need + 2)` items is
  guessing: none are checked, and the learner is asked for their best N
  (`namedCap` in `lib/check.js`). A `need` that isn't a whole number from 1
  to 20 is reported to the author.
- **A pattern never names an answer.** `test/no-answers-in-pages.test.js`
  splits every pattern, hint, rubric and goal text into its words (regex
  escapes dropped), and fails if one hashes to an answer of the same lab.
- **One place for AI settings.** The provider and key fields are only in
  `lib/cyber-lab-settings.js`. Each lab opens them in one shared dialog on
  `document.body`, outside the page content, so HAX never saves it. The
  key is still never in sessionStorage.
- **AI settings and keys stay on the site's origin.** The AI call is made by
  `<cyber-lab>`, with `labs/shared/ai-settings.js` (part `check`). The tool
  gets only `theme` and `locale`. The OpenRouter key is kept in memory by
  default (`lib/ai-store.js`), not in session storage, because any script on
  the site's origin can read storage. Remember is opt-in and says so. The
  older runner and settings pages keep their own behaviour.
- **No Remember in a site.** The bundle a site carries (`KEY_REMEMBER` in
  `elements/site-build/build-flags.js`) keeps the key in page memory only,
  because in Make every imported site shares one origin, as do all of a
  person's GitHub Pages sites. Forget stays.
- **Grounding.** The AI is sent the tool's commands, queries and notes, and
  never the typed answers (answer goals are checked by hash in a separate
  pass). An AI "met" counts only if its quote has at least 12 characters and
  3 words and is found inside one command, one query or the notes;
  otherwise it becomes "partly". This bounds a reply that was told (by
  injected text in the evidence) to mark everything met: it still has to
  quote real text. It does not stop a learner writing the right words in
  their notes. Outcomes are claims.
- **Evidence is untrusted.** What the tool sends is cleaned by
  `labs/shared/hax-lab.js` and shown only as text: no `innerHTML`, no
  `unsafeHTML`. Personal details are removed before it goes to an AI, and
  the learner is told how many were removed and how much was cut.
- **Tools are sandboxed** by `<lab-embed>`: `allow-scripts
  allow-same-origin`, as `iframe-loader` does, and `credentialless` on a
  cross-origin isolated page. A tool on the site's own origin is refused,
  and so are `blob:` and other non-web addresses. `allow` is
  `clipboard-write`, plus `local-network-access; local-network;
  loopback-network` only when the tool's entry in its supplier file says
  `needs.localAI: true`. The learner sees what the tool says it needs and
  presses Start the lab before it loads. See `elements/lab-embed/README.md`.
- **Goal ids are keys.** Results and answers are looked up with
  `Object.hasOwn`, and names every object has (`constructor`, `toString`,
  `__proto__`) are refused as goal ids.
- **Outcomes are claims.** Practice and feedback, not grades.

### The record (xAPI)

One statement per check (PRAW `2e0e8483`), sent as `user-engagement`
through HAX's `user-action` helpers (`buildStatement`, `6150b048`):

- verb `answered`; object a `choice` interaction over the lab's goals, with
  the author's goal ids as component ids;
- `result.response`: the ids of the goals met, such as `find-file[,]explain`;
- `result.score`: goals met out of goals, `success` and `completion` when
  all are met;
- `correctResponsesPattern`: every goal.

It holds ids and counts, never the learner's commands or answers. Once the
lab is complete, later checks are shown but not recorded again. Nothing is
recorded while HAX is editing. HAX's progress store adds the actor.

### Restoring

On load the element asks `learner-progress-request` (the HAX learner record)
and reads this browser's progress (`labs/shared/progress.js`) and typed
answers (`labs/shared/work.js`), on the site's origin. Both are kept as
`cl--<lab id>`, so an older runner lab with the same id on the same origin
keeps its own entry, and Clear never touches it. The better status
wins, and goals the lab no longer has are ignored. Nothing is restored in
edit mode.

## Tests

`npm run precheck` runs them all:

- `test/cyber-lab.test.js`: light-DOM parsing, hashing, checks, the xAPI
  statement (validated against xAPI 1.0.3), restore, the tool frame and
  supplier file handling (now in `elements/lab-embed/lib/resolve.js`), the AI
  call's destinations, and source checks.
- `test/lab-embed*.test.js`: the tool's embed; see
  `elements/lab-embed/README.md`.
- `test/cyber-lab-fuzz.test.js`: property tests with hostile light DOM,
  evidence, AI replies and learner records.
- `test/cyber-lab-save.test.js`: no answer text reaches the saved HTML,
  including a property test over random answers.
- `test/cyber-lab-goal-kinds.test.js`: "any N of these", command goals, the
  hidden rubric, and the AI settings in one place.
- `test/cyber-lab-pattern.test.js`: the pattern matcher against `RegExp`
  (a property test), hostile patterns refused, and the worst accepted
  patterns on the largest evidence a tool may send.
- `test/catalog-exercises.test.js`: the catalog's converted labs.

`test/xapi/` vendors HAX's xAPI conformance check from haxtheweb/webcomponents.

### The demo

The element was checked inside the real HAX editor (`<h-a-x>`), built as
static files the way PRAW's `hax-element-demo` skill describes, with the SOC
console from a second local origin (`127.0.0.1:5173` for the tool,
`localhost:8130` for the page, served with COEP `credentialless`). A
puppeteer-core script in real Chrome checked the HAX store wiring, the
connection, a full check with a stand-in AI, the record, restore after a
reload, axe in light and dark, reduced motion, 360px width, the keyboard
path, and that HAX's own `haxToContent()` saves only the hash. A second
run typed an accepted answer into HAX's own settings tray, then used HAX's
Duplicate and copied the blocks: the copy, the tray's form, the copied
markup, the saved HTML and storage held no typed answer. It also checked
Discard this answer, the stale-answers message after changing the lab id,
that the AI key is in no storage and is gone after a reload, and that
`local-network-access` is there only because the SOC console's entry asks for it. The demo is
throwaway and not in this repo. The screenshots are in
`screenshots/cyber-lab/`. Phase 3 ran a full check again with the tool in
`<lab-embed>`, behind Start the lab (`screenshots/lab-embed/cyber-lab-*`).

## Not done yet

- **Lab updates** ("a newer version is ready") are in the lab runner only
  (the default, embedded site). Here the goals, hints and answer hashes are
  part of the HAX page itself, so there is no newer definition the element
  could switch to; the page's owner updates the page in HAX
  ([add-your-lab.md, Updating a lab](../../docs/add-your-lab.md#updating-a-lab)).

- Translations: English only. Strings go through `this.t`, ready for
  `locales/`.
