# `<lab-embed>`: a browser lab from another site, for HAX

A block that shows a lab (a terminal, a log console, any browser app) from
its own web address, in a sandboxed frame. Before it loads, it says what the
lab needs. The learner presses **Start the lab**.

![The needs panel, before the lab loads](../../screenshots/lab-embed/needs-panel.png)

It is the host side of the lab embed contract (`specs/lab-embed.md` in
hax-cyber-platform): Tier 1 (a manifest) and Tier 2 (the hax-lab protocol),
with Tier 0 (a plain embed) as the fallback. `<cyber-lab>` uses it for its
tool. The public spec for the same contract, haxtheweb/lab-schema, is being
drafted; our checks follow its draft (`vendor/lab-schema`).

HAX will read lab manifests in `iframe-loader`, the block that already
embeds pages (haxtheweb/issues#3496), rather than add `<lab-embed>` to core.
Until that lands, `<lab-embed>` is our reference implementation of the host
side.

## For authors: adding a lab to a page

1. Add a **Lab embed** block (Blocks, then search "lab").
2. In its settings:
   - **Lab description address**: the lab's description, an address that
     ends in `/.well-known/hax-lab.json`. The lab must be on another site
     than your course.
   - **Lab**: which lab in the description, by its id, such as `soc`. One
     description lists every lab on its site. Leave it empty when it lists
     only one.
   - **Lab version**: such as `1.2.0`, so the lab keeps working the same
     way. Leave it empty for the lab's current version. If the lab offers no
     versions, its current one is used, and learners are told.
   - **Plain lab address**: for a lab with no description, or in case its
     description can't be loaded. It is shown as a plain embed, which can't
     send the page anything.
   - **Title**: the lab's name for screen readers and the start panel. Leave
     it empty to use the name in the lab's description.
   - **Start without asking** (advanced, off by default): load the lab
     without the Start button. This applies only when the lab's description
     says it needs nothing but its own site. A lab that reaches other sites,
     an AI app on the learner's computer, or a camera always asks. So does a
     lab pinned to a version other than its current one, because its
     description says what the current version needs, not the pinned one.

While you edit, the block shows where the lab will load, and the lab itself
does not run.

```html
<lab-embed manifest="https://labs.example.edu/.well-known/hax-lab.json" lab="soc" version="1.2.0"></lab-embed>
<lab-embed src="https://labs.example.edu/cyberchef/" lab-title="CyberChef"></lab-embed>
```

## For learners: what happens

- **Before it loads**, the block says where the lab is from and what it
  says it needs: which other sites it talks to, whether it may reach an AI
  app on your computer (such as Ollama), and whether it wants a camera. It
  also says that this is the lab's own claim, which the page can't check.
- **Start the lab** loads it. **Open the lab in a new tab** is always there
  too.
- **A plain embed** (Tier 0) says so: the page can't say what it needs, and
  the lab can't send the page your work.
- **What the lab reports** about your work, if it reports anything, is
  listed under the lab. It is shown, not counted or recorded. Inside a
  `<cyber-lab>` it is not shown: the lab's own checks are what you see there.

![The SOC console connected, inside a page](../../screenshots/lab-embed/alone-connected.png)

![A plain embed: CyberChef](../../screenshots/lab-embed/tier0.png)

![A description that can't be used, so the plain address is used](../../screenshots/lab-embed/tier0-fallback.png)

## For lab developers

Serve one manifest at `/.well-known/hax-lab.json` on your lab origin, as
`application/json` with `Access-Control-Allow-Origin: *`
(`docs/hax-lab-protocol.md` covers the lab side and the full rules). It
lists the origin's labs (version 1):

```json
{ "haxLab": 1,
  "publisher": { "name": "Example labs", "url": "https://www.example.org/" },
  "labs": [ { "id": "soc", "name": "SOC console", "version": "1.2.0",
              "url": "https://labs.example.org/soc/1.2.0/",
              "versions": "https://labs.example.org/soc/{version}/",
              "needs": { "network": ["self"], "localAI": true }, "protocol": [1] } ] }
```

A page names a lab by the manifest's address and the lab's `id` (`lab`).
With one lab listed, `lab` may be left out; with more, a page without it,
or with an id that isn't listed, is refused (or falls back to its plain
`src`). Every rule below applies to the chosen lab's entry. Lab ids are
unique, at most 100 labs. A draft-0 manifest (`"haxLab": 0`, one lab at the
top level) is still read, as a one-lab list, so sites already made with it
keep working. It is read with the version 1 rules: control characters in its
text, or a `license.id` that isn't SPDX, are now refused.

Don't add a lab to a one-lab manifest that is already in use: pages saved
without `lab` get `lab-needed` once a second lab is listed. Serve the new
lab from a new origin's manifest instead.

What `<lab-embed>` reads from the entry:

| Field | What it does |
|---|---|
| `id` | The lab's id in the list, which a page stores as `lab`. |
| `name` | Shown in the panel and used as the frame's title. |
| `url` | The lab page. It must be on the manifest's own origin. |
| `version`, `versions` | `version` is like `1.2.0` or `2.0.0-beta.1`, at most 40 characters. `versions` is a URL with `{version}` in it. A page that pins a version (it must match the same pattern) gets that URL; it must still be on the manifest's origin, or the lab is refused. |
| `size` | `minHeight` (capped at 2000) and `aspect` (such as `16:9`) size the frame. On a phone the frame is 70% of the screen's height. |
| `needs` | `network` (`"self"` or internet origins, at most 20, no repeats; never this computer or a private network), `localAI`, `camera`: shown before the lab loads. They describe the current `version`; a page pinned to another version is told so and always asks. `localAI: true` adds `local-network-access`, `local-network` and `loopback-network` to the frame's `allow`, as `iframe-loader` does. The camera is never given to an embedded lab; the panel says to open the lab in a new tab. |
| `protocol` | Must list `1` for the page to speak the hax-lab protocol. Otherwise the lab is framed but not spoken to. |
| `goals` | Labels for your `outcome` messages, at most 50. |

`url`, `versions` and `icon` are what gets loaded, so they must be on the
manifest's own origin. `author.url`, `license.url` and `publisher.url` are
reference links, so they may be any https address. Text is one line of plain
text (no control, bidi or zero-width characters), `cost` is `free`,
`free-with-upgrades` or `paid`, and `license.id` is an SPDX id. Fields the
element doesn't know are ignored.

A lab with only `"network": ["self"]` (or its own origin), no `localAI` and
no `camera` is the only kind an author can let start without asking. Say
what you need honestly: the less you need, the less learners are asked.

**Where to host a lab.** Host it on its own registrable domain (such as
`labs-example.org` for a course on `example.edu`), not on a sibling
subdomain of the course site (`labs.example.edu`). A sibling subdomain is
allowed, because it is a different origin, but it is the same site: its
pages can set cookies for `example.edu` that the course site then
receives. The HAX team will host the default lab origin on its own
registrable domain, for this reason; the name is to follow.

**Any static host works**, GitHub Pages included. browser.hax.cloud no
longer sends `Cross-Origin-Embedder-Policy`, so a lab in Make needs no
special headers. On a page that is cross-origin isolated, the frame gets
`credentialless`, as `iframe-loader` does, and loads without them too.

**What the frame doesn't allow.** The sandbox is `allow-scripts
allow-same-origin` only. There is no `allow-forms`, `allow-popups`,
`allow-modals` or `allow-downloads`, so your lab can't submit forms, open
windows or tabs, show `alert` or `confirm`, or download files while
embedded. Don't rely on them; the page's "Open the lab in a new tab" link is
there for anything that needs them.

**http while you develop.** `http://localhost`, `127.0.0.1` and `[::1]`
addresses are accepted only when the page itself is on one of those hosts.
A published course page always needs your lab on https.

### The element's API

For a parent element, such as `<cyber-lab>`, or any page script:

| | |
|---|---|
| `manifest`, `lab`, `version`, `src`, `lab-title`, `start-without-asking` | The settings above. Changing one resolves the lab again. |
| `start()` | Loads the lab, as Start the lab does. Resolves to `false` when there is nothing to start. |
| `connected` | `true` once the lab has said `ready`. |
| `goals` | The goals from the lab's `ready`. |
| `outcomes` | What the lab reported, one entry per goal. Shown, never counted. |
| `requestEvidence()` | Resolves with `{ commands, queries, notes, cut }` from the lab. Rejects unless the lab is connected, and after 5 seconds without an answer. Treat it as untrusted text. |
| `lab-embed-ready` | Event, once per start: `{ goals, name, version, labOrigin }`. |
| `lab-embed-outcome` | Event: `{ goal, label, result, evidence }`. `result` is `met`, `partly` or `not_yet`. For showing, never for counting (Dave, 2026-12-08). |
| `hideOutcomes` | Property, for a parent that shows its own checks: don't list the lab's outcomes. `<cyber-lab>` sets it. |
| `lab-embed-closed` | Event, not bubbling: the frame was taken down (HAX moved the block, or edit mode). The lab must be started again. |
| `lab-embed-error` | Event: `{ error, fallback }`. `error` is a code: `no-lab`, `bad-url`, `same-origin`, `manifest-url`, `manifest-fetch`, `manifest-invalid`, `version`, `lab-needed` (the manifest lists more than one lab and `lab` is empty), `lab-unknown` (it doesn't list that lab). `fallback: true` means the plain address is used instead. |

The events bubble and are composed, so a page script hears them even though
HAX keeps page content inside its own shadow roots.

## How it is built

Lit and DDD (`DDDSuper(I18NMixin(LitElement))`), laid out as the
`hax webcomponent` scaffold lays it out.

| File | What it does |
|---|---|
| `lab-embed.js` | The element: settings, the needs panel, the frame, the status, HAX hooks. |
| `lib/resolve.js` | Where the lab lives: fetching and checking the manifest, version pinning, the origin checks, the frame's attributes. Pure. |
| `lib/session.js` | One lab on a page: resolve, start, `connectLab`, the events. Plain JS, tested in Node with fake windows. |
| `lib/panel.js` | The words of the needs panel. |
| `lib/strings.js` | English chrome for `this.t`. |
| `lib/lab-embed.haxProperties.json` | HAX settings and `demoSchema`. |

### Security rules

- **When the manifest is fetched.** Once the block comes within about a
  screen of view (an `IntersectionObserver`), whether or not the learner
  presses Start. That request tells the lab's host that the page was
  opened (with the page's origin as referrer); the lab page itself loads
  only after Start.
- **The manifest** is fetched with `credentials: 'omit'`,
  `redirect: 'error'` and `referrerPolicy: 'strict-origin-when-cross-origin'`,
  with a 10 second limit and a 64 KB cap (checked against `Content-Length`,
  and while reading). `validateManifest` (`labs/shared/hax-lab-manifest.js`)
  checks the whole list: every lab's `url`, `versions` and `icon` are on the
  manifest's own origin, and the ids are unique. Then the page's `lab` picks
  one entry, and every rule here applies to it. The pinned version's URL is
  checked again after the version goes in, and the version itself must
  match the spec's pattern (`1.2.0`, `2.0.0-beta.1`; no `v1`, `latest` or
  `+build`).
- **Addresses** must be `https`, with no user name or password. `http` on
  `localhost`, `127.0.0.1` or `[::1]` is accepted only when the page itself
  is on one of those hosts, so a published page never reaches into the
  learner's computer. `blob:`, `data:`, `javascript:`
  and `file:` are refused: a `blob:` URL's origin is its creator's, so the
  scheme is checked, not only the origin.
- **A lab on the page's own origin is refused**, as a manifest, a plain
  address or a fallback. With `allow-scripts allow-same-origin`, a frame on
  the same origin would be no boundary.
- **The frame** has `sandbox="allow-scripts allow-same-origin"` (as
  `iframe-loader`), `allow="clipboard-write"`, plus `local-network-access;
  local-network; loopback-network` only when the lab's entry says
  `needs.localAI: true` and it speaks the protocol, `referrerpolicy`
  `strict-origin-when-cross-origin`, and `credentialless` on a cross-origin
  isolated page.
- **Tier 0 never speaks the protocol**: no `hax-lab-host` in its address, no
  `connectLab`, no listener for its messages, and never local network
  access.
- **The lab gets theme and locale only**: no learner id, no AI settings, no
  keys, no progress, no answers. `requestEvidence()` is the only way the
  page asks for anything.
- **What the lab sends is untrusted**, cleaned by `labs/shared/hax-lab.js`,
  and shown only as text. Outcomes are capped at 50 and never counted.
  Inside `<cyber-lab>` they are not shown, and `<cyber-lab>` stops
  `lab-embed-outcome` there, so page code can't count them either.
- **Start without asking** needs the manifest's current version: its
  `needs` say nothing about other versions.
- **A sibling subdomain** of the site (same registrable domain) is allowed
  but can set cookies for the parent domain. Host labs elsewhere (see "Where
  to host a lab").
- **Nothing loads before the learner says so**, unless the author turned on
  Start without asking and the lab needs only its own site.

## Tests

`npm run precheck` runs them all:

- `test/lab-embed.test.js`: manifest resolution, list manifests and `lab`
  (needed with more than one lab, unknown ids, every rule on the chosen
  entry, draft 0 still read), version pinning, the
  origin checks (including `blob:` and the page's own origin), the fetch
  options and caps, the sandbox and `allow` attributes, the Tier 0 path,
  the needs panel's words, Start without asking, the events and
  `requestEvidence()` over fake windows, and source checks.
- `test/lab-embed-fuzz.test.js`: property tests with hostile manifests,
  hostile list manifests and `lab` ids, and hostile `manifest`, `version`
  and `src` values.
- `test/hax-lab-manifest.test.js` and `test/lab-schema.test.js`: the
  validator's rules for list manifests, and the Kit's own manifest against
  the pinned spec draft's schema and rules.
- `test/cyber-lab.test.js` keeps its tool frame tests, now against
  `lib/resolve.js`.

### The demo

Checked inside the real HAX editor (`<h-a-x>`), built as static files the
way PRAW's `hax-element-demo` skill describes, with the SOC console and
CyberChef from a second local origin (`127.0.0.1:5173`) and the page on
`localhost:8130` with COEP `credentialless`. A puppeteer-core script in real
Chrome checked 41 things, all passing:

- the HAX store wiring and settings;
- the needs panel before anything loads, and that Start without asking does
  not apply to the SOC console (it reaches openrouter.ai and an AI app);
- the keyboard path: Tab to Start the lab, Enter, focus moves into the frame;
- the frame's sandbox, `allow`, `credentialless` and `hax-lab-host`;
- `lab-embed-ready` and `requestEvidence()`;
- Tier 0, alone and as the fallback for a description on the page's own
  origin (which is never fetched);
- `<cyber-lab>` with its tool in `<lab-embed>`: a full check, by hash and
  by a stand-in AI from the tool's evidence, one conforming xAPI record;
- axe on every state in light and dark; reduced motion; 360px, before and
  after Start;
- HAX edit mode, and that the saved HTML keeps only the settings and
  survives a save, load, save.

The demo is throwaway and not in this repo. The screenshots are in
`screenshots/lab-embed/`.

## Not done yet

- Translations: English only. Strings go through `this.t`, ready for
  `locales/`.
- Theme changes after the lab starts are not sent to the lab again.
- Being in HAX: manifest support goes into `iframe-loader` instead
  (haxtheweb/issues#3496), ported from this element once the public spec
  is out.
