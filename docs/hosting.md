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
- **Well-known files.** These must be served from the origin's root, as
  JSON, with `Access-Control-Allow-Origin: *`. `vercel.json` sets all three.
  - `dist/.well-known/lab-supplier.json`: the lab supplier file (the lab
    spec, version 1). It lists the SOC console as `soc`, its `default`; the
    Linux terminal and CyberChef are left out until phase 5 makes them speak
    the protocol.
  - `dist/.well-known/hax-lab.json`: the same lab as a draft 0 file, for
    sites built before version 1 (below).
  - `dist/.well-known/kit-supplier.json`: the Kit supplier definition that
    Open in HAX names. The lab supplier file uses its `identity`, so the two
    agree on who the supplier is.
- **The wizard's address.** The wizard passes its own address to the builder, so
  sites embed labs from wherever the Kit is served. Change
  `KIT.defaultUrl` in `src/data/facts.js` only if the main address changes.

## machineName, previews and this computer

The lab spec makes a supplier's `identity.machineName` the host name its
file is served from, and a lab block refuses a file whose `machineName` is
another host. Pages name a lab as `<machineName>#<id>`, so the name must
lead back to one origin.

The build sets `machineName` from the origin it builds for (`--origin`,
`LAB_ORIGIN`, then Vercel's address). In production that is
`cyber-hax-kit.vercel.app`, and sites the Kit builds name the SOC console
`cyber-hax-kit.vercel.app#soc`.

- **Vercel previews.** A preview builds for its own deployment address
  (`VERCEL_URL`, such as `cyber-hax-kit-abc123-djfuscos-projects.vercel.app`),
  so its file names that host and works there. The same deployment opened at
  its branch address (`cyber-hax-kit-git-<branch>-….vercel.app`) is a
  different host: its lab block refuses the file, and the lab is not loaded.
  (Its lab addresses are on the deployment host too, so they would be
  refused anyway.) A site built from a preview names the preview's host, and
  stops working when the preview is deleted. Build real sites from
  production.
- **This computer.** `npm start` builds for `http://127.0.0.1:5173`, so the
  local file's `machineName` is `127.0.0.1`, which the spec allows, and a
  site built locally names `127.0.0.1#soc`. Opened as `localhost:5173`, it
  is refused, for the same reason as a branch address. Use `127.0.0.1`.
- **Tests** pass the host they expect: a file built for
  `cyber-hax-kit.vercel.app` is checked as served from there, and checked
  again to be refused from a preview address and from this computer
  (`test/lab-schema.test.js`).

None of this loosens the rule: a file is only ever read from the host it
names.

## Sites built before version 1

Sites built before the lab spec merged (December 17) carry the lab elements
of that time and read `/.well-known/hax-lab.json`, with `tool-lab="soc"` or
no lab id. Those elements read a draft 0 file (`"haxLab": 0`, one lab at the
top level) as well as the earlier list, so the Kit now serves the SOC console
there as draft 0, the shape the spec names. Every version of the elements
reads it (`test/lab-supplier.test.js` checks the older code, kept in
`test/fixtures/sites-before-v1`). The new elements read it too, as the spec
allows during the move. When an author next approves the lab in the
Workbench, the page moves to `lab-supplier.json` and the full reference.

Remove `hax-lab.json` once those sites are rebuilt or edited (CHANGELOG).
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
`<lab-embed>` does the same when a lab's entry in its supplier file says
`needs.localAI`.

Each lab page has an "Open … in its own tab" link under the embed for all of
these cases. `docs/v2-elements.md` lists the `iframe-loader` changes that would
remove these limits.

## Without header support

Build with `--base /<path>` if the Kit is served under a sub-path. The labs then
open in their own tab, from the link under each embed.
