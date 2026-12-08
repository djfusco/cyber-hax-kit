# kit-schema (pinned copy)

The schemas from https://github.com/haxtheweb/kit-schema (Apache-2.0, Penn
State) at the commit in `PINNED.json`, with each file's sha256. The tests use
them to validate what the Kit sends and serves: the Open in HAX offer (with
`kit` and `lineage`), `/.well-known/kit-supplier.json`, and each exercise's
`lineage.json`. `test/kit-schema-pin.test.js` fails if a file drifts from its
pin. To move the pin: `node scripts/sync-kit-schema.mjs <commit sha>`, then
`npm test`.
