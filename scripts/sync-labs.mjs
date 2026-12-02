// Copy lab code into labs/ from the pinned commits in labs/labs.lock.json.
//
//   npm run sync:labs            sync every source
//   npm run sync:labs -- linux   sync one source
//
// Each source is cloned (shallow, at the exact commit) into a cache folder,
// copied over its destination (which is replaced), then the Kit's patches in
// labs/<lab>/patches/*.patch are applied in name order. labs/<lab>/SYNCED.json
// records what was copied, so `git diff` after a sync shows exactly what came in.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { SCENARIOS } from '../src/data/facts.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const lock = JSON.parse(fs.readFileSync(path.join(root, 'labs', 'labs.lock.json'), 'utf8'))
const cache = path.join(os.tmpdir(), 'cyber-kit-sync')
const only = process.argv.slice(2)
const git = (args, cwd) => execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'inherit'] }).toString().trim()

function checkout(name, src) {
  if (!/^[0-9a-f]{40}$/.test(src.commit)) throw new Error(`${name}: commit must be a full 40-character sha`)
  const dir = path.join(cache, name)
  if (!fs.existsSync(path.join(dir, '.git'))) {
    fs.mkdirSync(dir, { recursive: true })
    git(['init', '-q'], dir)
    git(['remote', 'add', 'origin', src.repo], dir)
  }
  git(['fetch', '-q', '--depth', '1', 'origin', src.commit], dir)
  git(['checkout', '-q', '--force', 'FETCH_HEAD'], dir)
  const head = git(['rev-parse', 'HEAD'], dir)
  if (head !== src.commit) throw new Error(`${name}: got ${head}, wanted ${src.commit}`)
  return dir
}

function copy(name, src, dir) {
  const from = path.resolve(dir, src.from)
  const to = path.resolve(root, src.to)
  if (!to.startsWith(path.join(root, 'labs') + path.sep)) throw new Error(`${name}: destination must be inside labs/`)
  const excluded = (rel) => src.exclude.some((e) => rel === e || rel.startsWith(`${e}/`) || rel.split('/').includes(e))
  fs.rmSync(to, { recursive: true, force: true })
  fs.cpSync(from, to, {
    recursive: true,
    filter: (p) => {
      const rel = path.relative(from, p).split(path.sep).join('/')
      return rel === '' || (!excluded(rel) && !rel.startsWith('.git/') && rel !== '.git')
    },
  })
  // files from elsewhere in the source repo (for example its root LICENSE)
  for (const [f, dest] of Object.entries(src.alsoCopy || {})) {
    fs.copyFileSync(path.resolve(dir, f), path.join(to, dest))
  }
  return to
}

function patch(name, src, to) {
  if (!src.patches) return []
  const dir = path.resolve(root, src.patches)
  if (!fs.existsSync(dir)) return []
  const patches = fs.readdirSync(dir).filter((f) => f.endsWith('.patch')).sort()
  // run from the repo root: inside a repo, `git apply` silently skips paths
  // outside the current folder, so --directory places the patch instead
  const rel = path.relative(root, to).split(path.sep).join('/')
  for (const p of patches) {
    execFileSync('git', ['apply', '--verbose', '--whitespace=nowarn', `--directory=${rel}`, path.join(dir, p)], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
    // proof it landed: a patch can be reversed only once it is applied
    execFileSync('git', ['apply', '--reverse', '--check', `--directory=${rel}`, path.join(dir, p)], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
  }
  return patches
}

for (const [name, src] of Object.entries(lock.sources)) {
  if (only.length && !only.includes(name)) continue
  const dir = checkout(name, src)
  const to = copy(name, src, dir)
  const applied = patch(name, src, to)
  const record = { repo: src.repo, commit: src.commit, from: src.from, patches: applied }
  fs.writeFileSync(path.join(path.dirname(to), 'SYNCED.json'), `${JSON.stringify(record, null, 2)}\n`)
  console.log(`synced ${name}: ${src.repo}@${src.commit.slice(0, 7)} -> ${src.to}${applied.length ? ` (+${applied.length} patch${applied.length > 1 ? 'es' : ''})` : ''}`)
}

// The SOC console's practice data, made by the synced lab's own generator
// (deterministic: same seed, same events). Committed, so a deploy needs no
// Python. The generator's answer keys go to a temporary folder and are deleted.
if (!only.length || only.includes('soc-docker')) {
  const gen = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-soc-'))
  execFileSync('python3', ['-B', path.join(root, 'labs/soc-docker/lab/datasets/generate.py'), '--scenario', 'all', '--out', path.join(gen, 'out'), '--ground-truth', path.join(gen, 'answer-keys-discarded')], { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } })
  const dataDir = path.join(root, 'labs/soc/data')
  fs.rmSync(dataDir, { recursive: true, force: true })
  fs.mkdirSync(dataDir, { recursive: true })
  for (const s of SCENARIOS) fs.writeFileSync(path.join(dataDir, `${s.id}.jsonl.gz`), zlib.gzipSync(fs.readFileSync(path.join(gen, 'out', s.id, 'events.jsonl')), { level: 9, mtime: 0 }))
  fs.rmSync(gen, { recursive: true, force: true })
  console.log(`generated SOC data: ${SCENARIOS.length} scenarios -> labs/soc/data`)
}
