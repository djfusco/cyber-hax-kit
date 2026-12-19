# The result file

A program lab runs on the student's own computer, so the page can't see what
they did. It takes back typed answers, checked by hash. A companion app on the
student's computer can also say how they did, in a small **result file** that
the student loads into My progress.

The one companion today is **cyberAlfred**, a practice coach that watches the
screen while the student works. It is optional. Every lab works without it,
and the typed answers are checked the same way with or without it. The pilot is
one lab: [Recognize a TCP handshake in Wireshark](../catalog/skills/tcp-handshake-wireshark/).

This is a kit file format. It reuses lab-schema's words (`met`, `partly`,
`not_yet`, its id and plain-text rules), but it is not part of lab-schema and
doesn't extend it.

## The format

A JSON file, at most 16 KB, named like `tcp-handshake-wireshark-result.json`:

```json
{
  "haxLabResult": 1,
  "reportedBy": "cyberAlfred",
  "lab": "tcp-handshake-wireshark",
  "version": 1,
  "date": "2026-12-17T20:00:00Z",
  "goals": [
    { "id": "open-capture", "result": "met", "feedback": "You opened the capture in Wireshark." },
    { "id": "client-port", "result": "not_checked" }
  ],
  "feedback": "Short overall feedback."
}
```

| Field | Rule |
|---|---|
| `haxLabResult` | `1`, the format's version. |
| `reportedBy` | `"cyberAlfred"`. |
| `lab` | The lab's id: letters, digits, `_`, `.` and `-`, up to 64 characters. It must be a lab in the Kit's library. |
| `version` | The lab's version, a whole number from 1 written plainly (not `1.0` or `1e0`), and not newer than the Kit's version of the lab. |
| `date` | When it was judged, RFC 3339 in UTC, such as `2026-12-17T20:00:00Z`. Not more than a day in the future. |
| `goals` | 1 to 50 goals, each id once. Each is `id` (a goal of that lab), `result`, and optionally `feedback`. |
| `result` | `met`, `partly` or `not_yet` (lab-schema's outcome values), or `not_checked`. |
| goal `feedback` | Optional. One line of plain text, up to 280 characters. |
| `feedback` | Optional. One line of plain text, up to 500 characters. |

Plain text follows lab-schema: no control characters (tabs and new lines
included), no bidi marks or overrides, no zero-width characters, no line or
paragraph separators, and no spaces at either end.

**Not checked is not "not yet".** If cyberAlfred couldn't judge a goal (the
screen didn't show it, the AI wasn't reachable, there was no result), it
writes `not_checked`, never `not_yet`. My progress shows it as "Not checked".

**No other fields.** Both sides check the file strictly, and a field the
format doesn't have is refused. So a result file never holds screenshots,
chat, captured screen text, file paths, machine names, the student's name,
or the answers themselves.

## Reported by cyberAlfred: practice, not a grade

- My progress labels every result from the file **Reported by cyberAlfred**
  and **Practice, not a grade**.
- It is shown apart from the kit's own results. A cyberAlfred `met` never
  marks a typed-answer goal as answered: the hash check stays the judge of
  typed answers. cyberAlfred judges from what it saw on the screen.
- cyberAlfred's goal feedback is fixed wording, never the AI model's own text,
  so it can't quote the screen or an answer.

## How My progress loads it

**Load a result file**, on My progress:

1. The student picks the file. It is read in the browser and never uploaded.
2. It is refused at once if it is bigger than 16 KB.
3. It must be UTF-8 and strict JSON: no byte order mark, and no field twice.
4. Every rule above is checked. The lab must be in the library, and every
   goal id one of that lab's goals.
5. A preview shows what the file says, as text only, with **Add to my
   progress** and **Cancel**. Nothing is kept until the student adds it.
6. It is kept in this browser only (`localStorage`, key
   `cyberkit.cyberalfred.v1`), one report per lab, apart from the kit's own
   progress (`cyberkit.progress.v1`). What is kept is checked again each time
   it is read. **Start over** deletes it with the rest.

The code: `labs/shared/cyberalfred.js` (`readResultFile`),
`labs/shared/cyberalfred-store.js`, `labs/progress/`. Tests:
`test/cyberalfred.test.js`, with fast-check properties on fixed seeds
(PRAW 4e5b2533).

## The start link and the exercise file

A lab that works with cyberAlfred says so in `lab.yaml`:

```yaml
connection: program
companion: cyberalfred
```

and keeps a public exercise file beside it, `cyberalfred.yaml`, in
cyberAlfred's exercise format. The kit serves it at
`/labs/programs/<id>/cyberalfred.yaml` as `application/yaml; charset=utf-8`.
cyberAlfred loads exercise files only from https addresses under `/labs/`,
from origins it allows (by default only `https://cyber-hax-kit.vercel.app`),
uncompressed and without redirects.

The file is public, so it holds only what is safe to publish: `id`,
`version` and `title` (the same as `lab.yaml`), a description and
instructions, the lab's goals as `expected_outcomes` of type
`observed_behavior` or `process`, learning objectives, and the mentor's
settings with `reveal_answer: false`. It never holds a `check`,
`signing_key`, `sources` or `hax_source`, and never an answer. `check:lab`
and the build refuse any other field, and look for the lab's answers in
every value, the way they do for pages.

The lab page has a part, **Practice with cyberAlfred (optional)**, with:

- a plain link, **Start in cyberAlfred**, to
  `http://127.0.0.1:8080/start?lab=<the exercise file's https address, encoded>`.
  It is a normal link the student clicks, never a frame, image or fetch:
  cyberAlfred answers only a top-level page load. It opens cyberAlfred's
  start page, which shows the lab's name and where it comes from and loads
  nothing until the student agrees;
- a note, **Not working? Start cyberAlfred first**, which also says
  cyberAlfred takes labs only from the Kit addresses it allows;
- what cyberAlfred records while the student works (screenshots, window
  text, the app and window in front, clicks, scrolling and key counts, and
  whatever notifications or other windows show), with advice to close what
  they don't want recorded; where it goes (it stays on the student's
  computer only when the AI model runs there; a cloud AI service or a model
  on another computer can get screenshots, screen text, questions, the
  exercise and attached documents); and what the result file holds.

A site made from a Kit that isn't on https (a Kit on your own computer) gets
no link, and the page says so.

The kit writes this part itself for a lab with its own page set. In a
`page.html`, the start link is the one plain `http` address a lab page may
hold, and only on a program lab with `companion: cyberalfred`. It must be
exactly `http://127.0.0.1:8080/start?lab=` followed by
`encodeURIComponent` of that lab's exercise file address, with nothing else:
no other query part and no `#part`. The address must be on the Kit's own
origin: `LAB_ORIGIN` when the build has an https one, otherwise
`https://cyber-hax-kit.vercel.app`. No other host, no port, no trailing dot.
