# Adding a lab

A lab is one folder in `catalog/`, with no code. The wizard lists it, the
site gets its pages, and the lab runner checks it. The full format and how
completion is decided are in `docs/learning-model.md`; this page is the recipe.

- **A skill** (`catalog/skills/<id>/`) teaches one tool or technique, step by
  step, with goals.
- **A mission** (`catalog/missions/<id>/`) is a problem to solve: a briefing,
  evidence in a tool, milestones and final questions.

## 1. Write `lab.yaml`

Copy the closest existing lab:

| Start from | For |
|---|---|
| `catalog/skills/linux-file-permissions/` | Terminal work, checked from the commands run |
| `catalog/skills/crypto-basics/` | Challenges the learner answers in a box |
| `catalog/missions/suspicious-account/` | An investigation in the SOC console |

Then set `id` (it must match the folder), `kind`, `order`, `title`, `summary`,
`level`, `minutes`, `tool` (`terminal`, `soc`, `cyberchef` or `none`) and
`pages: generated`. The site builds the briefing, Tasks and Hints pages from
the file. (`builtin:<id>` is only for the Kit's own hand-written pages in
`src/content/labs.js`.)

Each goal (or milestone) needs a `title`, and a `demonstration` that says what
counts as evidence, written for whoever assesses it. Then give it one of these,
so it can be checked without AI where possible:

| Goal kind | Add | Checked by |
|---|---|---|
| Something the learner does in the terminal | `match`: a regex over their commands | The runner, no AI |
| Something they find and type | `evidence: answer`, `prompt`, `answer_sha256` | The runner, by hash, no AI |
| Facts a mission's notes must name | `indicators: { min, sha256: [...] }` | The runner, by hash, no AI |
| A judgement ("recommend a response") | Just the `demonstration` | The learner's own AI, from their evidence |

If any goal needs AI, set `ai_part` (`terminal` or `soc`): it picks which of the
learner's AI settings assesses the lab.

## 2. Hash the answers

Never write an answer in `lab.yaml`. Hash it:

```bash
node scripts/hash-answer.mjs <lab-id> "the answer" "another accepted form"
```

Paste the hashes into `answer_sha256` (a list: any of them is right) or a
milestone's `indicators.sha256`. Answers are normalized first (case, spaces,
punctuation at the ends), so `XZ` and `xz.` give the same hash.

## 3. Add fixtures

In the lab's `fixtures/` folder:

- `pass.json` and `fail.json` hold sample evidence the checks must accept and
  reject, with `expect.met` listing the goals that should be met. They're
  committed, so they must not contain real answers.
- `pass.private.json` holds the real answers. It's git-ignored. When it's
  present, the build proves your hashes against it, and the e2e test uses it.

## 4. Build and check

```bash
npm run build:catalog   # validates every lab and compiles src/data/catalog.js
npm test
node scripts/e2e.mjs    # needs npm start running
```

`build:catalog` stops on any problem:

- a missing field, or an unknown tool, dataset or skill in `builds_on`;
- a key that looks like a plain answer (`answer`, `solution`, `truth` …);
- a regex that doesn't compile;
- a goal with no way to check it;
- **a leak**: a hint, prompt or title that contains an answer, found by hashing
  the lab's own words;
- a fixture that doesn't behave.

## 5. Commit

The wizard lists every lab in the catalog, skills first, in `order`. To put a lab
in a preset, add its id to `PRESETS` in `src/kit.js`.

## A new tool

A lab can only use a tool the Kit already embeds. To add one:

1. Put the tool under `labs/<tool>/`, same-origin with the runner.
2. Have it define `window.cyberKitEvidence()`, returning what the learner did.
   New tools also speak the hax-lab protocol, so a site on another origin can
   ask for the same evidence ([hax-lab-protocol.md](hax-lab-protocol.md)).
3. Add it to the runner's tool table in `labs/runner/runner.js` and to the
   validator's tool list.
4. Add the copy step to `scripts/build-pages.mjs`.

Anything a learner could copy (a port, a command, a URL) goes in
`src/data/facts.js`, never typed twice.
