# Cyber Kit Generator

A four-step wizard that builds a student's **Workbench**, a real HAXcms site, in the
browser and opens it in HAX. The Workbench is the hub for a set of cyber labs: it
explains what students need to know, gives setup steps written for their exact
choices, links to and checks each local service, holds the labs, and keeps their
notes and portfolio.

Vocabulary from the HAX team: the wizard plus its templates is the **Kit**; the
student's site is their **Workbench**.

## Run it

```bash
nvm use            # Node 24 (see .nvmrc)
npm install        # dev tools only: fflate (vendored) and fast-check (tests)
npm start          # http://127.0.0.1:5173/
npm test           # 48 tests, no network, no model calls
npm run build:zips # every preset into out/, checked by HAX's own hax-site-check
```

There is no build step: the wizard loads `src/` as ES modules. `?hax=local` selects a
local HAX (haxcms-browser, `npm start`, http://127.0.0.1:8080/haxcms-browser/).

## How it fits together

| Path | What |
|---|---|
| `index.html`, `wizard/` | The wizard (DOM only) |
| `src/kit.js` | Questions, presets, which labs a setup can run |
| `src/data/facts.js` | Every port, command, model id and price, with its source |
| `src/content/` | Page content, written with HAX elements only |
| `src/build-site.js` | Pure function: answers in, `site.json` + `pages/` + `files/` out |
| `src/build-config.js` | Pure function: the lab config download (placeholders only) |
| `src/zip.js`, `vendor/` | fflate (MIT) and HAX's own `hax-site-check.js` (Apache-2.0) |
| `test/` | Builder, presets, fuzz, no secrets / localhost only, nothing leaves the browser |
| `docs/` | Plan, adding a lab, HAX elements used, v2 element wishes, audit, testing on a Mac |

The labs it links to live in their own repositories and are never copied:

- Lab 1 terminal: [ai-polylab](https://github.com/djfusco/ai-polylab) `browser-linux-ai-lab` (branch `student-ai-provider`)
- Lab 4: [local-ai-cyberlab](https://github.com/djfusco/local-ai-cyberlab) (branch `openrouter-provider`)

## Rules it follows

HAX's PRAW rules and skills (`hax-site-generator` contract first), plus the lab
safety rules: no secrets in anything generated, services on `127.0.0.1` only, the
AI read-only with guardrails in code, and all AI through the student's own local
Ollama or their own OpenRouter key.

## Licence

Apache-2.0. See `docs/licensing.md` for the tools the Kit links to.
