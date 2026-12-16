# Adding a lab

Labs are written in HAX, as a **Cyber lab** block (`<cyber-lab>`). That is
the only way to author one (Dave, 2026-12-08). The block and every setting
are described in `elements/cyber-lab/README.md`; this page is the recipe for
the Kit's own catalog.

- **A skill** (`catalog/skills/<id>/`) teaches one tool or technique, step by
  step, with goals.
- **A mission** (`catalog/missions/<id>/`) is a problem to solve: a briefing,
  evidence in a tool, milestones.

## `lab.yaml` is retired

Each catalog lab's `lab.yaml` was converted once into
`catalog/<kind>/<id>/exercise.html` by `scripts/convert-catalog.mjs`
(`src/convert-lab.js`). From now on, `exercise.html` is the lab. Don't add
or change goals in `lab.yaml`.

The `lab.yaml` files stay for now, for two readers only:

- the old lab runner (`labs/runner/`), which sites made before phase 4 embed
  with `iframe-loader`, and which the wizard still uses for the terminal labs
  until the terminal speaks the hax-lab protocol (phase 5);
- the wizard's lab list and page text (title, summary, level, minutes,
  briefing), compiled by `npm run build:catalog` into `src/data/catalog.js`.

When the runner is retired, the goals in `lab.yaml` go too.

What the conversion changed: weights and `pass_score` are gone, because
`<cyber-lab>` counts goals met. A command goal is now only checked against
the commands; it no longer falls back to the AI. A mission's final questions
became the answer-box prompts of the milestones with the same id; the two
with no milestone ("what happened", "anything aimed at AI tools") are left to
the notes in the SOC console, which the AI reads for the judgement goals.

## 1. Write the lab in HAX

Open any HAX site (browser.hax.cloud works), add a **Cyber lab** block, and
set its **Lab id** first: accepted answers are hashed with it. Then add one
**Cyber lab goal** per goal and choose how each is checked:

| Goal | How it is checked | No AI? |
|---|---|---|
| Something the learner finds and types | **Accepted answers**: add each accepted answer once; only its hash is kept | Yes |
| "Name any 2 of these" | Accepted answers, plus **How many are needed** | Yes |
| Something the learner does in the tool | **A command the learner runs**: a **Command pattern** over the commands the tool reports | Yes |
| A judgement ("recommend a response") | **Judged by the learner's AI**, with a hidden **Rubric for the AI** | No |

Hints go in the lab's Hints slot, one details block each.

Two things to keep in mind:

- **Patterns and rubrics are in the page source.** A learner can read them.
  A pattern says how, which is fine. A rubric must never hold an answer.
- **Hashes can be guessed** for small answer spaces (a port, a yes or no).
  These labs are practice, not grading.

## 2. Copy it into the catalog

View the block's source in HAX and paste the `<cyber-lab>` element into
`catalog/<kind>/<id>/exercise.html`. The lab id must be the folder name.

Beside it, add `lineage.json`: where the exercise came from and its license,
in the kit-schema lineage format (oldest first; the last entry is this
exercise). Copy one from another lab. A lab built on someone else's material
starts with their entry. `npm run build:catalog` compiles both into
`src/data/exercises.js`. The wizard uses the exercise as the lab's page
(docs/packaging-elements.md), and the site's Licences page credits its lineage.

## 3. Check it

```bash
npm run precheck
```

`test/catalog-exercises.test.js` reads every exercise the way the element
does and fails on any problem it would show an author (a missing goal id, a
pattern it refuses, too few accepted answers for "how many are needed").
`test/kit-spec.test.js` validates every `lineage.json` against the pinned
kit-schema. `test/no-answers-in-pages.test.js` hashes every word and attribute of every
exercise and fails if one is an accepted answer.

Fixtures (`fixtures/pass.json`, `fail.json`) are sample tool evidence. The
catalog test runs the command goals against them. They're committed, so they
must not hold real answers; `pass.private.json` (git-ignored) may, and the
tests use it where it exists. A command that would name an answer (the
format in dispatch-bin) is stored as `"command_base64"` instead of
`"command"`; `labs/shared/fixture.js` decodes it for the build and the tests.
The leak test scans every value of the committed fixtures as stored.

## A new tool

A tool is a web page on a lab origin that speaks the hax-lab protocol
([hax-lab-protocol.md](hax-lab-protocol.md)) and serves a manifest
(`/.well-known/hax-lab.json`), which lists every lab on its origin. Set the
lab's **Tool address** to the manifest and its **Tool lab** to the tool's id
in that list (`soc` for the SOC console), and add it to `TOOL_LABS` in
`src/convert-lab.js`.

**Adding a second lab to the Kit's manifest breaks `<cyber-lab>` pages
saved without `tool-lab`; phase 5 serves new tools from a separate origin
unless the spec adds a default-lab rule.** The Kit's manifest (`scripts/hax-lab-manifest.mjs`) keeps listing only
the SOC console, and pages saved before `tool-lab` existed keep working
(`test/cyber-lab.test.js` pins this: such a page gets `lab-needed` from a
two-lab manifest). A tool that doesn't speak the protocol can still be embedded by its
own address, but it can't send the learner's commands, so only typed answers
can be checked.

Anything a learner could copy (a port, a command, a URL) goes in
`src/data/facts.js`, never typed twice.

## A lab for one Kit only

`kits:` in `lab.yaml` lists the Kits that offer a lab: `cyber-kit-generator`,
`cybersecurity-lab-kit`, or both. A lab without it is in both. The three
written labs (Spotting phishing, Passwords and hashing, the incident response
tabletop) are in the Cybersecurity Lab Kit only, so the Cyber Kit Generator
and its file Kit stay as they were.

Those three were written as `lab.yaml`, not in HAX, and their `exercise.html`
was generated by `scripts/convert-catalog.mjs` (2026-12-16). The Lab Kit's
sites carry no code, so every lab in it runs in the lab runner, and the runner
reads only `lab.yaml`. Until the runner is retired, a new runner lab needs a
`lab.yaml`; keep `exercise.html` in step by running the converter again.
Their evidence is in `src/data/lab-kit-evidence.js`, the only text the answer
scan allows to hold their answers.
