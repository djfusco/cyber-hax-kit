// Refresh the vendored files. The wizard ships with no build step, so its two
// third-party files are copied in here and committed:
//   vendor/fflate.js        fflate (MIT), the zip writer, from node_modules
// vendor/hax-site-check.js (HAX's own checker, Apache-2.0, used by the Node
// tests) is updated by hand after `npm run check:checker` reports drift, so a
// change to it is always a reviewed diff. The wizard loads the live copy.
// Run: npm run vendor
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

console.log(`vendored fflate ${version}`)
