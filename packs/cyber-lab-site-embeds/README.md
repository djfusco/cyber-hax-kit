# Cyber lab site (file Kit)

A file Kit for HAX: a plugin of `kind: pack` that adds one skeleton,
`cyber-lab-site-embeds`. A site made from it has the Cyber HAX Kit's labs
(Linux skills, log reading, crypto basics and the suspicious-account
mission), each embedded in its page from the Kit with `iframe-loader`. It is
the same site the Kit's wizard builds with its default answers.

The site carries no code of its own. It uses HAX's own elements and the
`polaris-flex-theme` theme, which HAX ships.

## What's in it

| File | What it is |
|---|---|
| `plugin.yaml` | The manifest. `kind: pack`: declarative, no backend code. |
| `registries/skeletons/cyber-lab-site-embeds.json` | The skeleton: site settings, theme and every page's HTML. |
| `lineage.json` | Where the Kit comes from (kit-schema lineage). |
| `LICENSE` | Apache-2.0, the Kit's own licence. |

## Good to know

- **The labs live on the Kit's host.** Each lab page embeds a page from
  `https://cyber-hax-kit.vercel.app/labs/`. The site needs that host to be
  up, and a browser that allows the embed. Progress and AI settings stay in
  that host's storage, in the learner's browser.
- **The About page shows the wizard's default answers** (macOS, 16 GB of
  memory, cloud AI with OpenRouter, every lab). Edit it after the site is
  made if your learners differ.
- **The "What runs where" picture is text here.** The wizard's zip carries it
  as a PNG; a skeleton has no agreed way to carry its own files yet, so the
  page gives the picture's description instead.
- **Licences.** The Kit is Apache-2.0. A new site starts with CC BY-SA (HAX's
  `by-sa`), as the wizard sets it; change it in the site's settings. Each
  exercise's source and licence is in `catalog/**/lineage.json` in the repo
  and on the site's Licences page.

## How it's made

Don't edit the generated files by hand. From the repo root:

```sh
npm run build:pack     # rewrite plugin.yaml, the skeleton, lineage.json, LICENSE
npm run check:kit      # the Kit checks (tools/kit-check)
```

`npm test` fails if the committed pack differs from a fresh build.
