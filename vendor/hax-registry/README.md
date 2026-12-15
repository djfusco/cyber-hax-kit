# HAX element registry (pinned copy)

`wc-registry.json` from https://github.com/haxtheweb/webcomponents
(Apache-2.0, Penn State) at the commit in `PINNED.json`, with its sha256: the
elements and themes HAX ships. The Kit checks (`tools/kit-check`) refuse a
custom element or theme in a Kit that isn't in it. `test/kit-check.test.js`
fails if the file drifts from its pin. To move the pin:
`node scripts/sync-hax-registry.mjs <commit sha>`, then `npm test`.
