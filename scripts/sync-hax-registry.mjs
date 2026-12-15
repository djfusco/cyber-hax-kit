#!/usr/bin/env node
// Copy HAX's element registry at one commit into vendor/hax-registry and
// record its hash in PINNED.json (as scripts/sync-kit-schema.mjs does).
//   node scripts/sync-hax-registry.mjs <commit sha>
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const REPO = 'haxtheweb/webcomponents'
const commit = process.argv[2]
if (!/^[0-9a-f]{40}$/.test(commit || '')) {
  process.stderr.write('Give a full 40-character commit sha of haxtheweb/webcomponents.\n')
  process.exit(2)
}
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'vendor', 'hax-registry')
const response = await fetch(`https://raw.githubusercontent.com/${REPO}/${commit}/wc-registry.json`)
if (!response.ok) throw new Error(`wc-registry.json: ${response.status}`)
const text = await response.text()
JSON.parse(text)
fs.writeFileSync(path.join(dir, 'wc-registry.json'), text)
const files = { 'wc-registry.json': crypto.createHash('sha256').update(text).digest('hex') }
fs.writeFileSync(path.join(dir, 'PINNED.json'), `${JSON.stringify({ repo: `https://github.com/${REPO}`, commit, license: 'Apache-2.0', files }, null, 2)}\n`)
process.stdout.write(`Pinned ${REPO} at ${commit}. Run npm test.\n`)
