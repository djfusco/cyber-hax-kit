// Does vendor/hax-site-check.js still match the one browser.hax.cloud serves?
// Reads only; never writes. If it reports drift, review the new file and copy it
// in by hand:  curl -o vendor/hax-site-check.js https://browser.hax.cloud/hax-site-check.js
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex')
const local = sha(fs.readFileSync(path.join(root, 'vendor', 'hax-site-check.js')))
const res = await fetch('https://browser.hax.cloud/hax-site-check.js')
if (!res.ok) throw new Error(`HTTP ${res.status}`)
const live = sha(Buffer.from(await res.arrayBuffer()))
console.log(local === live ? `vendor/hax-site-check.js matches browser.hax.cloud (${local.slice(0, 12)})` : `DRIFT: vendored ${local.slice(0, 12)} vs live ${live.slice(0, 12)}; review and update by hand`)
process.exit(local === live ? 0 : 1)
