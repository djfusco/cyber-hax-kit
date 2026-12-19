# Add your lab

This guide takes you from nothing to a pull request that adds a lab to the
Cyber HAX Kit's library. You need no knowledge of this repository. A person
reviews every lab before it joins the library, and nothing is added for you.

## What a lab is

A lab is one page in a HAX site, plus the goals the student checks. Every lab
connects to its tool in one of three ways:

| Connection | What the student uses | Example |
|---|---|---|
| **page** | Nothing but the page. Everything is native HAX. | Read six log lines and count the failures |
| **window** | A web tool. The kit's own tools sit in a frame on the page; a tool from another site opens from a link | CyberChef, a Linux terminal, a SOC console |
| **program** | Something on the student's own computer. The page links to it, never frames it, and takes back typed answers. | Wireshark, Splunk, the terminal |

Every lab page looks the same around the tool: What you need, The lab,
Briefing and steps, Hints, Look back. That text is yours, and anyone can edit
it in HAX. Only the tool, the goals and **Check my progress** sit in a frame,
and the kit adds them.

A lab is three files in `catalog/skills/<id>/` (or `catalog/missions/<id>/`):

- `lab.yaml`: the library entry. Title, connection, needs, version, author,
  licence, and the goals, with a hash of each answer. Never the answer.
- `page.html`: the page, in the shared lab layout. Write it in HAX, or by hand.
- `lineage.json`: where the lab came from, and its licence.

`exercise.html` is made from `lab.yaml` for you.

## Before you start

- Node and git. CI uses Node 24 (`.nvmrc`); Node 22 works on your own
  computer. Run `node -v` to check.
- A GitHub account. Fork https://github.com/djfusco/cyber-hax-kit, then:

```bash
git clone https://github.com/<you>/cyber-hax-kit.git
cd cyber-hax-kit
npm install
git checkout -b add-my-lab
```

## From nothing to a pull request

1. **Start the lab.** Pick an id: lower case letters, digits and single
   dashes, such as `count-failed-sign-ins`. Then run `npm run new:lab` and
   answer its questions, or give everything as flags:

   ```bash
   npm run new:lab -- --id count-failed-sign-ins --title "Count the failed sign-ins" --connection page --author "Your Name" --license-apache
   ```

   It writes the three files and `exercise.html`. It never overwrites a lab.
   `--license-apache` says you agree to Apache-2.0, the kit's own licence. To
   pick another, use `--license <id>`: MIT, BSD-2-Clause, BSD-3-Clause,
   CC0-1.0, CC-BY-4.0, CC-BY-SA-4.0, CC-BY-NC-4.0 or CC-BY-NC-SA-4.0. A
   window lab also needs `--tool-url https://...`. `--kind mission` makes a
   mission (a problem to solve, with a briefing) instead of a skill.
2. **Write the library entry.** Open `lab.yaml` and replace every line that
   says "Replace with".
3. **Hash each answer.** Run `node scripts/hash-answer.mjs <id> "<answer>"`
   once per goal. Give it every answer you accept for that goal, such as
   `"4" "four"`: they are alternatives, and any one is right. It prints each
   answer with its hash, then the `answer_sha256` line to paste under the
   goal. Case, spaces and a full stop at the end don't
   matter. Keep the answers themselves out of the repository.
4. **Write the page.** Open `page.html` in HAX (paste it into a page in any
   site, browser.hax.cloud works) or in an editor, and write each section.
   Save the HTML back to `page.html`. The kit puts the lab itself just before
   Briefing and steps.
5. **Make `exercise.html` again**, since the goals changed:
   `node scripts/convert-catalog.mjs`
6. **Check it.** `npm run check:lab <id>` lists each problem, the file, and
   what to do. For a window lab, add `-- --online` once to check the tool's
   headers. Once it passes, record the lab's version 1 in the lock, once:
   `npm run lock:versions` (see [Updating a lab](#updating-a-lab)). Then run
   `npm run precheck`, the whole test suite.
7. **Open a pull request.** Run `npm run build:catalog`, then commit the
   lab's folder, `catalog/versions.lock.json`, and the files the build
   writes: `src/data/catalog.js`, `src/data/exercises.js`,
   `src/data/lab-pages.js` and `src/data/lab-versions.js`. CI fails if they are
   out of step with `catalog/`. Push, and open a pull
   request. The template asks you to tick the review checklist.

## The least a lab must do

Every lab:

- has a licence the library takes, and an honest author;
- has no answer anywhere in its pages, hints or practice questions (see
  [An answer the page can't show](#an-answer-the-page-cant-show));
- lists honest `needs`: what a student must have, one short line each;
- works with the keyboard alone, and reads well at 320 pixels wide.

A **page** lab uses only native HAX: the HAX blocks the kit itself writes
(a11y-collapse, code-sample, ddd-steps-list, lrndesign-sidenote,
mark-the-words, media-image, multiple-choice, self-check,
short-answer-question, simple-cta, sorting-question, stop-note), all from
the pinned HAX registry, and plain text, lists, links, tables and headings.
No frames, no code, no styles.

A **window** lab's tool:

- has an https address (`tool_url`), on the public internet;
- lives on its own registrable domain: not the kit's own site
  (cyber-hax-kit.vercel.app, or `LAB_ORIGIN` for a Kit run elsewhere), and
  not a domain HAX sites live on (hax.cloud and its subdomains, such as
  browser.hax.cloud, haxtheweb.org, and psu.edu). On a shared host such as
  vercel.app or github.io, each project is its own site. This keeps the
  tool's pages from setting cookies for the course (lab-schema, Security
  rules);
- lets other sites show it in a frame: no `X-Frame-Options` of `DENY` or
  `SAMEORIGIN`, and a `Content-Security-Policy` `frame-ancestors`, if it
  sends one, that allows every https site (`frame-ancestors https:`);
- doesn't redirect to another site;
- works with the keyboard alone (Tab, Enter, arrow keys);
- says its needs in `lab.yaml`.

`check:lab` checks the address offline. With `--online` it fetches the
address once, reads only the headers, follows no redirect to another site,
and stops after 10 seconds. Keyboard use is yours to try; say in the pull
request that you did.

Reporting results is optional. A tool that also follows the HAX lab spec
([haxtheweb/lab-schema](https://github.com/haxtheweb/lab-schema/blob/main/SPEC.md),
version 1) can tell the page what the student did. The kit's own tools do:
see its supplier file, `/.well-known/lab-supplier.json`, and
[hax-lab-protocol.md](hax-lab-protocol.md). In the default site (no code) your tool is a link, **Open the tool on
<host>**, opening in a new tab, with its site and needs written beside it.
The page frames nothing from another site, because nothing may load before
the student acts (lab-schema, Security rules) and HAX's frame block loads at
once. A site with the kit's lab blocks frames the tool inside the lab, after
its Start step. Either way the goals are typed answers (the spec's Tier 0).

A **program** lab:

- lists the program in `needs`;
- says in `page.html`, under The lab, as numbered steps, how to set the
  program up (with a link to where it comes from) and how to open the lab;
- takes back typed answers, checked by hash. A companion app on the
  student's computer, such as cyberAlfred, may also report results in a
  small result file the student loads into My progress. It is optional and
  shown apart from the typed answers. To offer it, add
  `companion: cyberalfred` to `lab.yaml` and a public `cyberalfred.yaml`
  beside it: see [result-file.md](result-file.md).

### Goals and scoring

Each goal is one entry under `goals:` (a mission's are `milestones:`). To add
a second goal, copy the first, give it a new `id`, title, prompt and hashes.
Goal ids are lower case words joined by dashes, such as `failed-count`, as in
lab-schema's examples. `weight` is how much a goal counts; weights need not
add up to 100. A goal with no weight counts 1. The score is each passed
goal's weight over the total, and `pass_score` (1 to 100) is the percent a
student needs.

### An answer the page can't show

The student types an answer, and the lab checks its hash. So an answer can't
be anything a page shows, not even in the page's own data, a code sample, a
practice question or a hint, or in any other page of a site the kit builds.
A page lab, whose data is the page, asks for what the student works out: a
count, a conclusion, a choice. A window or program lab asks for a value only
the tool, the program or the lab's data file gives. `check:lab` looks for
each answer in the lab's own page, and in every page of the biggest sites the
kit builds.

### A data file

A program lab often needs a file to open, such as a capture for Wireshark.

- Put it in the lab's `files/` folder, and list it in `lab.yaml`:
  `files: [capture.pcap]`. Up to 5 files, 5 MB each. Names are lower case
  letters, digits, `-` and `_`, with an extension. No `.html`, `.js`, `.svg`
  or other file a browser would run.
- Link it from `page.html` as `files/capture.pcap`. An image for the page
  goes here too (png, jpg, webp or gif), shown with
  `<media-image source="files/chart.png">`. The kit links its own
  copy, at `labs/files/<id>/capture.pcap`, and serves it as a download
  (`application/octet-stream`, `Content-Disposition: attachment`, `nosniff`).
- It takes the lab's licence. Make it yourself, or use one whose licence
  allows it, and say where it came from in `lineage.json`. No real people's
  data: use documentation addresses (RFC 5737, RFC 3849) and made-up names.
- Every answer must come from the file. Say which file, and what in it.
- Or keep the file on your own https site and link that address. `check:lab`
  warns when a program lab's page links neither.

## Example: a page lab

These three examples are models, not library labs: give yours its own id.

The student counts failed sign-ins in six log lines.

```bash
npm run new:lab -- --id count-failed-sign-ins --title "Count the failed sign-ins" --connection page --author "Ada Lovelace" --license-apache
node scripts/hash-answer.mjs count-failed-sign-ins 4 2
```

**`catalog/skills/count-failed-sign-ins/lab.yaml`**

```yaml
id: count-failed-sign-ins
kind: skill
order: 900
title: "Count the failed sign-ins"
summary: "Read six sign-in records and count the failed attempts, the first step in spotting password guessing."
level: beginner
minutes: 10
tool: none
connection: page
needs: []
version: 1
author: "Ada Lovelace"
license: Apache-2.0
pass_score: 100
builds_on: []
pages: html
topics: [logs]

instructions: |
  Read the sign-in lines on this page, then answer each question below.

goals:
  - id: failed-count
    title: Count the failed attempts
    demonstration: The learner typed how many attempts failed.
    weight: 50
    evidence: answer
    prompt: How many sign-in attempts failed?
    answer_sha256: ['7d91ec9ba7570edc94ef6394ac14d7a8472f0dd9c4cf5a7f30f75898e8970824']
  - id: failed-accounts
    title: Count the accounts that failed
    demonstration: The learner typed how many different accounts had a failed attempt.
    weight: 50
    evidence: answer
    prompt: How many different accounts had at least one failed attempt?
    answer_sha256: ['2c51cce199bc7cc68ec508e74a9103f28862ba4e27294f159f3f8547007b5cc0']
```

<details><summary><code>catalog/skills/count-failed-sign-ins/page.html</code></summary>

**`catalog/skills/count-failed-sign-ins/page.html`**

```html
<p>Read six sign-in records and count the failed attempts. Beginner, about 10 minutes.</p>
<h2>What you need</h2>
<p><strong>In the page.</strong> Everything is on the page. Nothing to install.</p>
<p>A web browser. Nothing else.</p>
<h2>The lab</h2>
<p>A small web shop writes one line for every sign-in attempt. These are from Monday morning:</p>
<code-sample copy-clipboard-button type=""><template preserve-content="preserve-content">08:58 user=amara result=ok
09:01 user=jon result=failed
09:01 user=jon result=failed
09:03 user=priya result=failed
09:03 user=jon result=failed
09:05 user=jon result=ok</template></code-sample>
<p>Count in the lines above, then type each answer in the lab below and press <strong>Check my progress</strong>.</p>
<h2>Briefing and steps</h2>
<a11y-collapse heading="About this lab" heading-button>
<p>Someone guessing passwords leaves a trail of failed sign-ins. Counting them, and the accounts they hit, is where an analyst starts.</p>
</a11y-collapse>
<a11y-collapse heading="Step by step" heading-button>
<ol>
  <li>Find every line that ends in result=failed, and count them.</li>
  <li>Count the different user= names on those lines.</li>
  <li>Type each answer in the lab, then press <strong>Check my progress</strong>.</li>
</ol>
</a11y-collapse>
<h2>Hints</h2>
<a11y-collapse heading="Hint: what to count" heading-button>
<p>Skip the lines that end in result=ok. Count each name once.</p>
</a11y-collapse>
<h2>Look back</h2>
<ul>
  <li>Which account would you look at first, and why?</li>
</ul>
```

</details>

The answers are counts, so the page says "six" lines but never the counts
themselves. Small answers can be guessed: these labs are practice, not grades.

## Example: a window lab

The student decodes Base64 in CyberChef, from its public site.

```bash
npm run new:lab -- --id decode-base64-cyberchef --title "Decode Base64 in CyberChef" --connection window --tool-url https://gchq.github.io/CyberChef/ --author "Ada Lovelace" --license CC-BY-4.0
node scripts/hash-answer.mjs decode-base64-cyberchef "hashes are not encryption" 7072616374696365
npm run check:lab decode-base64-cyberchef -- --online
```

**`catalog/skills/decode-base64-cyberchef/lab.yaml`**

```yaml
id: decode-base64-cyberchef
kind: skill
order: 900
title: "Decode Base64 in CyberChef"
summary: "Use CyberChef to undo Base64 and to turn a word into hex, and see that encoding hides nothing."
level: beginner
minutes: 15
tool: web
tool_url: "https://gchq.github.io/CyberChef/"
connection: window
needs: []
version: 1
author: "Ada Lovelace"
license: CC-BY-4.0
pass_score: 100
builds_on: []
pages: html
topics: [encoding]

instructions: |
  Do the two tasks on this page in CyberChef, then type each result below.

goals:
  - id: base64-text
    title: Decode the Base64
    demonstration: The learner typed the decoded text.
    weight: 50
    evidence: answer
    prompt: What does the Base64 say?
    answer_sha256: ['81a6578bce4f301abafdb0b3e4eff16f50b2428c6786e5940c2c8f0778e09e27']
  - id: practice-hex
    title: Turn a word into hex
    demonstration: The learner typed the word practice in hex.
    weight: 50
    evidence: answer
    prompt: What is practice in hex, with no spaces?
    answer_sha256: ['e16a26ab87760d4fee6597eb4996da3ee8012946a1e2c4a4fa195dfbe05374b9']
```

<details><summary><code>catalog/skills/decode-base64-cyberchef/page.html</code></summary>

**`catalog/skills/decode-base64-cyberchef/page.html`**

```html
<p>Undo Base64 and turn a word into hex, in CyberChef. Beginner, about 15 minutes.</p>
<h2>What you need</h2>
<p><strong>A web tool in the page.</strong> The tool opens inside the page. Nothing to install.</p>
<p>A web browser. Nothing else.</p>
<h2>The lab</h2>
<p>CyberChef is below. Search for an operation on the left, drag it into the Recipe, type into Input and read the Output.</p>
<ol>
  <li>Decode this with From Base64: <code>aGFzaGVzIGFyZSBub3QgZW5jcnlwdGlvbg==</code></li>
  <li>Clear the recipe. Turn the word <code>practice</code> into hex with To Hex, with Delimiter set to None.</li>
</ol>
<p>Type each result in the lab under the tool, then press <strong>Check my progress</strong>.</p>
<h2>Briefing and steps</h2>
<a11y-collapse heading="About this lab" heading-button>
<p>Encoding changes how data looks, not who can read it. Anyone can undo Base64 or hex, so neither protects a secret.</p>
</a11y-collapse>
<a11y-collapse heading="Step by step" heading-button>
<ol>
  <li>Do the two tasks under The lab, in CyberChef.</li>
  <li>Type each result in the lab, then press <strong>Check my progress</strong>.</li>
</ol>
</a11y-collapse>
<h2>Hints</h2>
<a11y-collapse heading="Hint: finding an operation" heading-button>
<p>Type Base64 or Hex in the Operations search box at the top left.</p>
</a11y-collapse>
<h2>Look back</h2>
<ul>
  <li>Why is Base64 no way to hide a password?</li>
</ul>
```

</details>

`tool: web` and `tool_url` make it a window lab with a tool on its own site.
The page names that site above the frame.

## Example: a program lab

The student hashes a word in the terminal their computer already has.

```bash
npm run new:lab -- --id hash-a-word-terminal --title "Hash a word in your terminal" --connection program --author "Ada Lovelace" --license-apache
printf practice | shasum -a 256
printf Practice | shasum -a 256
node scripts/hash-answer.mjs hash-a-word-terminal <first 8 of the first> <first 8 of the second>
```

**`catalog/skills/hash-a-word-terminal/lab.yaml`**

```yaml
id: hash-a-word-terminal
kind: skill
order: 900
title: "Hash a word in your terminal"
summary: "Make a SHA-256 hash with the terminal already on your computer, and see how one letter changes all of it."
level: beginner
minutes: 15
tool: none
connection: program
needs:
  - "A terminal on your own computer: Terminal on macOS or Linux, PowerShell on Windows"
version: 1
author: "Ada Lovelace"
license: Apache-2.0
pass_score: 100
builds_on: []
pages: html
topics: [hashing]

instructions: |
  Hash two words in your terminal, as this page says, then type what you found below.

goals:
  - id: hash-start
    title: Make the hash
    demonstration: The learner typed the first 8 characters of the hash of practice.
    weight: 50
    evidence: answer
    prompt: What are the first 8 characters of the hash of practice?
    answer_sha256: ['72cc329c4a131a1a2b09477c492680fec1f8469c61e14c893d1c273cfb22f693']
  - id: one-letter
    title: Change one letter
    demonstration: The learner typed the first 8 characters of the hash of Practice.
    weight: 50
    evidence: answer
    prompt: Now Practice, with a capital P. What are the first 8 characters?
    answer_sha256: ['0b1af85a04df8b0c4ee0e14009bf30ce81a6c72b011d9fa86ed07e4e68a22864']
```

<details><summary><code>catalog/skills/hash-a-word-terminal/page.html</code></summary>

**`catalog/skills/hash-a-word-terminal/page.html`**

```html
<p>Make a SHA-256 hash in your own terminal. Beginner, about 15 minutes.</p>
<h2>What you need</h2>
<p><strong>A program on your computer.</strong> The terminal your computer already has. Nothing to install.</p>
<ul>
  <li>A terminal on your own computer: Terminal on macOS or Linux, PowerShell on Windows</li>
</ul>
<h2>The lab</h2>
<p>This lab runs in your computer's terminal. This page never opens it for you.</p>
<h3>Set it up</h3>
<ol>
  <li>macOS: open Terminal, in Applications, then Utilities. Linux: open your terminal app.</li>
  <li>Windows: open PowerShell from the Start menu (<a href="https://learn.microsoft.com/powershell/">about PowerShell</a>).</li>
</ol>
<h3>Open the lab</h3>
<ol>
  <li>macOS: type <code>printf practice | shasum -a 256</code> and press Enter.</li>
  <li>Linux: type <code>printf practice | sha256sum</code> and press Enter.</li>
  <li>Windows: type <code>Get-FileHash -Algorithm SHA256 -InputStream ([IO.MemoryStream]::new([Text.Encoding]::UTF8.GetBytes('practice')))</code> and press Enter.</li>
  <li>Do it again with <code>Practice</code>, with a capital P.</li>
</ol>
<p>The long line of letters and digits is the hash. Type what you found in the lab below, then press <strong>Check my progress</strong>.</p>
<h2>Briefing and steps</h2>
<a11y-collapse heading="About this lab" heading-button>
<p>A hash is a fingerprint of data. Change one letter and the whole fingerprint changes, which is how a hash shows that a file was not altered.</p>
</a11y-collapse>
<a11y-collapse heading="Step by step" heading-button>
<ol>
  <li>Open your terminal and run the command for your computer.</li>
  <li>Copy the start of the hash it prints.</li>
  <li>Run it again with a capital P, and compare.</li>
</ol>
</a11y-collapse>
<h2>Hints</h2>
<a11y-collapse heading="Hint: which characters" heading-button>
<p>Count from the left of the hash. Upper or lower case both count.</p>
</a11y-collapse>
<h2>Look back</h2>
<ul>
  <li>How could you use a hash to check a file you downloaded?</li>
</ul>
```

</details>

## Updating a lab

Sites already made keep running the version they were made with. A learner
is asked before anything changes. So a change to a lab that people already
use takes a few steps.

**Raise the version only for changes a learner would notice:** a goal added
or removed, an answer that changed, a prompt or hint reworded. A typo in
the summary, or better wording in your notes, needs no new version.

1. Copy `lab.yaml` as it was released to `versions/<n>.yaml` beside it
   (`git show HEAD:catalog/skills/<id>/lab.yaml > catalog/skills/<id>/versions/1.yaml`).
   Never edit that copy again: sites made with version `<n>` run it.
2. Make your change in `lab.yaml`, and raise `version` by one.
3. Add one line for learners under `changes:`, saying what changed for them
   (plain text, up to 280 characters, one note per version after 1):

   ```yaml
   version: 2
   changes:
     2: "Added a goal: the account the attacker signed in with. The hint for the first server is reworded."
   ```

4. Keep each goal id's meaning. A goal that stays keeps its kind of
   evidence; for a new question, use a new id. If a goal's answer changed
   (an accepted answer is gone), name it under `changed_goals:` for that
   version. Its progress starts again, and the learner is told:

   ```yaml
   changed_goals:
     2: [exfil_destination]
   ```

   Adding more accepted forms of an answer is not a change.
5. Run `npm run check:lab <id>`. Once it passes, record the release:
   `npm run lock:versions`, and commit `catalog/versions.lock.json` with the
   change. The lock is written only when a version is released (a new lab,
   or a raised version); a change that keeps the version never needs it.

`check:lab` and the build refuse a version with no note, a missing or
edited earlier version, a version that goes down, a goal whose evidence
changed under the same id, a changed answer that isn't named in
`changed_goals`, and goals or answers that changed without a new version.
The lock (`catalog/versions.lock.json`) records what was released, so these
can be checked; never edit it by hand. A pull request could rewrite its own
lock, so CI also compares the released versions with the pull request's base
branch: `npm run check:versions -- --base origin/main` runs the same check
(a released lab or kept version removed or edited, a version gone down,
released goals changed, or a new `versions/<n>.yaml` that isn't the base
branch's `lab.yaml` exactly). A goal id taken out of a lab is never used
again.

What the learner sees: a page made with version 1 still runs version 1. The
lab says a newer version is ready, lists the notes, says which goals keep
their results and which start again, and offers **Update this lab** and
**Keep my version**. Nothing switches without a click. The choice is kept
in that browser, never in the site. Results for changed goals are set
aside in the progress record, never deleted.

The page around the lab (briefing, steps, hints) is the learner's or the
instructor's HAX page, and an update never changes it. The notice says so
and links to the newest page text on the Kit (`labs/text/?lab=<id>`), to
copy from in HAX. This is the runner only: in the exercise site
(`<cyber-lab>`), the goals and answers are part of the HAX page itself, so
there is no newer definition to switch to; the page is updated in HAX.

## What `check:lab` checks

```bash
npm run check:lab <id>             # one lab
npm run check:lab <id> -- --online # and the web tool's headers (one request)
npm run check:lab -- --all         # every lab; precheck runs this
```

- `lab.yaml`: every field, with the same rules the build uses
  (`labs/shared/catalog-validate.js`), and no answer in its own text.
- `page.html`: the five sections in order, native HAX only, links that are
  https or a page of the site, What you need saying the connection and every
  need, a program lab's steps, and no answer.
- `page.html` is a plain file, not a link, and so is every file the build
  reads (`lab.yaml`, `exercise.html`, `lineage.json`, fixtures) and the
  lab's folder. Every tag is closed and nested properly (only `<br>` and
  `<input>` stand alone), the section headings are top-level `<h2>`s, and no
  attribute value holds `<` or `>`. Every attribute is one the block takes;
  `rel` is `noopener noreferrer`, `noopener` or `noreferrer`. Every address
  is https, a page of the site, `files/<name>` or `#part`, written plainly
  (no `&#...;` or other character reference but `&amp;`). An image
  (`media-image source`) is the lab's own png, jpg, webp or gif in
  `files/`, or a page of the site: never another host, which would load as
  the page opens.
- `files/`: each listed file is there, a plain file, at most 5 MB, and
  nothing else is.
- Answers: none in the lab's page, nor in another page of a site the kit
  builds. That check reads `src/data/catalog.js`, so run
  `npm run build:catalog` first (`npm run precheck` does).
- `lineage.json`: kit-schema's lineage format, with the same author and licence.
- `exercise.html`: in step with `lab.yaml`.
- Versions: a change note for each version after 1, every earlier
  version kept and unchanged once released, goal ids that keep their
  meaning, and the lock up to date ([Updating a lab](#updating-a-lab)).
- Starter text: a warning for one lab, a problem with `--all`, so a lab with
  "Replace with" left in it can't pass precheck.

It exits 1 when there are problems, and 2 when the command was wrong.

## How a lab is reviewed

A maintainer reads every pull request and ticks the checklist in
[the pull request template](../.github/pull_request_template.md): the
licence, no answers in pages, honest needs, the tool's headers, and
accessibility. Nothing merges or publishes a lab by itself.

A new lab shows in both Kits' pickers, unticked, and in the library on
[Make a Kit](for-instructors.md), where an instructor can pick it. Presets and goals tick only
the kit's own labs (`KIT_OWN_LABS` in `src/kit.js`), so a new lab never
changes the sites people get by default.
