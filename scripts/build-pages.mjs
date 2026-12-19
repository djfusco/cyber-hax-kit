// Build the whole Kit as one static site in dist/: the wizard, and every lab
// it embeds. GitHub Pages (or any static host) serves dist/ as-is.
//
//   node scripts/build-pages.mjs                 base path '' (local, npm start)
//   node scripts/build-pages.mjs --base /kit   to serve the Kit under a sub-path
//   node scripts/build-pages.mjs --skip-linux    reuse the last terminal build (faster)
//   node scripts/build-pages.mjs --origin https://labs.example.edu
//                                                the origin the supplier file names (see
//                                                labOrigin in scripts/lab-supplier.mjs)
//
// dist/
//   index.html, wizard/, src/, vendor/   the wizard
//   lab-kit/                              the Cybersecurity Lab Kit (src/lab-kit)
//   kit-maker/                            Make a Kit for your class: an instructor's Kit, as a link (src/kit-link.js)
//   labs/soc/                             in-browser SOC console + data/*.jsonl.gz
//   labs/linux/                           the browser Linux terminal (static export)
//   labs/cyberchef/                       CyberChef (pinned release, checksum checked)
//   labs/soc-docker/local-ai-cyberlab.zip the real Docker lab, to download
//   .well-known/lab-supplier.json         the lab supplier file (lab spec version 1): lists the SOC console
//   .well-known/hax-lab.json              the same lab as a draft 0 file, for sites built before version 1
//   .well-known/kit-supplier.json         the Kit supplier definition (kit-schema), and kit-icon.svg
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { unzipSync, zipSync } from '../vendor/fflate.js'
import { SCENARIOS } from '../src/data/facts.js'
import { draft0File, labOrigin, labSupplierFile } from './lab-supplier.mjs'
import { ICON_PATH, KIT_ICON_SVG, SUPPLIER_PATH as KIT_SUPPLIER_PATH, kitSupplier } from '../src/kit-supplier.js'
import { DRAFT_0_PATH, SUPPLIER_PATH, validateSupplier } from '../labs/shared/lab-supplier.js'
import yaml from 'js-yaml'
import { FILE_MAX_BYTES, LAB_ID, fileNameProblem, readLabYaml } from '../labs/shared/catalog-validate.js'
import { plainProblem } from '../tools/lab-tools/plain-files.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const flag = (name) => args.includes(name)
const opt = (name, dflt) => (args.includes(name) ? args[args.indexOf(name) + 1] : dflt)
const base = opt('--base', '').replace(/\/+$/, '')
if (base && !/^\/[\w.-]+(\/[\w.-]+)*$/.test(base)) throw new Error(`--base must look like /name, got ${base}`)
const dist = path.join(root, 'dist')
const lock = JSON.parse(fs.readFileSync(path.join(root, 'labs', 'labs.lock.json'), 'utf8'))
const log = (s) => console.log(`[build] ${s}`)
const copy = (from, to, filter) => fs.cpSync(path.join(root, from), path.join(dist, to), { recursive: true, filter })

const keepLinux = flag('--skip-linux') && fs.existsSync(path.join(dist, 'labs', 'linux', 'index.html'))
const savedLinux = keepLinux ? fs.mkdtempSync(path.join(os.tmpdir(), 'kit-linux-')) : null
if (keepLinux) fs.cpSync(path.join(dist, 'labs', 'linux'), savedLinux, { recursive: true })
fs.rmSync(dist, { recursive: true, force: true })
fs.mkdirSync(dist, { recursive: true })

// 1. the wizard
for (const p of ['index.html', 'wizard', 'lab-kit', 'kit-maker', 'src', 'vendor']) copy(p, p)
fs.writeFileSync(path.join(dist, '.nojekyll'), '')
log('wizard and the Cybersecurity Lab Kit')

// 2. SOC console + its data, generated from the synced lab's own generator
for (const f of ['index.html', 'app.js', 'soc.css', 'engine.js', 'guardrails.js', 'tools.js', 'ai.js', 'evidence.js']) copy(`labs/soc/${f}`, `labs/soc/${f}`)
copy('labs/soc-docker/lab/prompts/soc-analyst.md', 'labs/soc/soc-analyst.md')
copy('labs/shared', 'labs/shared')
copy('labs/settings', 'labs/settings')
copy('labs/runner', 'labs/runner')
copy('labs/progress', 'labs/progress')
copy('labs/text', 'labs/text')
// program labs' files a learner downloads (the Wireshark lab's capture); the generator script stays behind
copy('labs/programs', 'labs/programs', (src) => !src.endsWith('.js'))
// a library lab's data files, served as downloads from labs/files/<id>/: only
// those lab.yaml lists under files:, with a name fileNameProblem allows, each
// a plain file (no link) at most FILE_MAX_BYTES (check:lab says why one is left out)
for (const group of ['skills', 'missions']) {
  const groupDir = path.join(root, 'catalog', group)
  if (!fs.existsSync(groupDir)) continue
  for (const id of fs.readdirSync(groupDir).sort()) {
    const labDir = path.join(groupDir, id)
    if (!fs.lstatSync(labDir).isDirectory() || !LAB_ID.test(id)) continue
    const yamlFile = path.join(labDir, 'lab.yaml')
    if (plainProblem(root, yamlFile)) continue
    const { lab } = readLabYaml(fs.readFileSync(yamlFile, 'utf8'), yaml)
    if (!lab || lab.id !== id) continue
    // a companion's public exercise file (docs/result-file.md): served as YAML, under /labs/ for cyberAlfred
    const companion = path.join(labDir, 'cyberalfred.yaml')
    if (lab.companion === 'cyberalfred' && !plainProblem(root, companion)) {
      fs.mkdirSync(path.join(dist, 'labs/programs', id), { recursive: true })
      fs.copyFileSync(companion, path.join(dist, 'labs/programs', id, 'cyberalfred.yaml'))
    }
    if (!Array.isArray(lab.files)) continue
    for (const name of lab.files) {
      if (fileNameProblem(name)) continue
      const from = path.join(labDir, 'files', name)
      if (plainProblem(root, from) || fs.lstatSync(from).size > FILE_MAX_BYTES) continue
      fs.mkdirSync(path.join(dist, 'labs/files', id), { recursive: true })
      fs.copyFileSync(from, path.join(dist, 'labs/files', id, name))
    }
  }
}
// the practice data is generated and committed by `npm run sync:labs`
for (const sc of SCENARIOS) if (!fs.existsSync(path.join(root, 'labs/soc/data', `${sc.id}.jsonl.gz`))) throw new Error(`labs/soc/data/${sc.id}.jsonl.gz is missing: run npm run sync:labs`)
copy('labs/soc/data', 'labs/soc/data')
log(`SOC console + ${SCENARIOS.length} scenarios`)

// 3. the Linux terminal, exported as static files under <base>/labs/linux
if (keepLinux) {
  fs.cpSync(savedLinux, path.join(dist, 'labs', 'linux'), { recursive: true })
  fs.rmSync(savedLinux, { recursive: true, force: true })
  log('terminal (kept from the last build)')
} else {
  const app = path.join(root, 'labs/linux/app')
  if (!fs.existsSync(path.join(app, 'node_modules'))) execFileSync('npm', ['ci', '--no-audit', '--no-fund'], { cwd: app, stdio: 'inherit' })
  execFileSync('npx', ['next', 'build'], { cwd: app, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, KIT_BASE_PATH: `${base}/labs/linux`, NEXT_TELEMETRY_DISABLED: '1' } })
  fs.cpSync(path.join(app, 'out'), path.join(dist, 'labs/linux'), { recursive: true })
  log('terminal')
}

// 4. CyberChef: the pinned release. Downloaded into memory and checked against
//    the sha256 in labs.lock.json before anything is written to disk.
{
  // The address is pinned here as well as in labs.lock.json, so an update is a
  // deliberate edit in both places (and the fetch never takes a URL from a file).
  const CYBERCHEF_URL = 'https://github.com/gchq/CyberChef/releases/download/v11.6.0/CyberChef_f464d62c7c943cda9749a765932a7548ba9bfb16.zip'
  const cc = lock.downloads.cyberchef
  if (cc.url !== CYBERCHEF_URL) throw new Error('labs.lock.json downloads.cyberchef.url differs from CYBERCHEF_URL in scripts/build-pages.mjs: update both together')
  if (!/^[0-9a-f]{64}$/.test(cc.sha256)) throw new Error('labs.lock.json: downloads.cyberchef.sha256 must be the release sha256')
  const res = await fetch(CYBERCHEF_URL)
  if (!res.ok) throw new Error(`CyberChef download: HTTP ${res.status}`)
  const buf = Buffer.from(await res.arrayBuffer())
  const sha = crypto.createHash('sha256').update(buf).digest('hex')
  if (sha !== cc.sha256) throw new Error(`CyberChef checksum mismatch: got ${sha}, lock has ${cc.sha256}`)
  const files = unzipSync(new Uint8Array(buf))
  const out = path.join(dist, 'labs/cyberchef')
  for (const [name, data] of Object.entries(files)) {
    if (name.endsWith('/') || name.split('/').includes('..') || path.isAbsolute(name)) continue
    const target = path.join(out, /^CyberChef_v[\d.]+\.html$/.test(name) ? 'index.html' : name)
    if (!target.startsWith(out + path.sep)) continue
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, data)
  }
  log('CyberChef (sha256 verified)')
}

// 5. the real Docker lab, as a zip students download
{
  const labDir = path.join(root, 'labs/soc-docker/lab')
  const tree = {}
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name)
      if (e.isDirectory()) walk(p)
      else tree[`local-ai-cyberlab/${path.relative(labDir, p).split(path.sep).join('/')}`] = [new Uint8Array(fs.readFileSync(p)), { mtime: new Date('2026-01-01T00:00:00Z'), os: 3, attrs: (fs.statSync(p).mode & 0o777) << 16 }]
    }
  }
  walk(labDir)
  fs.mkdirSync(path.join(dist, 'labs/soc-docker'), { recursive: true })
  fs.writeFileSync(path.join(dist, 'labs/soc-docker/local-ai-cyberlab.zip'), zipSync(tree, { level: 6 }))
  copy('labs/soc-docker/SYNCED.json', 'labs/soc-docker/SYNCED.json')
  log(`Docker lab zip (${Object.keys(tree).length} files)`)
}

copy('labs/linux/SOURCES.md', 'labs/linux/SOURCES.md')

// 6. the lab supplier file (version 1, the SOC console only), checked before it
//    is written, and the draft 0 file older sites read. Both live at the
//    origin's root; with --base the host must serve them from there.
{
  const origin = labOrigin({ flag: opt('--origin', '') })
  const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
  const supplier = labSupplierFile({ origin, base, version })
  const check = validateSupplier(supplier, `${origin}${SUPPLIER_PATH}`, { strict: true })
  if (!check.ok) throw new Error(`lab-supplier.json: ${check.errors.join('; ')}`)
  const draft0 = draft0File({ origin, base, version })
  const old = validateSupplier(draft0, `${origin}${DRAFT_0_PATH}`, { strict: true })
  if (!old.ok) throw new Error(`hax-lab.json: ${old.errors.join('; ')}`)
  fs.mkdirSync(path.join(dist, '.well-known'), { recursive: true })
  fs.writeFileSync(path.join(dist, SUPPLIER_PATH.slice(1)), `${JSON.stringify(supplier, null, 2)}\n`)
  fs.writeFileSync(path.join(dist, DRAFT_0_PATH.slice(1)), `${JSON.stringify(draft0, null, 2)}\n`)
  fs.copyFileSync(path.join(root, 'LICENSE'), path.join(dist, 'LICENSE.txt'))
  // the Kit supplier definition Open in HAX names (kit.supplier); like the
  // lab supplier file it lives at the origin's root. ACAO * is set in vercel.json.
  const kitBase = `${origin}${base}/`
  fs.writeFileSync(path.join(dist, KIT_SUPPLIER_PATH.slice(1)), `${JSON.stringify(kitSupplier(kitBase), null, 2)}\n`)
  fs.writeFileSync(path.join(dist, ICON_PATH), KIT_ICON_SVG)
  log(`lab supplier file for ${origin} (machineName ${supplier.identity.machineName})${base ? `, serve it at ${origin}${SUPPLIER_PATH}` : ''}`)
}
log(`done: dist/ (base path '${base || '/'}')`)
