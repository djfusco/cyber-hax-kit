# The Cybersecurity Lab Kit

The Cyber HAX Kit's second Kit, beside the Cyber Kit Generator (Dave,
2026-12-16). It makes a **course site** of hands-on cyber labs for a range of
levels. Code: `src/lab-kit/`; its page: `lab-kit/`; tests: `test/lab-kit.test.js`.

## How it is offered

For now, a **hosted Kit**: a page that builds the site in the browser and
hands it to Make with Open in HAX. It is listed in this supplier's
`/.well-known/kit-supplier.json` as `cybersecurity-lab-kit`, with
`customCode: false`.

HAX certifies a hosted Kit by its supplier's origin, in Make's
`kit-suppliers.json`. The plan (Path A):

1. Build it here and pass the checks (below).
2. Rehearse: Make on this computer, with this Kit's local address in its
   `kit-suppliers.json`, walked through as an instructor and as a student.
3. Ask Bryan for a HAX address for the Kit and its lab tools, and to add that
   origin to Make's list.

Later (Path B) the same content becomes a file Kit (`kind: pack`), approved by
its fingerprint through the signed trust list, and offered through HAX's
starting points and the HAX connector.

## What a site holds

The theme is **Clean One**, HAX's course theme: the menu runs down the left,
with previous and next arrows. A top-bar theme breaks a course's many page
titles apart (Dave, 2026-12-16). The orientation pages sit under Start here,
so the top level stays at eight items.


- **Core pages:** Start here (with a note for the instructor), How the labs
  work, Rules of engagement, Syllabus and schedule.
- **Labs:** the ones at the chosen levels, less any the instructor unticks.
  Each is an embedded page from the Kit (the lab runner), so the site carries
  no code of its own. AI starts Off in every lab; students turn it on in AI
  settings if they want it, and every lab works without it.
- **My progress, My notebook, AI settings, Help** (AI choices, Licences):
  the Cyber Kit Generator's own pages, shared.
- **Program labs** (the Wireshark lab) are offered but start unticked: the
  instructor ticks them if students can install the program. The picker shows
  each lab's connection and needs, with a "Nothing to install" filter. The
  real Splunk lab is not in this Kit: it needs the Cyber HAX Kit's setup pages.
- **Templates** (Templates, This site, in the editor): every lab in the Kit as
  a page template, chosen or not, plus a check your understanding question, a
  reflection prompt, before you start, a lab summary, a week overview and the
  shared lab layout (`cyber-lab-page`, an empty lab page). They are site-scope template records in `_config/`
  (json-outline-schema ENTITIES.md), which a site zip import keeps and Make's
  Open in HAX passes on.

## The questions

Course title, instructor, levels (beginner, intermediate, advanced; any mix),
labs (filtered by the levels), number of weeks (1 to 16), and the site's
licence (CC BY-SA, BY, BY-NC-SA or BY-NC; no-derivatives licences are not
offered, since a Kit's sites are meant to be built on). Week 1 is orientation;
the labs are spread over the other weeks, easiest level first.

## Rules it keeps

- No code in the sites it makes: no `custom/` build, no scripts, only HAX
  elements and plain HTML (tested).
- No answers in plain text: the answer scan (`test/no-answers-in-pages.test.js`)
  covers its pages and its lab templates.
- Every page link goes to a page in the site (tested). HAX's own site checker
  passes every site (tested, and run again in the page).

## Labs

Version 1 has the five labs that already work. Three new labs follow (written
content, no new tool): Spotting phishing, Passwords and hashing, and an
incident response tabletop. Forensics and web security come later: they need
a new Linux image and a new practice tool.
