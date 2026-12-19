# For instructors: make a Kit for your class

A Kit is a short list of labs you pick for a class, with a name. You share it
as one link. Students open the link in the Cyber Kit Generator, choose labs
from it (and more from the library if they like), and build as many HAX sites
as they want.

## Make one

1. Open **Make a Kit** (`/kit-maker/`, linked from the wizard's home page).
2. Name the Kit: one line, up to 80 characters, with at least one letter or
   digit. It can't claim to be checked or approved (words such as HAX,
   certified, approved, verified, official, or a check mark), because nobody
   checks a Kit.
3. Tick labs in the library. Filter by how a lab connects, by kind, by
   "Nothing to install", or search.
4. Under **Your Kit, in order**, mark the labs you suggest and move labs up or
   down. Students see the Kit's labs first, in this order.
5. Press **Copy link** and share it. **Open it as a student** shows what
   students get.

To change a Kit, open its link on the Make a Kit page (`/kit-maker/#kit=...`),
edit it, and share the new link. A link never changes once made.

## What students see

- A box saying the Kit was made by an instructor and is not checked by HAX,
  with its name in quotes.
- In step 3: the Kit's labs first, the suggested ones ticked (they can untick
  any), **Select all**, **Clear**, then **Add more from the library** with the
  same filters.
- After a build: **Make another site from this Kit**, which keeps the Kit and
  goes back to its suggested labs.
- A lab the library no longer has is skipped. A note names up to five, and
  counts the rest.
- With a Kit, a student must tick at least one lab before step 4.

The site a student builds is the same site they would get by ticking the same
labs without a Kit. The Kit's name and link are not in it.

## Privacy and what a Kit is not

- The Kit lives only in the link, after `#kit=`. Browsers never send that part
  to a server. There is no account, no storage, no tracking and no analytics.
  Anyone who has the link can read the Kit.
- It is not a kit-schema Kit: it has no supplier, signature or trust, and
  nobody checks it. The wizard treats every link as untrusted input.
- The library is every lab in the catalog, including the labs the
  Cybersecurity Lab Kit offers (`kits:` in lab.yaml). The wizard builds any of
  them when a Kit picks it, with the same lab page the Lab Kit uses. Without a
  Kit link, each Kit still offers only its own labs.

## The link format

`<wizard address>#kit=<token>`. The token is base64url (no padding) of UTF-8
JSON, one object with exactly these fields:

| Field | What |
|---|---|
| `v` | The format's version: `1` |
| `n` | The name: one line of plain text (lab-schema's plain-text rules, and no format, private-use, unassigned or filler characters), 1 to 80 characters, with a letter or digit, and no claim of approval |
| `l` | Lab ids in the Kit's order: lab-schema's id rule, unique, 1 to 100 |
| `s` | The suggested labs, as indexes into `l`: unique, in increasing order (may be empty) |

A reader refuses a token longer than 12,000 characters before decoding it,
and refuses the whole link for any other field, a repeated key, another
version, a non-canonical spelling (base64url, or JSON other than
`JSON.stringify`'s with the fields in this order) or any value that breaks these rules. Then
the wizard is what it is without a link, and says the link could not be read.
A Kit of 100 labs with typical ids is about 4,400 characters. The code is
`src/kit-link.js`; the tests are `test/kits.test.js` and
`scripts/e2e-kits.mjs`.
