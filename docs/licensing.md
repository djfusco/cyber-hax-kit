# Licensing

## What ships

Everything in this repository and in a generated site is Apache-2.0, or
something an Apache-2.0 project can ship:

| Part | Licence |
|---|---|
| The Kit (wizard, builders, content) | Apache-2.0 (`LICENSE`) |
| `vendor/fflate.js` (zip writer) | MIT (`vendor/fflate.LICENSE`) |
| `vendor/hax-site-check.js` (tests only) | Apache-2.0, © Penn State (header in the file) |
| `labs/linux/app/` (lab 1 terminal) | Apache-2.0, from ai-polylab. Its Linux image bundles GPL-2.0 (kernel, BusyBox), GPL-3.0 (bash) and LGPL (BIOS): source offer in `labs/linux/SOURCES.md` |
| v86 emulator (in the terminal) | BSD-2-Clause |
| `labs/soc/` (SOC console) | Apache-2.0; its guardrails, tools, prompt and data are ported or generated from local-ai-cyberlab (Apache-2.0) |
| `labs/soc-docker/lab/` (real lab download) | Apache-2.0, from local-ai-cyberlab |
| CyberChef (fetched at build, deployed) | Apache-2.0, GCHQ; the official release unchanged |
| puppeteer-core (dev only, e2e tests) | Apache-2.0 |
| fast-check (dev only, tests) | MIT |
| axe-core (used in testing; not in the repo or shipped) | MPL-2.0. Approved for test use only |
| `catalog/**/exercise.html` (the labs) | Apache-2.0, stated in each `lineage.json` beside it. The SOC mission builds on local-ai-cyberlab's scenario and dispatch-bin on ai-polylab's lab (both Apache-2.0) |
| `custom/build/custom.es6.js` in a site (the lab elements) | Apache-2.0, built from `elements/` |
| `vendor/kit-schema/` (tests only) | Apache-2.0, © Penn State |
| esbuild (dev only, builds the elements) | MIT |
| ajv (dev only, tests) | MIT |
| Generated site content | The site's `license` is `by-sa`, HAX's default. Students own what they write |

The site quotes 14 log lines from `local-ai-cyberlab`'s generated
`suspicious-account` scenario. They are fictional data, with IP addresses from
the RFC 1918 and RFC 5737 ranges.

## What the Kit only points to (not shipped)

How the site's "Licences and credits" page describes each tool:

| Tool | Wording used |
|---|---|
| Splunk Enterprise | Proprietary. You accept the Splunk General Terms during setup. New installs run a 60-day trial (500 MB a day); after that, Splunk Free turns off sign-in and roles. |
| Open WebUI | The Open WebUI License: BSD-3-Clause terms plus a clause that keeps its branding. |
| Docker Desktop | Proprietary. Free for personal use, education and small businesses under Docker's terms. |
| Ollama | MIT. |
| qwen3-coder-next | Apache-2.0 model weights. |
| OpenRouter and its models | Paid online services under their own terms. Your key, your account. |
| CyberChef | Apache-2.0, by GCHQ. |
| ai-polylab, local-ai-cyberlab | Apache-2.0 (added 30 November 2026). |

## Open items for the owner

1. **Repository licences.** Done: both lab repositories are Apache-2.0.
2. **GPL sources.** The Kit now ships the lab 1 Linux image, so it carries the
   source offer in `labs/linux/SOURCES.md` (build recipe, Buildroot version, and
   how to fetch every package's exact source). Answer any written request for
   the source.
3. **The Splunk Free wording.** It is accurate, but check it is the stance you want
   students to see.
