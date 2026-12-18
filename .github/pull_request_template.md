## What this changes

<!-- One or two lines. For a new lab: its id, its connection (page, window or program), and what the student practises. -->

## Adding a lab: the review checklist

A person reviews every lab before it joins the library. Nothing merges or
publishes a lab by itself. Tick what you checked; the reviewer checks it again.
The guide: [docs/add-your-lab.md](../docs/add-your-lab.md).

- [ ] **Licence.** `lab.yaml` and `lineage.json` name the same licence, one the library takes, and I may offer this lab under it. Anything copied from elsewhere is credited in `lineage.json`.
- [ ] **No answers in pages.** No answer is in `page.html`, its hints or practice questions, or anywhere in the repository. `lab.yaml` holds only hashes (`node scripts/hash-answer.mjs`).
- [ ] **Needs are honest.** `needs` lists everything a student must have or install, and `page.html` says the same.
- [ ] **Tool headers** (window labs). `npm run check:lab <id> -- --online` passes: https, framing allowed for every https site, no redirect to another site.
- [ ] **Data files** (if any). In the lab's `files/`, listed in `lab.yaml`, under the lab's licence, with no real people's data. Every answer comes from them.
- [ ] **Generated files.** `src/data/catalog.js`, `exercises.js` and `lab-pages.js` are rebuilt (`npm run build:catalog`) and committed.
- [ ] **Accessibility.** The page and the tool work with the keyboard alone, read well at 320 pixels wide, and images have alt text.
- [ ] **Lab versions** (a change to a lab people already use). A change a learner would notice raises `version`, with a `changes:` note; the released `lab.yaml` is copied to `versions/<n>.yaml` unedited. `catalog/versions.lock.json` changes only to record a new lab or a raised version (`npm run lock:versions`), and `npm run check:versions -- --base origin/main` passes.
- [ ] `npm run check:lab <id>` and `npm run precheck` pass, and so does CI.

## For the reviewer

- [ ] Read `page.html` as a student would: honest, plain, and no answer.
- [ ] Tried the tool or program, and the goals, by hand.
- [ ] If `catalog/versions.lock.json` changed: only new labs or raised versions were added, nothing released was edited or removed, and CI's "Released lab versions" step passed.
- [ ] A window lab's tool is on a site its author runs or trusts, and is on its own registrable domain (lab-schema, Security rules).
