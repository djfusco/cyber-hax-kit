# The hax-lab protocol: a guide for lab authors

A lab tool (a terminal, a log console, any browser app) runs in an iframe on
its own origin. The page around it is the student's site, on a different
origin. The two talk over `postMessage`, using `labs/shared/hax-lab.js`. The
contract is the public spec [haxtheweb/lab-schema](https://github.com/haxtheweb/lab-schema),
version 1 (merged December 17), with the lab supplier file below. We pin it
in `vendor/lab-schema`. This page covers the lab side, which is the part you
write. The block in the page that embeds your lab and speaks to it is the
**lab block** (`<lab-embed>` here, `iframe-loader` in HAX).

## What the protocol is for

Your lab tells the page:

- that it is ready, and which goals it can report on (`ready`);
- how tall it wants to be (`resize`);
- what the learner did so far, when the page asks (`evidence`);
- the result of a check you made yourself, if any (`outcome`).

The page tells your lab its theme and locale (`context`), and asks for
evidence (`request-evidence`). That is all. The spec also allows an opaque
`learner` id, but only on a site launched to a Waypoint that signs visitors
in, and only for a signed-in visitor. The sites this Kit builds have no
sign-in, so its lab block never sends one. The
page never sends AI settings, keys or progress, and there is no message that
could carry them. If your lab needs AI, it uses its own settings on its own
origin.

## Using the lab side

```js
import { createLab, hostOriginFromPage } from './hax-lab.js'

const hostOrigin = hostOriginFromPage() // '' when not embedded by a lab block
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

- **The page's origin.** The lab block puts the page's origin in your URL as
  `?hax-lab-host=<origin>` (the parameter keeps its draft 0 name; it names
  the page, not a Waypoint host). `hostOriginFromPage()` reads it and refuses it if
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
- **`hax-lab-host` is the lab agreeing to talk to a page. It does not prove
  who the page is.** Any page that frames the lab can name its own origin, and
  it then receives what the learner does inside that frame: their searches,
  commands and chat. The lab never sends AI settings, keys or progress, and it
  says plainly when a page is connected (the SOC console shows a notice), but
  it can't tell a good page from a bad one.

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

## The lab block, briefly

In a HAX page the lab block is `<lab-embed>` (`elements/lab-embed/`): it
reads your supplier file, shows the learner what your lab says it needs,
frames it when they press Start the lab, and calls `connectLab` for you.
`<cyber-lab>` uses it for its tool. Read its README for what it takes from
your lab's entry in the supplier file (`size`, `needs`, `versions`,
`protocol`).

HAX itself will read lab supplier files in `iframe-loader`, the block that
already embeds pages (haxtheweb/issues#3496). Until that lands, `<lab-embed>`
is our reference implementation of the lab block.

`connectLab(iframe, { labOrigin, context, onOutcome })` is for the page. It
waits for `ready`, sends `context`, and gives you `requestEvidence()`, which
resolves with `{ commands, queries, notes, cut }`. Treat all of that as
untrusted text and show it with `textContent`, never `innerHTML`.

- Call it before the iframe loads.
- A lab with no supplier file (a plain address, Tier 0) is never spoken to:
  no `hax-lab-host`, no `connectLab`.
- The lab must be on a different origin from the page. Its sandbox needs
  `allow-scripts allow-same-origin`, so the lab keeps its own origin.
- Goals are fixed by the first `ready`. A later `ready` (the lab page reloaded
  in the frame) is a re-handshake: the page sends context again and keeps the
  first goals. Outcomes for goals not in that list are dropped.
- Evidence is accepted only as the answer to a request, with the request's
  id. One request runs at a time, and it times out after 5 seconds by
  default. A late answer to a request that timed out has the old id, so it is
  dropped and can't answer the next one.

## The supplier file (Tier 1)

Each lab supplier serves one file at `/.well-known/lab-supplier.json`, as
`application/json` with `Access-Control-Allow-Origin: *`. **It lists the
origin's labs**, under the supplier's `identity`, the way `kit-supplier.json`
lists a Kit supplier's Kits. The Kit's own file looks like this:

```json
{ "labSupplier": 1,
  "identity": { "name": "Cyber HAX Kit", "machineName": "cyber-hax-kit.vercel.app",
                "owner": "djfusco", "icon": "https://cyber-hax-kit.vercel.app/kit-icon.svg", "…": "…" },
  "default": "soc",
  "labs": [ { "id": "soc", "name": "SOC console", "version": "0.1.0",
              "url": "https://cyber-hax-kit.vercel.app/labs/soc/", "protocol": [1], "…": "…" } ] }
```

- **`identity`** is the same block as a Kit supplier's. `machineName` is the
  host name the file is served from; a lab block refuses a file whose
  `machineName` is another host, so a supplier can't take another's name.
- **Each lab** has `id`, `name`, `description`, `icon`, `author`,
  `license`, `cost`, `version`, `url`, `versions`, `size`, `needs`,
  `protocol` and `goals`. At most 100 labs, each `id` unique.
- **A page names its lab** as `<machineName>#<id>`, with the supplier
  file's address (`<lab-embed supplier="…" lab="cyber-hax-kit.vercel.app#soc">`,
  `<cyber-lab tool="…" tool-lab="cyber-hax-kit.vercel.app#soc">`). A page
  saved without an id gets the lab named by `default`; with no `default`,
  the only lab, and with more than one, `lab-needed`. A lab block never
  guesses.
- **What gets loaded stays on the origin.** `url`, `versions` (after the
  version goes in), each lab's `icon` and `identity.icon` must be on the
  supplier's origin. `<lab-embed>` checks the pinned version's address again.
- **Reference links may point anywhere.** `identity`'s `url`, `source`,
  `terms`, `privacy` and `plans`, and each lab's `author.url` and
  `license.url`, are links people read, so any https address will do.
- **Other rules.** `cost` is `free`, `free-with-upgrades` or `paid`.
  `version` is like `1.2.0` or `2.0.0-beta.1`, at most 40 characters, and a
  pinned version must match that pattern too. Text is one line of plain
  text, with no control, bidi or zero-width characters. `license.id` is an
  SPDX id. `needs` describes the current `version`; `needs.network` lists at
  most 20 internet origins (the learner's own computer is `needs.localAI`),
  with no repeats. At most 50 goals.
- **Approval.** When the author picks a lab in the Workbench, the lab block
  stores the supplier file's SHA-256 and the lab's `needs` and `protocol`
  (`approved`, `tool-approved`). If the lab later needs more, the published
  page does not load it until the author approves it again. So keep `needs`
  honest from the start, and don't widen it lightly.
- **Draft 0** (`"haxLab": 0`, one lab at the top level, at
  `/.well-known/hax-lab.json`) is still read during the move, as the spec
  allows: wrapped as a supplier of one lab named after its host, and checked
  with the version 1 rules. A lab block reads only draft 0 at that address.

The Kit's own file is built by `scripts/lab-supplier.mjs`, checked by
`labs/shared/lab-supplier.js` (strictly: unknown fields are refused for our
own), and written by `scripts/build-pages.mjs`. Its origin is a build
setting: `--origin`, then `LAB_ORIGIN`, then the Vercel address, and its
`machineName` is that origin's host. It lists the SOC console only, as
`soc`, its `default`. The Linux terminal and CyberChef are left out until
phase 5 makes them speak the protocol; until then they are plain (Tier 0)
embeds. The build also writes the same lab as a draft 0 file at
`/.well-known/hax-lab.json`, for sites built before version 1 (see
`docs/hosting.md`).

A second lab can now join the Kit's file: `default` keeps pages saved
without an id on the SOC console. Don't move `default` later; the spec
treats that as a new lab that the author approves again.

Host your lab on its own registrable domain, and don't rely on forms,
pop-ups, dialogs or downloads inside the frame (`elements/lab-embed/README.md`,
"For lab developers"). The HAX team will host the default lab origin on its
own registrable domain (name to follow); until then the tools stay on
`cyber-hax-kit.vercel.app`.
