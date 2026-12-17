# Hosting the Kit

The Kit is static files. Every lab runs in the student's browser, and nothing
runs on a server. Any static host works, GitHub Pages included: the wizard,
and the labs shown inside a site on browser.hax.cloud.

## Where the default lab origin will be

The HAX team will host the default lab origin on its own registrable domain
(Bryan, haxtheweb/issues#3494); the name is to follow. Its own registrable
domain, because a sibling subdomain of a course site can set cookies the
course site then receives, and Make lives at browser.hax.cloud. Pinned lab
versions get fixed, versioned paths that stay hosted. Until then the tools
stay on `cyber-hax-kit.vercel.app`.

## The headers (no longer needed for Make)

browser.hax.cloud no longer sends `Cross-Origin-Embedder-Policy`, so a lab
from any static host loads in a Make site with no special headers. `iframe-loader`
and `<lab-embed>` also add `credentialless` to the frame on a page that is
cross-origin isolated, which lets a lab load there without them too. The Kit
still sends the headers below, for any other page that sets COEP. Why they
were needed:

- **Where the lab pages live.** HAX keeps a site's own HTML and JavaScript out of
  `files/` (it serves them as downloads), so the lab pages live on the Kit's
  address and a site page embeds them with HAX's `iframe-loader`.
- **Why HAX blocked them.** browser.hax.cloud used to serve each site page
  with `Cross-Origin-Embedder-Policy: credentialless`. Under that policy, Chrome
  only shows a page from another address in a frame if that page opts in.
  Without the opt-in, the frame stays blank (`net::ERR_BLOCKED_BY_RESPONSE`).
- **The opt-in.** Every file under `/labs/` is sent with:
  ```
  Cross-Origin-Embedder-Policy: credentialless
  Cross-Origin-Resource-Policy: cross-origin
  ```

GitHub Pages can't set headers. That no longer matters for Make; the Kit is
on Vercel because it was set up there.

## Vercel (current)

The site is https://cyber-hax-kit.vercel.app/, the Vercel project
`djfuscos-projects/cyber-hax-kit`.

- **Configuration.** `vercel.json` holds the build (`node scripts/build-pages.mjs`
  into `dist/`) and the headers.
- **Deploying by hand:** `vercel deploy --prod` from the repo root.
- **Deploying on every push:** connect the GitHub repo to the project once, in
  Vercel's dashboard (Project, Settings, Git).
- **Well-known files.** `dist/.well-known/hax-lab.json` (the origin's lab
  manifest, version 1: it lists the SOC console as `soc`; the Linux terminal
  and CyberChef are left out until phase 5 makes them speak the protocol) and `dist/.well-known/kit-supplier.json` (the Kit supplier
  definition that Open in HAX names) must be served from the origin's root, as
  JSON, with `Access-Control-Allow-Origin: *`. `vercel.json` sets both.
- **The wizard's address.** The wizard passes its own address to the builder, so
  sites embed labs from wherever the Kit is served. Change
  `KIT.defaultUrl` in `src/data/facts.js` only if the main address changes.

## Other hosts

Netlify, Cloudflare Pages and GitHub Pages work. Build with
`node scripts/build-pages.mjs --origin <the site's address>`, and publish
`dist/`. GitHub Pages already sends `Access-Control-Allow-Origin: *` and
serves `.json` as JSON; add an empty `.nojekyll` file so it serves
`.well-known/`. Where the host can set headers, set them in a `_headers` file:

```
/labs/*
  Cross-Origin-Embedder-Policy: credentialless
  Cross-Origin-Resource-Policy: cross-origin
/.well-known/*
  Access-Control-Allow-Origin: *
```

## What the embed can't do

`iframe-loader` sandboxes lab pages with `allow-scripts allow-same-origin`
only. Inside a site, a lab therefore can't:
- submit forms (the SOC console uses no forms for this reason);
- show `alert` or `confirm` dialogs (the terminal's Restart and Clear transcript
  buttons need them);
- download files (the terminal's Download transcript);
- open pop-ups.

Reaching Ollama on `localhost` needs `iframe-loader`'s "Allow apps on this
computer" (`local-network`, webcomponents#1788), which is off by default. The
Kit turns it on only for a lab page whose AI may be the learner's own Ollama,
and for the AI settings page, when the site offers Ollama. Chrome then asks the
learner once, and Ollama must still list the Kit's origin in `OLLAMA_ORIGINS`.
`<lab-embed>` does the same when a lab's manifest says `needs.localAI`.

Each lab page has an "Open … in its own tab" link under the embed for all of
these cases. `docs/v2-elements.md` lists the `iframe-loader` changes that would
remove these limits.

## Without header support

Build with `--base /<path>` if the Kit is served under a sub-path. The labs then
open in their own tab, from the link under each embed.
