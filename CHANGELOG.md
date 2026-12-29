# Changelog

## Unreleased

- **Node 26, the current LTS** (PRAW rule 92dfb3b2, updated Dec 29): `.nvmrc`, `engines` (Vercel builds with it) and the docs.
- **The pattern-speed test checks growth, not milliseconds.** It failed once on a shared CI runner (4.6 s against a 4 s limit) after the move to Node 26. It now checks that doubling the evidence at most triples the time, which a backtracking engine fails by far (RegExp's `a*a*a*b`: 11x). A 30 s ceiling still catches a hang.
- **Skeleton accessibility (file Kit 26.12.2).** Skills and Missions list
  each lab under an h2 (they skipped from h1 to h3), and every
  `<iframe-loader>` has a `title` (`embed()` now requires `frameTitle`). A
  test checks frame titles and heading order on every skeleton page.
- **A lab version with half a surrogate pair is refused, not thrown.**
  `validateSupplier` put the version into the versions address before
  checking it, so `encodeURIComponent` threw a URIError. It now uses the
  version only when it is valid (#28).
- **Open in HAX when the tab is stopped.** Some browser extensions make
  `window.open` return nothing, even with pop-ups allowed, so Chrome showed
  "blocked". The wizard and the Lab Kit now offer an "Open HAX in a new tab"
  link instead (`rel="opener"`, not a pop-up), and hand the site to the tab
  it opens (`src/handoff.js` `haxLink`, `waitForHax`). That tab must be a
  top-level window at the Workbench origin that this page opened; the other
  sender rules are unchanged.
- **Phase 5: lab updates** ([docs/add-your-lab.md, Updating a lab](docs/add-your-lab.md#updating-a-lab)).
  - **The version in runner addresses:** new lab pages ask for
    `labs/runner/?lab=<id>[&ai=..]&version=v<n>&layout=shared`
    (`labs/shared/runner-address.js`). A word, not a bare number, so the
    no-answers scan can't mistake it for an answer. No version, a bad one or
    a repeated one reads as version 1; every old address works as before.
  - **Earlier versions are kept** in `catalog/<kind>/<id>/versions/<n>.yaml`,
    compiled to `src/data/lab-versions.js`, with a learner-facing note per
    version (`changes:`) and `changed_goals:` for goals whose answer changed.
    `catalog/versions.lock.json` (`npm run lock:versions`) records what was
    released; the build and `check:lab` refuse edits to released versions,
    missing notes, goals that change meaning, and answer changes without a
    new version.
  - **The runner** runs the version the page asks for and, when the Kit has
    a newer one, shows what changed, which goals keep their results and
    which start again, with **Update this lab** and **Keep my version**
    (native buttons, a live region, focus moved to the outcome). Never
    switches by itself. The choice is kept in this browser
    (`cyberkit.labversions.v1`), never in the site. Update keeps results for
    unchanged goals and sets changed ones aside in the progress record
    (`earlier`), never deleting them; `cyberkit.progress.v1` records from
    before read the same.
  - **The newest page text** (`labs/text/?lab=<id>`): the notice says the
    HAX page around the lab is not updated and links here.
  - `<cyber-lab>` (the exercise site) is not versioned this way: its goals
    are part of the HAX page.
  - Review fixes: CI compares released versions with the pull request's
    base branch (`npm run check:versions -- --base <ref>`), so a pull
    request can't rewrite its own lock; the lock is written only when a
    version is released. A record's version never goes down, a check on an
    older version doesn't record goals that differ, and a merge brings the
    older record forward first. A Keep in one tab can't undo an Update in
    another, and an Update made elsewhere is followed. A removed goal id is
    never reused. The newest page text covers the Lab Kit's labs too.
  - No real lab is at version 2 yet. The demo is a test fixture,
    `test/fixtures/lab-update` (Reading logs by eye as version 2).
  - Tests: `test/lab-versions.test.js` (fast-check seeds 5501-5511);
    `scripts/e2e-updates.mjs` (real Chrome, keyboard only, light and dark,
    390 and 320 px, axe, reload; `--hax` makes a site in Make while the lab
    is version 1 and opens it again after the Kit moves to version 2).

- **Phase 4: Kits and student choice** ([docs/for-instructors.md](docs/for-instructors.md)).
  - **Make a Kit** (`/kit-maker/`, linked from the home page): browse the
    whole library, filter (how it connects, kind, nothing to install,
    search), pick labs, mark some as suggested, put them in order, name the
    Kit and **Copy link** (with a live-region confirmation).
  - **The library is the whole catalog** (`ALL_LAB_IDS`): Make a Kit and the
    wizard opened from a Kit link offer every lab, the Lab Kit's own
    (spotting-phishing, passwords-and-hashing, incident-response-tabletop)
    too. The wizard builds their pages with the same `labPage` the Lab Kit
    uses. Without a Kit link, each Kit offers exactly what it did.
  - **The Kit lives only in the link's fragment**, `#kit=` + base64url of
    `{v:1, n, l, s}` (`src/kit-link.js`). No server, account, storage or
    tracking. Every read is untrusted: a 12,000-character cap before
    decoding, strict base64url and JSON, unknown fields refused, the name as
    one plain line, lab ids by lab-schema's rule, unique, at most 100.
  - **The wizard from a Kit link:** "Made by an instructor — not checked by
    HAX" and the name in quotes; the Kit's labs first, suggested ones ticked;
    **Select all**, **Clear**, **Add more from the library** with the same
    filters; **Make another site from this Kit** after a build. Missing labs
    are skipped and named. The Kit never reaches HAX or the site.
  - Without a Kit link (or with one that can't be read), the wizard, the Lab
    Kit and packs/ offer what they did before; tests compare the built bytes.
  - **Behaviour change, also without a Kit:** in the wizard, unticking the
    real Splunk lab (or Clear) no longer brings it back through the old
    `docker` answer. The ticks are the whole choice. An old answer set's
    `docker: true` still adds the lab when it is first read.
  - With a Kit, an empty choice stops at step 3 with a plain note, instead of
    building the goal's labs.
  - A Kit name can't hold hidden, overlay or stacked characters, must have a
    letter or digit, and can't claim to be checked or approved (HAX,
    certified, approved, verified, official, endorsed, trusted, check marks).
    The skipped-labs note names at most five ids, never one that reads like
    a claim, and counts the rest. Only canonical JSON is read: whole
    numbers, JSON.stringify's spelling, fields in order. Both pages reload
    when the address gains, changes or loses a Kit link. Up and Down say
    where the lab moved.
  - Tests: `test/kits.test.js` with a fake library of 100 labs
    (`test/fixtures/library-100`, not in the catalog), fast-check seeds
    4401-4410; `scripts/e2e-kits.mjs` (real Chrome, keyboard only, light and
    dark, 390 and 320 px, axe); `scripts/e2e.mjs --hax --kit`.

- **Phase 3: cyberAlfred as an optional companion** (pilot: the Wireshark lab).
  Every lab works without it.
  - **Result file format, [docs/result-file.md](docs/result-file.md):** a
    JSON file of at most 16 KB with the lab, its version, a UTC date, each
    goal's result (`met`, `partly`, `not_yet` or `not_checked`) and short
    plain-text feedback. No other fields. A kit format that reuses
    lab-schema's words; not a lab-schema extension.
  - **My progress: Load a result file.** Read in the browser, never
    uploaded; 16 KB cap; UTF-8 and strict JSON (no repeated keys); every
    field checked as untrusted; the lab must be in the library and each goal
    one of its goals. A text-only preview with **Add to my progress** and
    **Cancel**. Kept under its own key (`cyberkit.cyberalfred.v1`), checked
    again when read, labelled "Reported by cyberAlfred" and "Practice, not a
    grade", and shown apart from the kit's hash-checked answers: it never
    marks a typed answer as right. "Not checked" is shown as such.
  - **`companion: cyberalfred`** in lab.yaml (program labs only) and a public
    exercise file beside it, `cyberalfred.yaml`, served at
    `/labs/programs/<id>/cyberalfred.yaml` as `application/yaml`. The build
    and `check:lab` refuse any field cyberAlfred doesn't take from the web
    (no `check`, `signing_key`, `sources`, `hax_source`) and any answer.
  - **The lab page** gets "Practice with cyberAlfred (optional)": a plain
    **Start in cyberAlfred** link to
    `http://127.0.0.1:8080/start?lab=<encoded https exercise file>`, a "Not
    working? Start cyberAlfred first" note, and what cyberAlfred records and
    where it goes. In `page.html`, that exact link is the one plain http
    address allowed, only on a program lab with the companion.
  - `scripts/e2e.mjs --cyberalfred` checks the link in a site opened in HAX.

- **Phase 2: make it easy to add a lab.**
  - **One guide, [docs/add-your-lab.md](docs/add-your-lab.md):** what a lab
    is (page, window, program), the steps from nothing to a pull request,
    the least a lab and its tool must do, and one worked example per
    connection. `docs/adding-a-lab.md` is now maintainers' notes, with its
    old headings kept.
  - **`npm run new:lab`** starts `catalog/<skills|missions>/<id>/` from the
    shared layout: `lab.yaml` with every required field, `page.html`,
    `lineage.json` and `exercise.html`. It asks, or takes flags. It refuses
    an existing or invalid id, never overwrites, and sets Apache-2.0 only
    when the author confirms it (`--license-apache`).
  - **`npm run check:lab <id>`** runs the catalog's own rules on one lab,
    plus `page.html`, `lineage.json`, `exercise.html` and fixtures, and
    prints each problem with its file and what to do. `--online` (opt-in)
    reads a web tool's frame headers. `--all` checks every lab, and starter
    text is then a problem; precheck runs it.
  - **A library lab's page is `page.html`** (`pages: html`), written in HAX
    from the shared layout. The build checks it: the five sections in order,
    only the HAX blocks the kit writes and plain HTML, https or same-site
    links, no frames or code, What you need saying the connection and every
    need, a program lab's steps, and no answer anywhere in it.
  - **A web tool on its own site** (`tool: web`, `tool_url`), by its https
    address (lab-schema Tier 0). In the no-code site it is an **Open the
    tool** link (new tab, `noopener noreferrer`) with its site and needs,
    never a frame, since nothing may load before the learner acts; only an
    exercise frames it, after `<cyber-lab>`'s Start step. It must be on its
    own registrable domain: not the Kit's site (`LAB_ORIGIN`), and not
    hax.cloud, haxtheweb.org or psu.edu. `--online` resolves the host first
    and refuses a local or private address. The kit's own labs still come
    only from the Kit.
  - **Page links, fail closed.** Each allowed block and HTML tag has a list
    of the attributes it may carry, and which are addresses; any other is
    refused (`ping`, `full-source`, `image`, ...). An address is https, a
    page of the site, `files/<name>` or `#part`, written plainly: no
    character reference but `&amp;`, no hidden characters, no backslash.
    `mailto:` is no longer allowed. Regression tests for the entity bypasses
    found in review, and a fixed-seed fuzz of entity-encoded schemes.
  - **A lab's data files** live in its `files/` folder, listed under
    `files:` (up to 5, 5 MB each, no file a browser would run), and are
    served from `labs/files/<id>/` as downloads (`octet-stream`,
    `attachment`, `nosniff`). check:lab checks they are there and listed,
    and warns when a program lab's page links no file or https address.
  - **check:lab finds an answer in any page of a built site**, not just the
    lab's own (the rule moved from a test), and refuses a linked
    `page.html`. CI now builds the catalog, fails if `src/data` is out of
    step, and runs `check:lab --all`; the workflow test requires read-only
    permissions and no `workflow_run`, `pull_request_target` or
    `github-script`.
  - **Second review.** Sections are found as top-level `<h2>` tags in the
    page's tree, and every tag must be closed and nested, so a page can't
    move or hide the lab (a heading inside an attribute, an unclosed
    `<template>`). No `<` or `>` in attribute values; `rel` takes fixed
    values. Images come only from the lab's `files/` (png, jpg, webp, gif)
    or the site. build-catalog and check:lab read no linked file or folder,
    and parse errors never show the file. The local server decides headers
    from the resolved path, and every `labs/files` file is a download with
    a sandbox CSP (also on Vercel); the build copies only listed files.
  - **hash-answer** labels each answer with its hash and prints the
    `answer_sha256` line for one goal. Goal ids in the starter use dashes,
    and a mission's `final_questions` ids may too.
  - **New labs start unticked.** Presets, goals and the Lab Kit's levels
    tick only the kit's own labs (`KIT_OWN_LABS`), so a merged lab never
    changes the sites people get by default.
  - A pull request template with the review checklist, and
    `CONTRIBUTING.md`. No workflow merges or publishes a lab.

- **Phase 1: one lab page, one standard.**
  - **The library entry.** Every `lab.yaml` now says `connection` (page,
    window or program), `needs`, `version` (from 1), `author` and
    `license`. `build:catalog` and `convert-catalog.mjs` check them with
    plain-language errors, and author and license must match
    `lineage.json`. `lab.yaml` is read as untrusted text (`readLabYaml`).
    Goal ids may use `-`, as lab-schema allows.
  - **The shared lab layout.** Every lab page in both Kits: what you need,
    the lab, briefing and steps, hints, practice questions, Look back. All
    native HAX. It ships as a page template, `cyber-lab-page`, in both
    Kits' sites, in the file Kit (`build.config.templates`) and as
    `catalog/templates/cyber-lab-page.html`. The Lab Kit's "empty lab
    page" template is replaced by it.
  - **The runner** shows only the tool, the goals and Check my progress
    when the page has the shared layout (`layout=shared` in its address).
    Addresses in sites made before still show the briefing, steps and
    hints there.
  - **Answer forms.** A typed answer also matches without a label or unit
    ("packet #2", "three packets", "port 49734", "2,310,000"). Stored
    hashes are unchanged.
  - **Pickers.** Both Kits show each lab's connection and needs, with a
    "Nothing to install" filter (a checkbox, announced in a live region).
    Labs that need a program are never ticked for the learner.
  - **The real Splunk lab is a library lab** (`real-splunk-lab`, program,
    Cyber HAX Kit only), no longer a checkbox under the mission. Its setup
    pages keep their addresses; `docker: true` still adds it. Its questions
    ask what only the full week of logs shows, not the Reading logs extract.
  - **New program lab: Recognize a TCP handshake in Wireshark**
    (`tcp-handshake-wireshark`, both Kits). Its capture comes from
    `npm run build:pcap`, with documentation addresses; answers are checked
    by hash.
  - The file Kit is 26.12.1.

- **Lab spec version 1.** The Kit now follows haxtheweb/lab-schema version 1
  (ba022d7, pinned in `vendor/lab-schema`), no longer the draft.
  - **A lab supplier file.** The Kit serves `/.well-known/lab-supplier.json`
    (`labSupplier: 1`). Its `identity` is the Kit supplier's, its
    `machineName` is the host it is served from (`cyber-hax-kit.vercel.app`
    in production), and it lists the SOC console as `soc`, its `default`.
    `labs/shared/lab-supplier.js` replaces `hax-lab-manifest.js`
    (`supplierProblems`, `SUPPLIER_PATH`).
  - **References.** A page names a lab as `<machineName>#<id>`. The SOC
    mission now says `tool-lab="cyber-hax-kit.vercel.app#soc"`, moved to the
    host of the Kit that built the site. A page with no id gets `default`.
  - **Check the lab and approval.** In the Workbench, `<lab-embed>` (and the
    tool in `<cyber-lab>`) shows the supplier, each lab's tags (Reports
    progress, Reaches your computer, Asks for a camera, Own origin only,
    cost), taken only from declared fields, and what it needs. Approve and
    use stores the reference and what was approved (`approved`,
    `tool-approved`: the file's SHA-256, the lab's needs and protocol). When
    a lab later needs more, the published page doesn't load it
    (`lab-changed`) until the author approves it again. Start without asking
    now also needs that approval. Trust lists are not read yet, so every
    supplier shows as not certified.
  - **No learner id.** The lab block never sends `learner`: these sites
    have no Waypoint that signs visitors in.
  - **Wording.** The in-page block is the "lab block"; errors are
    `supplier-url`, `supplier-fetch`, `supplier-invalid`, plus
    `lab-other-supplier` and `lab-changed`. `<lab-embed>` takes `supplier`
    (and still reads `manifest`).
- **Sites built before version 1 keep working.** They read
  `/.well-known/hax-lab.json` with `tool-lab="soc"` or none. The Kit served
  an in-between list there (`haxLab: 1` with `publisher`), which the final
  spec doesn't define; it now serves the SOC console there as a draft 0
  file (`haxLab: 0`), which every past and present version of the elements
  reads (a test runs the old code against it). Old pages are read as the
  `default` lab. **Remove `hax-lab.json`, the draft 0 reading and
  `test/fixtures/sites-before-v1` once those sites are rebuilt or edited.**

- **Local Ollama works inside the site.** A lab page whose AI may be the
  learner's own Ollama (the Linux labs, the SOC mission) and the AI settings
  page now turn on iframe-loader's "Allow apps on this computer"
  (`local-network`), so Chrome asks the learner and the mentor can reach
  Ollama from inside the frame. Only when the site offers Ollama (the Lab Kit
  always does for labs with AI; the wizard when the instructor picks it). Other
  frames stay off, the browser still asks first, and Ollama still answers only
  origins in `OLLAMA_ORIGINS`.
- **A second Kit: the Cybersecurity Lab Kit** (`lab-kit/`, `src/lab-kit/`,
  docs/cybersecurity-lab-kit.md). An instructor picks levels, labs and weeks
  and gets a course site: Start here, How the labs work, Rules of engagement,
  Syllabus and schedule, and the labs. Every lab is an embedded page, so the
  site carries no code; AI starts Off and each student chooses their own.
  Every lab in the Kit, and six smaller pieces, come along as site templates
  (`_config/templates/`), to add later in the editor. The supplier definition
  lists it as `cybersecurity-lab-kit`, and its Open in HAX offer and lineage
  name it.
- The AI choices page no longer mentions the Real Splunk lab pages on a site
  that has none (this also changes the committed pack's page).
- **The no-code output is now also a file Kit.** `packs/cyber-lab-site-embeds/`
  is a `kind: pack` plugin with one skeleton: the site the wizard builds with
  its default answers (every lab embedded, no code of its own).
  `npm run build:pack` writes it from the wizard's builder (`src/pack.js`),
  and a test fails if the committed pack drifts. The About page's picture is
  text there, because a skeleton has no agreed way to carry files yet.
- **Kit checks** (`tools/kit-check`, `npm run check:kit`): HAX's own
  hax-plugin-check (manifest, targets, frontend), pinned to a commit of
  haxtheweb/haxcms-plugins, plus what a Kit adds from haxtheweb/issues#3463:
  declarative only, only plugins, elements and themes HAX ships, a licence
  that allows derivatives (ShareAlike warns), lineage, no keys or personal
  details, a valid skeleton and choices, and a structural test site through
  hax-site-check. Content accessibility is still a TODO (hax-a11y-audit).
  CI runs the tests and the checks on every pull request.
- **Make shows the Kit's lineage.** Since haxtheweb/haxcms-browser#65, Make
  reads `lineage` from an offer, shows "Made by …, licensed …" and keeps it
  in the new site. The Kit already sent it, so only the docs change. The
  Kit keeps its own sender rather than load Make's `open-in-hax.js` at run
  time.
- **Host names are checked in linear time.** `isLocalHost` trimmed a host
  name's trailing dots with `/\.+$/`, which is quadratic on a long run of dots
  that isn't at the end. A host name comes from a manifest another site wrote,
  so it now trims with a loop, as Bryan did in the spec (haxtheweb/lab-schema
  4a6b03a, found by CodeQL). `vendor/lab-schema` is re-pinned to that commit,
  and a test checks both copies on 50,000 dots.
- **Lab manifest version 1** (cyber-hax-kit#13, haxtheweb/issues#3494). One
  manifest per origin lists its labs: `{ "haxLab": 1, "publisher", "labs" }`.
  Pages name a lab with `<lab-embed lab>` or `<cyber-lab tool-lab>`; the id
  may be left out only while one lab is listed. The Kit's manifest lists the
  SOC console as `soc`.
- **Draft 0 is still read, with the version 1 rules.** A `"haxLab": 0`
  manifest is read as a one-lab list, but its text may no longer carry
  control, bidi or zero-width characters, and its `license.id` must be an
  SPDX id. An unknown `cost` is ignored.
- **Adding a second lab to the Kit's manifest breaks `<cyber-lab>` pages
  saved without `tool-lab`.** Phase 5 serves new tools from a separate
  origin unless the spec adds a default-lab rule.
- `needs.network` lists internet origins only; `needs.localAI` frames get
  `local-network-access; local-network; loopback-network`.
- The checks follow the lab spec draft, pinned in `vendor/lab-schema`.
