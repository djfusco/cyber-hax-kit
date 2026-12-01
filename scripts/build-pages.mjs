// Build the whole Kit as one static site in dist/: the wizard, and every lab
// it embeds. GitHub Pages (or any static host) serves dist/ as-is.
//
//   node scripts/build-pages.mjs                 base path '' (local, npm start)
//   node scripts/build-pages.mjs --base /cyber-hax-kit   for djfusco.github.io/cyber-hax-kit/
//   node scripts/build-pages.mjs --skip-linux    reuse the last terminal build (faster)
//
// dist/
//   index.html, wizard/, src/, vendor/   the wizard
//   labs/soc/                             in-browser SOC console + data/*.jsonl.gz
//   labs/linux/                           the browser Linux terminal (static export)
//   labs/cyberchef/                       CyberChef (pinned release, checksum checked)
//   labs/soc-docker/local-ai-cyberlab.zip the real Docker lab, to download
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import zlib from 'node:zlib'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { unzipSync, zipSync } from '../vendor/fflate.js'
import { SCENARIOS } from '../src/data/facts.js'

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
for (const p of ['index.html', 'wizard', 'src', 'vendor']) copy(p, p)
fs.writeFileSync(path.join(dist, '.nojekyll'), '')
log('wizard')

// 2. SOC console + its data, generated from the synced lab's own generator
for (const f of ['index.html', 'app.js', 'soc.css', 'engine.js', 'guardrails.js', 'tools.js', 'ai.js']) copy(`labs/soc/${f}`, `labs/soc/${f}`)
copy('labs/soc-docker/lab/prompts/soc-analyst.md', 'labs/soc/soc-analyst.md')
const gen = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-soc-'))
execFileSync('python3', ['-B', path.join(root, 'labs/soc-docker/lab/datasets/generate.py'), '--scenario', 'all', '--out', path.join(gen, 'out'), '--ground-truth', path.join(gen, 'answer-keys-discarded')], { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } })
fs.mkdirSync(path.join(dist, 'labs/soc/data'), { recursive: true })
for (const s of SCENARIOS) {
  const src = fs.readFileSync(path.join(gen, 'out', s.id, 'events.jsonl'))
  fs.writeFileSync(path.join(dist, 'labs/soc/data', `${s.id}.jsonl.gz`), zlib.gzipSync(src, { level: 9 }))
}
fs.rmSync(gen, { recursive: true, force: true }) // the answer keys never reach dist/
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

// 4. CyberChef: the pinned release, checksum checked, cached between builds
{
  const cc = lock.downloads.cyberchef
  const cacheFile = path.join(os.tmpdir(), 'cyber-kit-sync', path.basename(new URL(cc.url).pathname))
  if (!fs.existsSync(cacheFile)) {
    fs.mkdirSync(path.dirname(cacheFile), { recursive: true })
    const res = await fetch(cc.url)
    if (!res.ok) throw new Error(`CyberChef download: HTTP ${res.status}`)
    fs.writeFileSync(cacheFile, Buffer.from(await res.arrayBuffer()))
  }
  const buf = fs.readFileSync(cacheFile)
  const sha = crypto.createHash('sha256').update(buf).digest('hex')
  if (!cc.sha256) throw new Error(`labs.lock.json: set downloads.cyberchef.sha256 to ${sha} after checking it against the release`)
  if (sha !== cc.sha256) throw new Error(`CyberChef checksum mismatch: got ${sha}, lock has ${cc.sha256}`)
  const files = unzipSync(new Uint8Array(buf))
  const out = path.join(dist, 'labs/cyberchef')
  for (const [name, data] of Object.entries(files)) {
    if (name.endsWith('/') || name.split('/').includes('..') || path.isAbsolute(name)) continue
    const target = path.join(out, /^CyberChef_v[\d.]+\.html$/.test(name) ? 'index.html' : name)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, data)
  }
  log('CyberChef')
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
log(`done: dist/ (base path '${base || '/'}')`)
