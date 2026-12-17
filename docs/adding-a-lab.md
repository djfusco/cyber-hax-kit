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

## The library entry

Every `lab.yaml` starts with its library entry. `npm run build:catalog`
(and `npm run precheck`) checks it and stops with a plain message when a
field is wrong (`labs/shared/catalog-validate.js`, `libraryProblems`).

```yaml
connection: program        # page, window or program
needs:                     # short plain-text lines; [] when a browser is enough
  - "Wireshark, free from wireshark.org (Windows, macOS or Linux)"
version: 1                 # a whole number, starting at 1
author: djfusco            # the same as the last entry of lineage.json
license: Apache-2.0        # an SPDX id; the same as lineage.json
```

- **connection** is how the lab reaches its tool:
  - `page`: no tool. Everything is native HAX (`tool: none`).
  - `window`: a web tool shown in the page, in a frame (`tool: terminal`,
    `soc` or `cyberchef`).
  - `program`: something on the student's computer (`tool: none`). The page
    links to it, never frames it, and the lab takes back typed answers.
- **needs**: up to 10 lines of up to 120 characters, plain text (no control,
  bidi or zero-width characters, lab-schema's rules). A program lab must list
  at least one. The pickers show these lines, and "Nothing to install" shows
  only page and window labs.
- **version** starts at 1. Raising it is for later (lab updates).
- **author** and **license** must match the last entry of `lineage.json`.
  The library takes Apache-2.0, MIT, BSD-2-Clause, BSD-3-Clause, CC0-1.0,
  CC-BY-4.0, CC-BY-SA-4.0, CC-BY-NC-4.0 and CC-BY-NC-SA-4.0; no "no
  derivatives" licence, since a Kit is meant to be changed.

`lab.yaml` is read as untrusted text: JSON types only (a date stays text, a
custom tag is refused), at most 100,000 characters (`readLabYaml`).

A lab that needs a program is never ticked for the learner: presets, goals
and the Lab Kit's defaults leave it out, and the person picks it.

## The lab page

Every lab page in both Kits has the same layout (`src/content/catalog-pages.js`,
`labPage`), all native HAX from the pinned registry:

1. one line: what it is, the level, the time, what to do first;
2. **What you need**: the connection and the needs;
3. **The lab**: for a program lab, how to install and open it (with links,
   never a frame); then the lab itself, the runner embed, which holds only
   the tool, the goals and Check my progress;
4. **Briefing and steps**: About this lab and Step by step, folded;
5. **Hints**;
6. **Check your understanding** (practice questions, when the lab has them);
7. **Look back**: reflection prompts.

The lab pages embed the runner as `labs/runner/?lab=<id>&layout=shared`
(`labs/shared/runner-address.js`, the one place that writes and reads the
runner's address). With `layout=shared` the runner shows only the tool, the
goals and Check my progress: the briefing, steps and hints are on the page,
where they can be edited in HAX. An address without it, from a site made
before, still gets the briefing, the steps and the hints in the runner.

The same layout, empty, is a HAX page template, `cyber-lab-page`
(`src/lab-page-template.js`). It is a site-scope template record
(json-outline-schema ENTITIES.md; haxcms-nodejs `entities.yaml`,
`template`): an item in `_config/entities/templates.json` with
`metadata: { templateType: page, description, tags }`, and its HTML in
`_config/templates/cyber-lab-page.html`. Both Kits' sites carry it, the file
Kit carries it in its skeleton's `build.config.templates` (Kits carry site
config), and `catalog/templates/cyber-lab-page.html` is the same HTML as a
file to read or paste (`npm run build:pack` writes it; a test keeps it in step).

A builtin page set (`src/content/labs.js`, `src/content/program-labs.js`)
fills the parts: `open` (program labs), `before`, `material`, `briefing`,
`tasks`, `hints`, `check` and `reflect`. A generated page (`pages:
generated`) fills them from `lab.yaml`.

## A program lab

`catalog/skills/tcp-handshake-wireshark` is the worked example. Files the
learner downloads live in `labs/programs/<id>/`, which the build copies to
the Kit (not the `.js` that makes them). Its capture is made by
`npm run build:pcap` (`scripts/make-handshake-pcap.mjs`, no dependencies,
documentation addresses only), and a test checks the committed
`tcp-handshake.pcap` still matches the script and that the answer hashes
match what the capture holds. Small answers (a packet count) are easy to
guess: these labs are practice.

A typed answer is checked as typed, and also without a label in front or a
unit after, with a number word as digits and thousands commas dropped
(`labs/shared/hash.js`, `answerForms`): "packet #2", "no.2" and "three
packets" match the stored "2" and "3". Store the plain form's hash only.

`catalog/skills/real-splunk-lab` is the other: Splunk, the MCP server and
Open WebUI in Docker. It was the wizard's Docker add-on; choosing it adds the
Real Splunk lab setup pages at their old addresses, and an old answer set's
`docker: true` still means it. It is in the Cyber HAX Kit only. It is the same
incident as Reading logs and the suspicious account mission, on purpose,
so it asks only what the full week of logs in Splunk shows (counts, other
accounts, the order of connections), never what the short extract on the
Reading logs page shows. A test fails if a program lab's answer appears in
any page of a site that carries it, extracts included.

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
([hax-lab-protocol.md](hax-lab-protocol.md)) and is listed in its origin's
lab supplier file (`/.well-known/lab-supplier.json`). Set the lab's **Tool
address** to the supplier file and its **Tool lab** to the tool's
reference, `<machineName>#<id>` (`cyber-hax-kit.vercel.app#soc` for the SOC
console), and add the id to `TOOL_LABS` in `src/convert-lab.js`. In HAX,
**Check the lab** in the block fills in the reference and records what the
author approved.

The Kit's file (`scripts/lab-supplier.mjs`) names the SOC console its
`default`, so a page saved without a lab id still gets it when a second lab
joins the list. Don't move `default` to another lab later.
A tool that doesn't speak the protocol can still be embedded by its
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
