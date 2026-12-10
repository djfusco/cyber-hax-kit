# Changelog

## Unreleased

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
