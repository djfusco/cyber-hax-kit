# `<lab-embed>`: a browser lab from another site, for HAX

A block that shows a lab (a terminal, a log console, any browser app) from
its own web address, in a sandboxed frame. Before it loads, it says what the
lab needs. The learner presses **Start the lab**.

![The needs panel, before the lab loads](../../screenshots/lab-embed/needs-panel.png)

It is a **lab block**, the page side of the HAX lab spec,
[haxtheweb/lab-schema](https://github.com/haxtheweb/lab-schema) version 1
(pinned in `vendor/lab-schema`): Tier 1 (a lab supplier file) and Tier 2
(the hax-lab protocol), with Tier 0 (a plain embed) as the fallback.
`<cyber-lab>` uses it for its tool.

HAX will read lab supplier files in `iframe-loader`, the block that already
embeds pages (haxtheweb/issues#3496), rather than add `<lab-embed>` to core.
Until that lands, `<lab-embed>` is our reference implementation of a lab
block.

## For authors: adding a lab to a page

1. Add a **Lab embed** block (Blocks, then search "lab").
2. In its settings:
   - **Lab supplier file**: the lab supplier's file, an address that ends
     in `/.well-known/lab-supplier.json`. The lab must be on another site
     than your course.
   - **Lab version**: such as `1.2.0`, so the lab keeps working the same
     way. Leave it empty for the lab's current version. If the lab offers no
     versions, its current one is used, and learners are told.
   - **Plain lab address**: for a lab with no supplier file, or in case the
     file can't be loaded. It is shown as a plain embed, which can't send
     the page anything.
   - **Title**: the lab's name for screen readers and the start panel. Leave
     it empty to use the lab's own name.
   - **Start without asking** (advanced, off by default): load the lab
     without the Start button. This applies only after you approve the lab,
     and only when it says it needs nothing but its own site. A lab that
     reaches other sites, an AI app on the learner's computer, or a camera
     always asks. So does a lab pinned to a version other than its current
     one, because the supplier file says what the current version needs.
3. In the block, press **Check the lab**. It reads the supplier file and
   shows the supplier (with its origin: no trust list is checked here, so it
   is shown as not certified), each of its labs with its tags (Reports
   progress, Reaches your computer, Asks for a camera, Own origin only, and
   its cost) and what it says it needs. **Approve and use** a lab: the block
   stores its reference (`lab`, such as `cyber-hax-kit.vercel.app#soc`) and
   what you approved (`approved`: the supplier file's SHA-256, and the
   lab's needs and protocol). Save the page.

If the lab later needs more than you approved (another site, an AI app on
the learner's computer, a camera, or it starts talking to the page), the
published page does not load it, and says it changed since you chose it.
Check the lab again to see what changed and approve it again. If it needs
less, it keeps working, and Check the lab brings the record up to date.

While you edit, the lab itself does not run.

```html
<lab-embed supplier="https://labs.example.edu/.well-known/lab-supplier.json" lab="labs.example.edu#soc" version="1.2.0"></lab-embed>
<lab-embed src="https://labs.example.edu/cyberchef/" lab-title="CyberChef"></lab-embed>
```

Pages saved before version 1 name a draft 0 file in `manifest`
(`/.well-known/hax-lab.json`), and maybe a bare id (`lab="soc"`). They keep
working. Check the lab moves such a page to its origin's
`lab-supplier.json` and the full reference, when that file lists the lab.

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

Serve one lab supplier file at `/.well-known/lab-supplier.json` on your
lab origin, as `application/json` with `Access-Control-Allow-Origin: *`
(`docs/hax-lab-protocol.md` covers the lab side and the full rules). It
names you and lists the origin's labs:

```json
{ "labSupplier": 1,
  "identity": { "name": "Example labs", "machineName": "labs.example.org", "owner": "Example labs" },
  "default": "soc",
  "labs": [ { "id": "soc", "name": "SOC console", "version": "1.2.0",
              "url": "https://labs.example.org/soc/1.2.0/",
              "versions": "https://labs.example.org/soc/{version}/",
              "needs": { "network": ["self"], "localAI": true }, "protocol": [1] } ] }
```

`identity.machineName` must be the host name the file is served from, or
the file is refused. A page names a lab as `<machineName>#<id>`. A page
saved without an id gets `default`; with no `default`, the only lab, and
with more than one, it is refused (or falls back to its plain `src`). A
reference to another supplier, or an id that isn't listed, is refused too.
Every rule below applies to the chosen lab's entry. Lab ids are unique, at
most 100 labs. A draft 0 file (`"haxLab": 0`, one lab at the top level, at
`/.well-known/hax-lab.json`) is still read, as a supplier of one lab named
after its host, with the version 1 rules.

When you add a lab to a file that pages already use without an id, set
`default` to the lab they have now, in the same change, and don't move it
later: a lab block treats that like a new lab, which the author approves
again.

What `<lab-embed>` reads from the entry:

| Field | What it does |
|---|---|
| `id` | The lab's id in the list. A page stores `<machineName>#<id>` as `lab`. |
| `name` | Shown in the panel and used as the frame's title. |
| `url` | The lab page. It must be on the supplier's own origin. |
| `version`, `versions` | `version` is like `1.2.0` or `2.0.0-beta.1`, at most 40 characters. `versions` is a URL with `{version}` in it. A page that pins a version (it must match the same pattern) gets that URL; it must still be on the supplier's origin, or the lab is refused. |
| `size` | `minHeight` (capped at 2000) and `aspect` (such as `16:9`) size the frame. On a phone the frame is 70% of the screen's height. |
| `needs` | `network` (`"self"` or internet origins, at most 20, no repeats; never this computer or a private network), `localAI`, `camera`: shown before the lab loads, and recorded when the author approves the lab. They describe the current `version`; a page pinned to another version is told so and always asks. `localAI: true` adds `local-network-access`, `local-network` and `loopback-network` to the frame's `allow`, as `iframe-loader` does. The camera is never given to an embedded lab; the panel says to open the lab in a new tab. |
| `protocol` | Must list `1` for the page to speak the hax-lab protocol. Otherwise the lab is framed but not spoken to. |
| `goals` | Labels for your `outcome` messages, at most 50. |
| `cost` | Shown in the Workbench as a tag, linking to `identity.plans`. A cost the spec doesn't list is shown as not stated. |

`url`, `versions`, each lab's `icon` and `identity.icon` are what gets
loaded, so they must be on the supplier's own origin. `author.url`,
`license.url` and `identity`'s `url`, `source`, `terms`, `privacy` and
`plans` are reference links, so they may be any https address. Text is one
line of plain text (no control, bidi or zero-width characters), `cost` is
`free`, `free-with-upgrades` or `paid`, and `license.id` is an SPDX id.
Fields the element doesn't know are ignored. Tags come only from these
fields, never from text you write.

A lab with only `"network": ["self"]` (or its own origin), no `localAI` and
no `camera` is the only kind an author can let start without asking. Say
what you need honestly: the less you need, the less learners are asked, and
a lab whose needs grow stops loading on published pages until each author
approves it again.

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
| `supplier`, `lab`, `approved`, `version`, `src`, `lab-title`, `start-without-asking` | The settings above. Changing one resolves the lab again. `manifest` is still read, for pages saved before version 1. |
| `editing` | Property, for a parent such as `<cyber-lab>`: HAX is editing, so show the Workbench check instead of the lab. |
| `workbenchCheck()`, `approve(ref)` | What Check the lab and Approve and use do, while editing. |
| `lab-embed-approve` | Event, cancelable, not bubbling: `{ supplier, lab, approved }`, when the author approves a lab. Unless a parent cancels it (`<cyber-lab>` does, and stores them as `tool`, `tool-lab` and `tool-approved`), the block sets them on itself. |
| `start()` | Loads the lab, as Start the lab does. Resolves to `false` when there is nothing to start. |
| `connected` | `true` once the lab has said `ready`. |
| `goals` | The goals from the lab's `ready`. |
| `outcomes` | What the lab reported, one entry per goal. Shown, never counted. |
| `requestEvidence()` | Resolves with `{ commands, queries, notes, cut }` from the lab. Rejects unless the lab is connected, and after 5 seconds without an answer. Treat it as untrusted text. |
| `lab-embed-ready` | Event, once per start: `{ goals, name, version, labOrigin }`. |
| `lab-embed-outcome` | Event: `{ goal, label, result, evidence }`. `result` is `met`, `partly` or `not_yet`. For showing, never for counting (Dave, 2026-12-08). |
| `hideOutcomes` | Property, for a parent that shows its own checks: don't list the lab's outcomes. `<cyber-lab>` sets it. |
| `lab-embed-closed` | Event, not bubbling: the frame was taken down (HAX moved the block, or edit mode). The lab must be started again. |
| `lab-embed-error` | Event: `{ error, fallback }`. `error` is a code: `no-lab`, `bad-url`, `same-origin`, `supplier-url`, `supplier-fetch`, `supplier-invalid`, `version`, `lab-needed` (the file lists more than one lab, has no `default`, and `lab` is empty), `lab-unknown` (it doesn't list that lab), `lab-other-supplier` (`lab` names another supplier), `lab-changed` (it now needs more than was approved; never falls back to the plain address). `fallback: true` means the plain address is used instead. |

The events bubble and are composed, so a page script hears them even though
HAX keeps page content inside its own shadow roots.

## How it is built

Lit and DDD (`DDDSuper(I18NMixin(LitElement))`), laid out as the
`hax webcomponent` scaffold lays it out.

| File | What it does |
|---|---|
| `lab-embed.js` | The element: settings, the needs panel, the frame, the status, HAX hooks. |
| `lib/resolve.js` | Where the lab lives: fetching and checking the supplier file, picking the lab, the approval check, version pinning, the origin checks, the frame's attributes. Pure. |
| `lib/workbench.js` | Check the lab, for authors: the supplier, its labs' tags and needs, what changed since the approval, and the record to store. Pure. |
| `lib/session.js` | One lab on a page: resolve, start, `connectLab`, the events. Plain JS, tested in Node with fake windows. |
| `lib/panel.js` | The words of the needs panel. |
| `lib/strings.js` | English chrome for `this.t`. |
| `lib/lab-embed.haxProperties.json` | HAX settings and `demoSchema`. |

### Security rules

- **When the supplier file is fetched.** Once the block comes within about
  a screen of view (an `IntersectionObserver`), whether or not the learner
  presses Start. That request tells the lab supplier that the page was
  opened (with the page's origin as referrer); the lab page itself loads
  only after Start. In the editor, only when the author presses Check the
  lab.
- **The supplier file** is fetched with `credentials: 'omit'`,
  `redirect: 'error'` and `referrerPolicy: 'strict-origin-when-cross-origin'`,
  with a 10 second limit and a 64 KB cap (checked against `Content-Length`,
  and while reading). Its address must end in
  `/.well-known/lab-supplier.json` (or draft 0's `/.well-known/hax-lab.json`).
  `validateSupplier` (`labs/shared/lab-supplier.js`) checks the whole file:
  `identity.machineName` is the host it came from, every lab's `url`,
  `versions` and `icon`, and `identity.icon`, are on its origin, the ids are
  unique, and `default` is one of them. Then the page's `lab` reference
  picks one entry, never a guess, and every rule here applies to it.
- **Approval.** When `approved` is for this lab and the lab now needs more
  (a new origin, a `network` it no longer states, `localAI` or `camera`
  turned on), the lab is not loaded, by frame or by plain address. The pinned version's URL is
  checked again after the version goes in, and the version itself must
  match the spec's pattern (`1.2.0`, `2.0.0-beta.1`; no `v1`, `latest` or
  `+build`).
- **Addresses** must be `https`, with no user name or password. `http` on
  `localhost`, `127.0.0.1` or `[::1]` is accepted only when the page itself
  is on one of those hosts, so a published page never reaches into the
  learner's computer. `blob:`, `data:`, `javascript:`
  and `file:` are refused: a `blob:` URL's origin is its creator's, so the
  scheme is checked, not only the origin.
- **A lab on the page's own origin is refused**, as a supplier file, a plain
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
- **The lab gets theme and locale only**: no AI settings, no keys, no
  progress, no answers, and no learner id (the spec sends one only where a
  Waypoint signs visitors in; these sites have no sign-in). `requestEvidence()` is the only way the
  page asks for anything.
- **What the lab sends is untrusted**, cleaned by `labs/shared/hax-lab.js`,
  and shown only as text. Outcomes are capped at 50 and never counted.
  Inside `<cyber-lab>` they are not shown, and `<cyber-lab>` stops
  `lab-embed-outcome` there, so page code can't count them either.
- **Start without asking** needs the lab's current version (its `needs`
  say nothing about other versions) and the author's approval stored on the
  page, with the lab asking for no more.
- **A sibling subdomain** of the site (same registrable domain) is allowed
  but can set cookies for the parent domain. Host labs elsewhere (see "Where
  to host a lab").
- **Nothing loads before the learner says so**, unless the author turned on
  Start without asking, approved the lab, and it needs only its own site.

## Tests

`npm run precheck` runs them all:

- `test/lab-embed.test.js`: supplier file resolution, picking a lab by
  reference (default, one lab, another supplier, draft 0 still read),
  approval and `lab-changed`, the Workbench check and approval record,
  version pinning, the origin checks (including `blob:` and the page's own
  origin), the fetch options and caps, the sandbox and `allow` attributes,
  the Tier 0 path, the needs panel's words, Start without asking, the
  events and `requestEvidence()` over fake windows, and source checks.
- `test/lab-embed-fuzz.test.js`: property tests with hostile supplier
  files, draft 0 files, lab references and approval records, hostile
  Workbench checks, and hostile `supplier`, `version` and `src` values.
- `test/lab-supplier.test.js` and `test/lab-schema.test.js`: the
  validator's rules, the hash and tags, and the Kit's own supplier file
  against the pinned spec's schema and rules.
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
- Being in HAX: supplier file support goes into `iframe-loader` instead
  (haxtheweb/issues#3496), ported from this element.
- Trust lists and install control: Check the lab shows every supplier as
  not certified, and nothing can be turned off per install.
- The Workbench check and approval were checked in Node, not yet in the
  real HAX editor (the demo above predates them).
