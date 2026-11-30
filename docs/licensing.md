# Licensing

## What ships

Everything in this repository and in a generated Workbench is Apache-2.0, or
something an Apache-2.0 project can ship:

| Part | Licence |
|---|---|
| The Kit (wizard, builders, content) | Apache-2.0 (`LICENSE`) |
| `vendor/fflate.js` (zip writer) | MIT (`vendor/fflate.LICENSE`) |
| `vendor/hax-site-check.js` (tests only) | Apache-2.0, © Penn State (header in the file) |
| fast-check (dev only, tests) | MIT |
| axe-core (used in testing; not in the repo or shipped) | MPL-2.0. Approved for test use only |
| Generated Workbench content | The site's `license` is `by-sa`, HAX's default. Students own what they write |

The Workbench quotes 14 log lines from `local-ai-cyberlab`'s generated
`suspicious-account` scenario. They are fictional data, with IP addresses from
the RFC 1918 and RFC 5737 ranges.

## What the Kit only points to (not shipped)

How the Workbench's "Licences and credits" page describes each tool:

| Tool | Wording used |
|---|---|
| Splunk Enterprise | Proprietary. You accept the Splunk General Terms during setup. New installs run a 60-day trial (500 MB a day); after that, Splunk Free turns off sign-in and roles. |
| Open WebUI | The Open WebUI License: BSD-3-Clause terms plus a clause that keeps its branding. |
| Docker Desktop | Proprietary. Free for personal use, education and small businesses under Docker's terms. |
| Ollama | MIT. |
| qwen3-coder-next | Apache-2.0 model weights. |
| OpenRouter and its models | Paid online services under their own terms. Your key, your account. |
| CyberChef | Apache-2.0, by GCHQ. |
| ai-polylab, local-ai-cyberlab | No licence published yet ("ask your instructor before reusing it"). |

## Open items for the owner

1. **Repository licences.** `local-ai-cyberlab` and `ai-polylab` have no LICENSE
   file. Adding one (MIT or Apache-2.0) would let the Workbench drop "ask your
   instructor".
2. **GPL sources in ai-polylab.** Its VM image bundles a Linux kernel and BusyBox
   (GPL-2.0) and SeaBIOS (LGPL). Redistributing those binaries needs a source
   offer; the Kit only links to the hosted lab.
3. **The Splunk Free wording.** It is accurate, but check it is the stance you want
   students to see.
