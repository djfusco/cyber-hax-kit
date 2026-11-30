# Adding a lab

A lab is four pages in the Workbench (briefing, Tasks, Hints, Check your
understanding) plus a notebook page, all generated from one object in
`src/content/labs.js`. Adding one takes five small edits and no new HAX elements.

## 1. Register it in `src/kit.js`

```js
export const LAB_IDS = ['linux-files', 'log-reading', 'crypto-basics', 'soc-ai', 'web-logs']

export const LAB_INFO = {
  // ...
  'web-logs': { number: 5, title: 'Reading web server logs', runs: 'In your Workbench', goals: ['soc'] },
}
```

- `number` is what students see ("Lab 5").
- `goals` decides which wizard goal pre-ticks it.
- If the lab needs something only some machines have, add a rule to
  `labAvailability()`. Return `{ ok: false, reason }`, and write the reason for a
  student: it is shown next to the greyed-out lab in the wizard and on the
  Workbench's Start here page.
- Add it to a preset in `PRESETS` if it belongs there.

## 2. Put every fact in `src/data/facts.js`

Ports, commands, URLs, model ids, prices, file names: anything a student could
copy goes in `facts.js` with a comment saying where it came from. Pages read
from there and never type a fact twice. (PRAW: facts come from the data, never
from a model.)

## 3. Write the pages in `src/content/labs.js`

```js
export const webLogs = {
  briefing: (plan) => h(p('...'), h2('What you will practise'), ul([...])),
  tasks: (plan) => h(ol([...]), notebookLink('web-logs')),
  hints: (plan) => h(hintLadder('Task 1', [{ label: 'a nudge', body: '...' }, { label: 'the command', body: code('...') }])),
  check: (plan) => h(practiceNote(), choice('...', [...], { incorrect: '...', correct: '...' })),
}
export const LABS = { /* ... */ 'web-logs': webLogs }
```

Use only the helpers in `src/html.js`. Each writes one HAX element that has
`haxProperties`, so students can edit the page in HAX:

| Helper | HAX element | Use it for |
|---|---|---|
| `note(status, title, body)` | `stop-note` | Warnings, tips, "practice check" banners |
| `code(text)` | `code-sample` | Commands and expected output (copy button) |
| `steps([{title, body}])` | `ddd-steps-list` | Numbered checklists |
| `collapse(heading, body)` | `a11y-collapse` | Hints that reveal one at a time |
| `choice`, `shortAnswer`, `sorting`, `markWords` | question elements | Practice checks |
| `selfCheck(title, q, answer)` | `self-check` | Explain-in-your-own-words questions |
| `table`, `ul`, `ol`, `p`, `a`, `ext` | plain HTML | Everything else |

Plain strings are escaped. Inside `p()`, `ul()`, `table()` and similar helpers,
`` `code` `` and `**bold**` are supported. Don't put backticks in question text,
which is an attribute.

Writing rules (from `hax-feedback-design` and `hax-proficiency-scaffolding`, for
novices):

- **Feedback slots.** Every question has `incorrect` feedback that says what to do
  next, and `correct` feedback that says why it is right. A test enforces this.
- **Hints.** Hints climb from a nudge to the idea to the command. Never put the
  answer in the first hint.
- **The practice note.** Start every Check page with `practiceNote()`. v1 has no
  hidden answer keys, so never put answers to graded work in a lab.
- **Notebook.** Link the notebook with `notebookLink(id)`, and add prompts for the
  lab in `labNotebook()` in `src/content/notebook.js`.

## 4. If the lab needs a tool

Link to it, and never copy it. Put the URL in `facts.js` (`TOOLS`) and add a row
for it in `licensesPage()` in `src/content/notebook.js`. If it runs on the
student's laptop, it gets setup steps in the style of `src/content/setup.js`:
show the expected output at each step, and list what to do when it doesn't
match.

## 5. Check it

```bash
npm test             # structure, links, feedback slots, no secrets, localhost only
npm run build:zips   # every preset through HAX's own hax-site-check
npm start            # then open a Workbench in HAX and read every page
```

New pages get the same checks automatically:

- the element allowlist;
- the "every internal link resolves" test;
- the fuzz test.
