#!/usr/bin/env node
// Write the Kit's no-code output as a file Kit (packs/<id>/) from the wizard's
// own builder (src/pack.js), so the pack never drifts from the wizard.
//   node scripts/build-pack.mjs          write the generated files
//   node scripts/build-pack.mjs --check  fail if the committed pack differs
// README.md, AGENTS.md and CHANGELOG.md in the pack are written by hand.
// It also writes catalog/templates/cyber-lab-page.html, the shared lab layout.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PACK_ID, packFiles } from '../src/pack.js'
import { LAB_PAGE_TEMPLATE_FILE, labPageTemplateHtml } from '../src/lab-page-template.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dir = path.join(root, 'packs', PACK_ID)
const check = process.argv.includes('--check')
const files = { ...packFiles(), LICENSE: fs.readFileSync(path.join(root, 'LICENSE'), 'utf8') }

// the shared lab layout as a file, beside the catalog (src/lab-page-template.js)
const outside = { [LAB_PAGE_TEMPLATE_FILE]: labPageTemplateHtml() }

const stale = []
const targets = [
  ...Object.entries(files).map(([name, text]) => [name, text, path.join(dir, name)]),
  ...Object.entries(outside).map(([name, text]) => [name, text, path.join(root, name)]),
]
for (const [name, text, file] of targets) {
  const now = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null
  if (now === text) continue
  stale.push(name)
  if (!check) {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, text)
  }
}
if (check && stale.length) {
  process.stderr.write(`packs/${PACK_ID} is out of date (${stale.join(', ')}). Run npm run build:pack.\n`)
  process.exit(1)
}
process.stdout.write(check ? `packs/${PACK_ID} matches a fresh build.\n` : `packs/${PACK_ID}: ${stale.length ? `wrote ${stale.join(', ')}` : 'up to date'}.\n`)
