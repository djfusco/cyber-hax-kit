# Cyber Kit Generator

A four-step wizard that builds anyone's own **lab site**, a real HAXcms site, in the
browser and opens it in HAX. A person picks the **skills** and **missions** they
want, and the labs run inside the site. They can make as many sites as
they like.

- **Skills** are guided labs that teach one tool or technique, with goals.
- **Missions** are problems to solve as an analyst, with a briefing, evidence,
  milestones and final questions.

| Lab | Kind | Runs inside the site |
|---|---|---|
| Linux file investigation | Skill | A real Linux VM (v86) in the page |
| Secure a file with Linux permissions | Skill | The same VM |
| Reading logs by eye | Skill | The log extract |
| Encoding, hashing and crypto basics | Skill | CyberChef, beside the challenges |
| The suspicious account | Mission | A SOC console: the logs, read-only search, the five MCP tools and their guardrails, an audit log, and an AI analyst |
| The real Splunk lab (optional) | Add-on | Setup pages; the Docker lab itself downloads from the Kit |

Each lab is one page, with the lab at the top: the tool, its goals, and
**Check my progress**. By default each lab embeds the **lab runner** from the
Kit, and the site carries no code. Under Advanced, "Labs as editable exercises"
makes most labs `<cyber-lab>` exercises, which can be edited in HAX: the site
then carries the elements as its own code (`docs/packaging-elements.md`). The
terminal labs stay on the runner until the terminal sends evidence (phase 5).
Sites made before this keep working on the runner. Goals are checked in the browser where possible: commands
the learner actually ran, answers checked against hashes (no answer is ever in
the Kit), and facts named in a mission's notes. Judgement goals are assessed by
the learner's own AI, which must quote their evidence.

**Progress** is one record per person, across every site, kept in their own
browser. **My progress** shows it, and downloads and loads it as a file they keep
wherever they like. See `docs/learning-model.md`.

**Add your lab:** [docs/add-your-lab.md](docs/add-your-lab.md) takes you from
nothing to a pull request. `npm run new:lab` starts a lab from the shared
layout, and `npm run check:lab <id>` says, in plain words, what to fix. A
person reviews every lab ([CONTRIBUTING.md](CONTRIBUTING.md)); nothing adds one
by itself. Maintainers' notes on the catalog are in `docs/adding-a-lab.md`.

Everything is in this repository. The labs are copied in from their own repos at
pinned commits (`labs/labs.lock.json`, `npm run sync:labs`). Nothing runs on a
server: the only connections are to the person's own AI provider, and, for the
optional real lab, the Docker containers on their laptop.

**AI:** each part that uses AI (the terminal's hints, the SOC analyst, the
optional real lab) can use the person's local Ollama or OpenRouter with their
own key, independently, and that includes assessing progress. The key is
entered once, on the site's **Your AI settings** page, and every lab uses
it. It's kept for the tab unless the person chooses to remember it. See `docs/ai-settings.md`.

Vocabulary from the HAX team: the wizard plus its templates is a hosted **Kit**;
what it builds is the person's **site**. The **Workbench** is the HAX dashboard
where they open and edit that site (browser.hax.cloud, desktop, a HAXcms), not
the site itself.

Live: **https://cyber-hax-kit.vercel.app/**

Teaching a class? See [For instructors](docs/for-instructors.md): pick labs,
share one link, and your students build their own sites from it.

## Run it

```bash
nvm use               # Node 24 (.nvmrc)
npm install
npm start             # builds dist/ and serves it at http://127.0.0.1:5173/
npm test              # builds the catalog, then unit tests: no network, no model calls
npm run build:zips    # every preset through HAX's own hax-site-check
npm run build:pack    # the default site as a file Kit, in packs/
npm run check:kit     # the Kit checks on every pack (tools/kit-check)
npm run new:lab       # start a library lab (docs/add-your-lab.md)
npm run check:lab -- --all   # every catalog lab, as a reviewer would
node scripts/e2e.mjs --hax   # real Chrome: the labs, and a site in HAX
node scripts/e2e-kits.mjs    # real Chrome: Make a Kit and the wizard from a Kit link
```

The first `npm start` builds the terminal, which takes a minute. After that,
`npm start` reuses it. `npm run build:pages` rebuilds everything.

## Layout

| Path | What |
|---|---|
| `index.html`, `wizard/` | The wizard |
| `kit-maker/` | Make a Kit for your class: an instructor's list of labs, shared as a link (`docs/for-instructors.md`) |
| `src/` | The pure builders (answers in, site and config out), the content, the facts |
| `catalog/` | The skills and missions (`exercise.html`, `lineage.json`, fixtures; `lab.yaml` is retired), compiled by `npm run build:catalog` |
| `elements/` | `<cyber-lab>` and `<lab-embed>`, and `site-build/`, which `npm run build:elements` bundles into the site's own code |
| `packs/cyber-lab-site-embeds/` | The no-code output as a file Kit (`kind: pack`), built from the wizard's builder by `npm run build:pack` |
| `tools/kit-check/` | The Kit checks: hax-plugin-check plus what a Kit adds (haxtheweb/issues#3463) |
| `tools/lab-tools/` | `new:lab`, `check:lab` and the web tool header check (docs/add-your-lab.md) |
| `vendor/kit-schema/` | The Kit spec's schemas, pinned (`PINNED.json`), for the tests |
| `vendor/hax-registry/` | HAX's element registry (`wc-registry.json`), pinned, for the Kit checks |
| `labs/runner/`, `labs/progress/`, `labs/shared/` | The lab runner, My progress, and the shared modules (hashing, assessment, progress, AI settings, the catalog validator) |
| `labs/soc/` | The in-browser SOC console: `engine.js` (SPL subset), `guardrails.js` (port of `security.py`), `tools.js` (the five MCP tools), `ai.js` (tool loop), the UI, and `data/` |
| `labs/linux/` | The terminal, copied from ai-polylab, plus the Kit's patch and the GPL source offer (`SOURCES.md`) |
| `labs/soc-docker/` | The real Docker lab, copied from local-ai-cyberlab |
| `scripts/` | `sync-labs.mjs`, `build-pages.mjs`, `serve.mjs`, `e2e.mjs`, and others |
| `test/` | Builder, presets, fuzz, safety, privacy, the guardrails port, the SOC tools, the learning model |
| `docs/` | Plan, the learning model, syncing, hosting, add your lab, adding a lab (maintainers), packaging the elements, HAX elements, v2 wishes, audit, licensing, Mac testing |

## Hosting

Vercel, because HAX only embeds lab pages from a host that sends two headers
(`docs/hosting.md`). Deploy with `vercel deploy --prod`, or connect the repo in
Vercel for deploys on every push.

## Licence

Apache-2.0. The copied labs are Apache-2.0. CyberChef is Apache-2.0. The Linux
image bundles GPL and LGPL software; see `labs/linux/SOURCES.md` and
`docs/licensing.md`.
