#!/usr/bin/env node
// Copy the Kit spec's schemas at one commit into vendor/kit-schema and record
// their hashes in PINNED.json (as haxWaypoint pins waypoint-schema).
//   node scripts/sync-kit-schema.mjs <commit sha>
// test/kit-schema-pin.test.js fails if a copied file drifts from its pin.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const REPO = 'haxtheweb/kit-schema'
const NAMES = ['handoff-message', 'kit-supplier', 'lineage']
const commit = process.argv[2]
if (!/^[0-9a-f]{40}$/.test(commit || '')) {
  process.stderr.write('Give a full 40-character commit sha of haxtheweb/kit-schema.\n')
  process.exit(2)
}
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'vendor', 'kit-schema')
const files = {}
for (const name of NAMES) {
  const file = `${name}.schema.json`
  const response = await fetch(`https://raw.githubusercontent.com/${REPO}/${commit}/schemas/${file}`)
  if (!response.ok) throw new Error(`${file}: ${response.status}`)
  const text = await response.text()
  JSON.parse(text)
  fs.writeFileSync(path.join(dir, file), text)
  files[file] = crypto.createHash('sha256').update(text).digest('hex')
}
fs.writeFileSync(path.join(dir, 'PINNED.json'), `${JSON.stringify({ repo: `https://github.com/${REPO}`, commit, license: 'Apache-2.0', files }, null, 2)}\n`)
process.stdout.write(`Pinned ${REPO} at ${commit}. Run npm test.\n`)
