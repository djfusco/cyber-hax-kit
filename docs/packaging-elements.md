# Packaging the lab elements in a site

How a site the Kit builds carries `<cyber-lab>`, `<cyber-lab-goal>`,
`<cyber-lab-settings>` and `<lab-embed>`, so each lab can be edited in HAX.

**The default is embedded pages** (Dave, 2026-12-08): every lab is an
`<iframe-loader>` page from the Kit, and the site carries no code. Editable
exercises are an Advanced choice, off by default: "Labs as editable
exercises (the site carries its own code; Make asks before opening it)".
The default is one setting, `DEFAULT_LAB_OUTPUT` in `src/kit.js`.
The findings come from the code at these commits:

| Repo | Commit |
|---|---|
| haxtheweb/haxcms-nodejs | 47f7e66a |
| haxtheweb/haxcms-php | bcb00e19 |
| haxtheweb/haxcms-browser (Make) | 21fa6f9 |
| haxtheweb/webcomponents (HAX editor) | 44e43a4 |
| haxtheweb/kit-schema | 146f002 |

**Outcome: (a).** There is one supported way, and it works in Make and in a
published static copy. The Kit uses it. Tested in real Chrome on 2026-12-08;
see "Checked in a browser" below.

## The supported way: `custom/build/custom.es6.js`

A HAXcms site has one file for its own code, `custom/build/custom.es6.js`.

- **Loading.** Every page loads it: `build-haxcms.js` adds it as a module script
  unless `globalThis.__appCustomEnv` is set (haxcms-nodejs
  `src/boilerplate/site/build-haxcms.js`, line 1, minified).
- **Imports.** The site's import map maps `@haxtheweb/` only for the
  `./custom/build/` scope, pointing at the same HAX build the site runs:
  - `src/boilerplate/site/index.html:49`
  - `src/boilerplate/site/ghpages.html:67-75`, written once the site knows
    whether build/ is local or on cdn.hax.cloud
  - `src/lib/staticPages.js:1016-1032`, for static builds
  So the file may import `@haxtheweb/*` and nothing else.
- **Zip import.** The zip importer takes this one file and no other code
  (haxcms-nodejs `src/lib/siteZip.js:21-28` and `:151-166`; createSite writes
  it, `src/systemRoutes/v1/routes/createSite.js:56-66` and `:1090-1160`). A file that is only the boilerplate is skipped.
- **The gate.** Importing a site zip is off by default, because the file runs
  for everyone who opens the site. The operator turns it on with
  `security.siteZipImport = true` or `HAXCMS_SITE_ZIP_IMPORT=true`
  (`siteZip.js:21-40`; the same in haxcms-php `system/backend/php/lib/SiteZip.php`).
  Make turns it on, because there HAXcms runs in the person's own tab
  (haxcms-browser `src/runtime/worker.cjs:381`).
- **Make.** Its service worker serves `/custom/build/` from the site, and
  publishing includes every site file, with `ghpages.html` becoming
  `index.html` (haxcms-browser `src/runtime/publish.cjs`, collectSiteFiles).
- **The site checker.** `hax-site-check.js` warns CUSTOM_CODE for such a site:
  "imports where the server allows site zip imports (browser.hax.cloud does)"
  (`vendor/hax-site-check.js:447-456`).
- **Open in HAX.** Make names a Kit as "Carries its own code" when the Kit's
  `includes.customCode` is true (haxcms-browser `src/site/handoff.js:190`,
  `:244-257`). The Kit says so in its supplier definition.

### Not the way: System Settings → JS/CSS (open upstream)

haxtheweb/webcomponents#1705 and haxtheweb/haxcms-nodejs#404, "[HAX LAB
PROJECT] Add JS/CSS to System Settings" (haxtheweb/issues#2845), are open
upstream. They were read at bpark5/haxcms-nodejs 4923c9a, `docs/custom-code.md`.

- **What they add.** One JavaScript and one CSS source per HAX account, or a
  replacement for one owned site. An author edits them in System Settings,
  and they're kept in the server's private config
  (`settings/custom-code/accounts/<hash>/`).
- **How they're delivered.** Live sites load them from
  `/system/custom-code/accounts/<id>/global.js` (or `sites/.../current.js`).
  Exports take a snapshot under `assets/haxcms-global-code/`.
- **The server's checks.** It parses the JavaScript as module syntax with no
  imports or exports, at most 256 KiB per language. Saving needs the
  account's password again.
- **Where it runs.** NodeJS only so far: PHP and Make don't have it.

So it doesn't give a Kit's site a way to carry its elements:
- the code belongs to an account or a server, not to the site zip;
- an import from Open in HAX takes the creator's account code, not the zip's;
- with no imports, the elements couldn't use the site's own lit and DDD.

It suits an author's own tweaks. `custom/build/custom.es6.js` stays the way,
and the two don't conflict. Worth asking Bryan whether the two are meant to
merge.

### Editable in HAX

Defining the elements isn't enough. HAX registers an element's schema
automatically only for tags in its app-store autoloader, and that list comes
from the HAXcms config, not the site (webcomponents
haxcms-nodejs `src/systemRoutes/v1/routes/generateAppStore.js:318-341`;
webcomponents `elements/hax-body/lib/hax-store.js:2220-2290`). Other elements register
themselves:

- **Editor already up:** call
  `HaxStore.requestAvailability().setHaxProperties(props, tag)` once
  `HaxStore.instance.ready` is true (`hax-body-behaviors/lib/HAXWiring.js:954-990`).
- **Editor starts later:** answer `hax-store-ready` with a
  `hax-register-properties` event (`hax-store.js:4385` and
  `_haxStoreRegisterProperties`, `:6884`). HAX fires `hax-store-ready`
  (`:2633`) *before* it sets `ready = true` (`:2669`), so calling
  setHaxProperties from that handler silently does nothing. The browser check
  below found this.

`elements/site-build/custom.js` does both. It also swaps each element's
`haxProperties` getter, which returns a URL to a JSON file beside the element,
for the bundled copy, because the site doesn't have those files.

### One lit (PRAW Z61LdOQ98DTTLRwen7tL9T)

A site's own code must not bundle a second lit. The elements import `lit`, as
HAX core elements do, so they can move into core unchanged.

`scripts/build-elements.mjs` bundles them with esbuild:
- `@haxtheweb/*` stays external.
- `lit` resolves to `elements/site-build/lit-shim.js`, which hands back the
  site's own lit:
  - `html`, `css`, `svg` and `unsafeCSS` come from `HAXCMSLitElementTheme.js`;
  - `LitElement` is the class under `DDD`, the one with lit's own
    `_$litElement$` flag;
  - `nothing` and `noChange` are lit's global symbols.
- Any other bare import fails the build.

The output is `src/data/custom-build.js`, about 119 KB, with its sha256.
`npm run precheck` fails if it's out of date. esbuild is a dev dependency
only, pinned exactly. No runtime dependency is added: the bundle runs on the
site's own HAX.

## What a site with exercises gets

- **Lab pages.**
  - The SOC mission uses its `<cyber-lab>` exercise
    (`catalog/**/exercise.html`), because the SOC console sends evidence over
    the hax-lab protocol.
  - The labs without tool-checked goals use their exercises too: log reading
    (no tool), and crypto basics with CyberChef as a plain embed.
  - The exercise's tool address moves to the Kit the site was built from:
    `.well-known/` supplier files at the Kit's origin (with the lab
    reference's `machineName` moved to that host), `labs/` pages under its base.
- **Terminal labs keep the lab runner.** The terminal doesn't send evidence
  until phase 5, so its command goals can't be checked through `<cyber-lab>`.
- **The site's own code.** `custom/build/custom.es6.js` is added only when a
  page uses an exercise.
- **AI settings.** The page holds `<cyber-lab-settings>` for the exercises.
  It keeps the old settings embed for the terminal and the SOC console's own
  analyst, which keep their own settings.
- **Licences.** The licences page credits each exercise from its
  `lineage.json`.

### Embedded pages (the default) and exercises (Advanced)

By default every lab embeds the runner, as before phase 4, and the zip has
no custom code and no CUSTOM_CODE warning. Ticking "Labs as editable
exercises" under Advanced gives the exercises above, with the bundle.
`build-zips` builds each preset both ways: `-openrouter` and `-ollama` are
the default, `-exercises` the Advanced choice.

### What the site's copy of the elements doesn't do

`scripts/build-elements.mjs` swaps `elements/cyber-lab/lib/build-flags.js`
for `elements/site-build/build-flags.js`:
- **No Remember for the AI key.** In Make every imported site shares one
  origin, and so do all of a person's GitHub Pages sites. The key stays in
  page memory only. A HAX site routes between its pages without a reload,
  so it lasts across pages; a reload forgets it. Forget stays.
- **No locales fetch.** The site has no `locales/` folder, so the elements
  skip `registerLocalization` and use their English strings.

Each element is defined only if its tag is free, and the entry gives its
schemas to the HAX editor only for tags that are its own classes. A second
load, or a future copy in HAX core, wins without breaking the bundle.

The bundle's first line names the Apache License 2.0 with its URL, and the
site's Licences page lists the lab elements with that licence when it
carries them.

## Open in HAX, the Kit, and lineage

- **Our own sender.** The wizard uses its own hax-handoff v1 sender rather
  than load Make's `open-in-hax.js` into its page at run time,
  `src/handoff.js`. It follows the spec's sender rules, and
  `test/kit-spec.test.js` checks them with a fake window and validates each
  message against the pinned kit-schema (`vendor/kit-schema`, `PINNED.json`).
- **`kit`** is
  `{ supplier: <Kit origin>/.well-known/kit-supplier.json, id }`. The
  definition lists two Kits, so the id says what the zip holds:
  `cyber-lab-site-embeds` (`customCode: false`) for a site with no code,
  and `cyber-lab-site` (`customCode: true`) for one that carries the
  elements. The id follows the zip (`carriesCode`), not only the box: with
  exercises chosen but only terminal labs, there is no code, so it is the
  embeds Kit. `scripts/build-pages.mjs` writes that definition from
  `src/kit-supplier.js`, with `customCode`, `buildsInBrowser` and `choices`
  available.
- **The sender ignores** a `result` before its offer, and any `consent`
  after the zip is sent (`test/kit-spec.test.js`). `vercel.json` serves it as JSON with
  `Access-Control-Allow-Origin: *`.
- **`lineage`** has one entry: the new site, by the Kit, Apache-2.0,
  `modified: false`, its source the Kit's address.
- **Each exercise's own lineage** is in `catalog/**/lineage.json`.
  - The SOC mission is built on local-ai-cyberlab's scenario.
  - dispatch-bin is built on ai-polylab's lab.
  - The others are the Kit's own.
  - All are Apache-2.0.

## Old sites

Sites built before phase 4 keep working, with nothing to do. New sites are
built the same way by default (embedded pages). Their lab pages
are `<iframe-loader>` embeds of the Kit's `labs/runner/`, `labs/settings/` and
`labs/progress/`, and the Kit keeps serving those pages unchanged. A new site
can mix both. Both keep progress in the same format (`labs/shared/progress.js`),
but on different addresses: an exercise on the site's, the runner on the
Kit's. So "My progress" lists the runner labs, and each exercise shows its own
results on its page (a progress element is phase 5 work). To move an old site to exercises, build a new one with the wizard and
tick "Labs as editable exercises" under Advanced, or
paste a lab's `exercise.html` into a page with HAX's source view. That works
only in a site that already carries the elements.

## Checked in a browser

`scripts/e2e-elements.mjs` runs in real Chrome against `npm start`, with
"Labs as editable exercises" ticked. It passed 30 of 30 on 2026-12-08 (with
the flag below); screenshots are in `screenshots/wizard-elements/`. The
default, embedded pages, is checked by `scripts/e2e.mjs --hax`: 29 of 29 the
same day, and Make's dialog showed the embeds Kit with no "Carries its own
code" badge.

**Make (browser.hax.cloud)**
- The wizard starts with "Labs as editable exercises" off. The test ticks
  it, builds the "everything" preset, and Open in HAX hands it over. Make's
  dialog names "Cyber lab site, editable exercises" and "Carries its own
  code".
- No `locales/` request fails.
- The AI settings page has no Remember. A key typed there lasts across
  HAX's own page changes (to the mission and back, no reload), is in
  neither localStorage nor sessionStorage, and is gone after a reload.
- On each exercise page (log reading, crypto basics, the SOC mission):
  - all four elements are defined and the exercise renders;
  - all four are in HAX's `elementList` and in Blocks: "Cyber lab",
    "Cyber lab goal", "Cyber lab AI settings", "Lab embed".
- Two save round trips keep all 6 goals of the mission, and every attribute
  (`match`, `need`, `prompt`, `kind`, `rubric`):
  - HAX's own import and save (`importContent`, then `haxToContent`);
  - real edit mode, entered by clicking Edit.
- The first probe, before the fix above, found the elements defined but not
  registered.

**A published static copy**
- The haxcms-nodejs boilerplate `ghpages.html` as `index.html`, build/ from
  cdn.hax.cloud. It must be v26.12.0 or later. Before that, `ghpages.html`
  said `HAXCMSContext="php"`, so every page of a static copy loaded
  `system/api/v1/session/connection-settings` as a script. A static host
  answers that with a 404, or with a page ("Unexpected token '<'"). The check
  names an older boilerplate instead of failing on that page error.
- Each exercise renders with its goals in light and dark, at 360px and
  1280px, with one lit and no sideways scroll at 360px.
- axe-core 4.10.2 (WCAG 2.0 and 2.1 A/AA) finds no violations inside
  `<cyber-lab>`.
- Check my progress runs, no script is answered with an HTML page, and there
  are no page errors.

**Open in HAX with `kit`**
- Make fetched `/.well-known/kit-supplier.json` and showed it in the dialog
  that asks first: "Cyber lab site Kit. From Cyber HAX Kit, made by djfusco",
  the description, the badges "Built in your browser", "Asked you questions",
  "Carries its own code" and "Not certified", and "This site comes with its
  own code (a custom theme)" (`screenshots/wizard-elements/make-consent.png`).
- Make reads `lineage` since haxtheweb/haxcms-browser#65 (Dec 9). Its
  dialog shows "Made by Cyber HAX Kit, licensed Apache-2.0", and the new
  site keeps the lineage in `_config/lineage.json`. Our entry passes Make's
  checks: its `source` is on the Kit's origin, `license.url` is set, and
  Apache-2.0 allows derivatives.
- Locally this needs `CHROME_FLAGS=--disable-features=LocalNetworkAccessChecks`.
  Chrome blocks an https page from reaching `http://127.0.0.1`, and that
  blocks the supplier fetch and the Kit's lab frames. The deployed Kit is
  https and isn't affected.

## Limits and open items

- **A self-run HAXcms refuses sites with exercises by default** (the gate
  above). The default embedded pages carry no code, or the operator can turn
  on site zip import.
- **The coming Workbench receiving gate** (haxtheweb/issues#3463) may strip
  custom code from Kits whose supplier isn't certified. The default
  embedded pages still work then. The Kit isn't on any trust list yet.
- **The AI choice made in the wizard** (provider per part) isn't passed to
  exercises: the learner picks it once in AI settings. The runner pages
  still start with it.
- **"My progress" doesn't list exercise results** (see Old sites). The page
  links to each exercise instead.
- **System Settings → JS/CSS** (webcomponents#1705, haxcms-nodejs#404) is a
  different, account-level path. See above. If it merges, check that its
  account code and a site's `custom.es6.js` can run together.
- **Make calls custom code "a custom theme"** in its dialog. Here it is lab
  elements. Raised as a question for Bryan.
- **The site's license is `by-sa`** (HAX's default) in site.json. Its offered
  lineage says Apache-2.0, the license of what the Kit wrote. Raised as a
  question for Bryan.
