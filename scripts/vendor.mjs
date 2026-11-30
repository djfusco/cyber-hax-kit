// Refresh the vendored files. The wizard ships with no build step, so its two
// third-party files are copied in here and committed:
//   vendor/fflate.js        fflate (MIT), the zip writer, from node_modules
//   vendor/hax-site-check.js HAX's own site checker (Apache-2.0), used by the
//                            Node tests; the wizard loads the live copy from
//                            the HAX it opens.
// Run: npm run vendor   (needs network for the checker)
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const vendor = path.join(root, 'vendor')
fs.mkdirSync(vendor, { recursive: true })

const ff = path.join(root, 'node_modules', 'fflate')
const version = JSON.parse(fs.readFileSync(path.join(ff, 'package.json'), 'utf8')).version
fs.writeFileSync(path.join(vendor, 'fflate.js'), `// fflate ${version} (MIT), copied from fflate/esm/browser.js by scripts/vendor.mjs\n` + fs.readFileSync(path.join(ff, 'esm', 'browser.js'), 'utf8'))
fs.copyFileSync(path.join(ff, 'LICENSE'), path.join(vendor, 'fflate.LICENSE'))

const res = await fetch('https://browser.hax.cloud/hax-site-check.js')
if (!res.ok) throw new Error(`hax-site-check.js: HTTP ${res.status}`)
fs.writeFileSync(path.join(vendor, 'hax-site-check.js'), await res.text())
console.log(`vendored fflate ${version} and hax-site-check.js`)
