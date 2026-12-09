# lab-schema (pinned copy of a draft)

The manifest schema and rules from the HAX lab spec, haxtheweb/lab-schema
(Apache-2.0), at the commit in `PINNED.json`, with each file's sha256:

- `hax-lab.schema.json`: the manifest's JSON Schema;
- `rules.mjs`: the rules a schema can't express (`manifestProblems`).

The spec is public, and version 1 is its PR #1 (branch `spec/v1`), not yet
merged. These files are copied from that branch's head. Re-pin to `main`
once it merges.

`test/lab-schema.test.js` checks the Kit's own manifest against both, and
fails if a copied file drifts from its pin.
