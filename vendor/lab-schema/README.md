# lab-schema (pinned copy)

The schemas and rules from the HAX lab spec, haxtheweb/lab-schema
(Apache-2.0), version 1, at the `main` commit in `PINNED.json`, with each
file's sha256:

- `lab-supplier.schema.json`: the lab supplier file's JSON Schema;
- `message.schema.json`: the hax-lab protocol's messages;
- `rules.mjs`: the rules a schema can't express (`supplierProblems`,
  `messageProblems`, `SUPPLIER_PATH`, `DRAFT_0_PATH`).

`test/lab-schema.test.js` checks the Kit's own supplier file and the
messages it sends against these, and fails if a copied file drifts from its
pin. To re-pin, copy the files from the new commit and update `PINNED.json`.
