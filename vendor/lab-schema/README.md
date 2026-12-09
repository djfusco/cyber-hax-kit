# lab-schema (pinned copy of a draft)

The manifest schema and rules from the HAX lab spec, haxtheweb/lab-schema
(Apache-2.0), at the commit in `PINNED.json`, with each file's sha256:

- `hax-lab.schema.json`: the manifest's JSON Schema;
- `rules.mjs`: the rules a schema can't express (`manifestProblems`).

The spec is a draft and its repository is not public yet, so these were
copied from a local checkout of its `spec/v1` branch. Re-pin once
haxtheweb/lab-schema is public.

`test/lab-schema.test.js` checks the Kit's own manifest against both, and
fails if a copied file drifts from its pin.
