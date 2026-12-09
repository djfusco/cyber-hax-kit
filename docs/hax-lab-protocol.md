# The hax-lab protocol: a guide for lab authors

A lab tool (a terminal, a log console, any browser app) runs in an iframe on
its own origin. The page around it is the student's site, on a different
origin. The two talk over `postMessage`, using `labs/shared/hax-lab.js`. The
contract is the public spec [haxtheweb/lab-schema](https://github.com/haxtheweb/lab-schema)
(version 1, in review in its PR #1), with the manifest shape below. We pin it in
`vendor/lab-schema`. This page covers the lab side, which is the part you
write.

## What the protocol is for

Your lab tells the page:

- that it is ready, and which goals it can report on (`ready`);
- how tall it wants to be (`resize`);
- what the learner did so far, when the page asks (`evidence`);
- the result of a check you made yourself, if any (`outcome`).

The page tells your lab its theme, locale and an opaque learner id
(`context`), and asks for evidence (`request-evidence`). That is all. The
page never sends AI settings, keys or progress, and there is no message that
could carry them. If your lab needs AI, it uses its own settings on its own
origin.

## Using the lab side

```js
import { createLab, hostOriginFromPage } from './hax-lab.js'

const hostOrigin = hostOriginFromPage() // '' when not embedded by a hax-lab host
if (hostOrigin) {
  const lab = createLab({
    hostOrigin,
    goals: [{ id: 'find_file', label: 'Find the world-writable file' }],
    evidence: () => ({
      commands: myCommands,        // list of strings
      queries: mySearches,         // list of strings
      notes: 'any other plain text',
    }),
    onContext: ({ theme, locale }) => applyTheme(theme),
  })
  lab.resize(document.body.getBoundingClientRect().height)
  // only if your lab checks goals itself:
  lab.outcome('find_file', 'met', 'ran find / -perm -o+w')
}
```

- **The host origin.** The page puts its origin in your URL as
  `?hax-lab-host=<origin>`. `hostOriginFromPage()` reads it and refuses it if
  the browser says the parent is somewhere else. Even a wrong value can't leak
  anything: `postMessage` only delivers when the parent really is on that
  origin.
- **ready.** `createLab` sends `ready` straight away, and again after 0.5 s
  and 2 s until the page answers, in case the page was not listening yet.
- **evidence.** Your `evidence()` function runs each time the page asks.
  Return plain strings. The helper strips control characters and applies the
  caps below before anything is sent. Each `request-evidence` carries a
  random `request` id, and the helper echoes it in the `evidence` answer.
- **outcome.** One per check, never a stream. `result` is `met`, `partly` or
  `not_yet`. The goal must be one you listed in `ready`.
- **Keep the old path too.** Sites built before this protocol read
  `window.cyberKitEvidence()` same-origin through `labs/runner`. A Kit tool
  keeps that working beside the protocol, as the SOC console does
  (`labs/soc/app.js`).

## What the protocol does not prove

- **Outcomes and evidence are claims, not proof.** The lab reports them about
  itself. Any page on the lab's origin can send them, and so can the learner,
  from the browser's developer tools. Use them for practice and feedback,
  never for grades.
- **`hax-lab-host` is the lab agreeing to talk to a host. It does not prove
  who the host is.** Any page that frames the lab can name its own origin, and
  it then receives what the learner does inside that frame: their searches,
  commands and chat. The lab never sends AI settings, keys or progress, and it
  says plainly when a host is connected (the SOC console shows a notice), but
  it can't tell a good host from a bad one.

## Size caps

From `LIMITS` in `hax-lab.js`, in characters:

| What | Cap |
|---|---|
| one command or query | 2,000 |
| commands, queries (each list) | the newest 200 |
| notes | 20,000 |
| all evidence together | 60,000 |
| outcome evidence | 1,000 |
| goals in `ready` | 50, each with a label (required, up to 200) |

Text past a cap is left out, and the page is told how much (`cut`), so it can
say so. Keep your evidence well inside the caps: the newest work matters most.

## The rules the helper keeps for you

- It posts only to the one origin it was given, never `"*"`.
- It ignores every message whose origin or source window is not the expected
  one.
- It strips control characters, bidi marks and overrides, zero-width
  characters, the Unicode line separators and lone surrogates from all
  text. Caps count UTF-16 code units (JavaScript's `length`).
- A `ready` with a goal that has no label, or an empty one, is dropped.
- It checks every incoming message strictly. Unknown types are dropped.
  Unknown fields are left out. A known field with the wrong type drops the
  whole message.
- The origins are fixed when each side starts. No message can change them.

## The host side, briefly

In a HAX page the host side is `<lab-embed>` (`elements/lab-embed/`): it
reads your manifest, shows the learner what your lab says it needs, frames
it when they press Start the lab, and calls `connectLab` for you.
`<cyber-lab>` uses it for its tool. Read its README for what it takes from
your lab's entry in the manifest (`size`, `needs`, `versions`, `protocol`).

HAX itself will read lab manifests in `iframe-loader`, the block that already
embeds pages (haxtheweb/issues#3496). Until that lands, `<lab-embed>` is our
reference implementation of the host side.

`connectLab(iframe, { labOrigin, context, onOutcome })` is for the page. It
waits for `ready`, sends `context`, and gives you `requestEvidence()`, which
resolves with `{ commands, queries, notes, cut }`. Treat all of that as
untrusted text and show it with `textContent`, never `innerHTML`.

- Call it before the iframe loads.
- A lab with no manifest (a plain address, Tier 0) is never spoken to: no
  `hax-lab-host`, no `connectLab`.
- The lab must be on a different origin from the page. Its sandbox needs
  `allow-scripts allow-same-origin`, so the lab keeps its own origin.
- Goals are fixed by the first `ready`. A later `ready` (the lab page reloaded
  in the frame) is a re-handshake: the page sends context again and keeps the
  first goals. Outcomes for goals not in that list are dropped.
- Evidence is accepted only as the answer to a request, with the request's
  id. One request runs at a time, and it times out after 5 seconds by
  default. A late answer to a request that timed out has the old id, so it is
  dropped and can't answer the next one.

## The manifest (Tier 1)

Each lab origin serves one manifest at `/.well-known/hax-lab.json`, as
`application/json` with `Access-Control-Allow-Origin: *`. **It lists the
origin's labs** (Bryan, haxtheweb/issues#3494), the way `kit-supplier.json`
lists many Kits. The public spec, haxtheweb/lab-schema, has this same shape,
and our checks follow it (`vendor/lab-schema`).

```json
{ "haxLab": 1,
  "publisher": { "name": "Cyber HAX Kit", "url": "https://github.com/djfusco/cyber-hax-kit" },
  "labs": [ { "id": "soc", "name": "SOC console", "version": "0.1.0",
              "url": "https://<lab origin>/labs/soc/", "protocol": [1], "…": "…" } ] }
```

- **Each lab entry** has `id`, `name`, `description`, `icon`, `author`,
  `license`, `cost`, `version`, `url`, `versions`, `size`, `needs`,
  `protocol` and `goals`. At most 100 labs, each `id` unique.
- **A page names its lab** by the manifest's address and the lab's `id`
  (`<lab-embed lab="soc">`, `<cyber-lab tool-lab="soc">`). With only one lab
  listed, the id may be left out.
- **What gets loaded stays on the origin.** `url`, `versions` (after the
  version goes in) and `icon` must be on the manifest's origin.
  `<lab-embed>` checks the pinned version's address again.
- **Reference links may point anywhere.** `publisher.url`, `author.url` and
  `license.url` are links people read, so any https address will do.
- **Other rules.** `cost` is `free`, `free-with-upgrades` or `paid`.
  `version` is like `1.2.0` or `2.0.0-beta.1`, at most 40 characters, and a
  pinned version must match that pattern too. Text is one line of plain
  text, with no control, bidi or zero-width characters. `license.id` is an
  SPDX id. `needs` describes the current `version`; `needs.network` lists at
  most 20 internet origins (the learner's own computer is `needs.localAI`),
  with no repeats. At most 50 goals.
- **Draft 0** (`"haxLab": 0`, one lab at the top level) is still read, as a
  one-lab list, so the sites already made with it keep working. It is read
  with the version 1 rules, so a draft-0 manifest with control characters
  in its text, or a `license.id` that isn't SPDX, is now refused.
- **A page without a lab id works only while one lab is listed.** With two
  or more, a host doesn't guess: the page gets `lab-needed`. The spec says a
  publisher should not add a lab to a one-lab manifest that is already in
  use, and asks whether a manifest could name a default lab.

The Kit's own manifest is built by `scripts/hax-lab-manifest.mjs`, checked
by `labs/shared/hax-lab-manifest.js` (strictly: unknown fields are refused
for our own), and written by `scripts/build-pages.mjs`. Its origin is a
build setting: `--origin`, then `LAB_ORIGIN`, then the Vercel address. It
lists the SOC console only, as `soc`. The Linux terminal and CyberChef are
left out until phase 5 makes them speak the protocol; until then they are
plain (Tier 0) embeds.

**Adding a second lab to the Kit's manifest breaks `<cyber-lab>` pages
saved without `tool-lab`; phase 5 serves new tools from a separate origin
unless the spec adds a default-lab rule.**

Host your lab on its own registrable domain, and don't rely on forms,
pop-ups, dialogs or downloads inside the frame (`elements/lab-embed/README.md`,
"For lab developers"). The HAX team will host the default lab origin on its
own registrable domain (name to follow); until then the tools stay on
`cyber-hax-kit.vercel.app`.
