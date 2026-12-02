# Hosting the Kit

The Kit is static files. Every lab runs in the student's browser, and nothing
runs on a server. Any static host works for the wizard on its own. To show labs
**inside** a Workbench on browser.hax.cloud, though, the host must be able to
send two headers.

## Why the headers

- **Where the lab pages live.** HAX keeps a site's own HTML and JavaScript out of
  `files/` (it serves them as downloads), so the lab pages live on the Kit's
  address and a Workbench page embeds them with HAX's `iframe-loader`.
- **Why HAX blocks them otherwise.** browser.hax.cloud serves each Workbench page
  with `Cross-Origin-Embedder-Policy: credentialless`. Under that policy, Chrome
  only shows a page from another address in a frame if that page opts in.
  Without the opt-in, the frame stays blank (`net::ERR_BLOCKED_BY_RESPONSE`).
- **The opt-in.** Every file under `/labs/` is sent with:
  ```
  Cross-Origin-Embedder-Policy: credentialless
  Cross-Origin-Resource-Policy: cross-origin
  ```

GitHub Pages can't set headers, so the Kit is hosted on Vercel.

## Vercel (current)

The site is https://cyber-hax-kit.vercel.app/, the Vercel project
`djfuscos-projects/cyber-hax-kit`.

- **Configuration.** `vercel.json` holds the build (`node scripts/build-pages.mjs`
  into `dist/`) and the headers.
- **Deploying by hand:** `vercel deploy --prod` from the repo root.
- **Deploying on every push:** connect the GitHub repo to the project once, in
  Vercel's dashboard (Project, Settings, Git).
- **The wizard's address.** The wizard passes its own address to the builder, so
  Workbenches embed labs from wherever the Kit is served. Change
  `KIT.defaultUrl` in `src/data/facts.js` only if the main address changes.

## Other hosts

Netlify and Cloudflare Pages work the same way. Build with
`node scripts/build-pages.mjs`, publish `dist/`, and set the two headers for
`/labs/*` in a `_headers` file:

```
/labs/*
  Cross-Origin-Embedder-Policy: credentialless
  Cross-Origin-Resource-Policy: cross-origin
```

## What the embed can't do

`iframe-loader` sandboxes lab pages with `allow-scripts allow-same-origin`
only. Inside a Workbench, a lab therefore can't:
- submit forms (the SOC console uses no forms for this reason);
- show `alert` or `confirm` dialogs (the terminal's Restart and Clear transcript
  buttons need them);
- download files (the terminal's Download transcript);
- open pop-ups.

HAX also gives the frame no permission to reach the local network. Chrome may
therefore block a lab inside a Workbench from reaching Ollama on `localhost`.

Each lab page has an "Open … in its own tab" link under the embed for all of
these cases. `docs/v2-elements.md` lists the `iframe-loader` changes that would
remove these limits.

## Without header support

Build with `--base /<path>` if the Kit is served under a sub-path. The labs then
open in their own tab, from the link under each embed.
