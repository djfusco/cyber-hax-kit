// What a pull request may not change in released lab versions, judged
// against its base branch (tools/lab-tools/lab-versions.js releasedProblems).
// The lock in the pull request can't vouch for itself, so CI runs this too.
//
//   npm run check:versions -- --base origin/main
//   npm run check:versions -- --base origin/labs/p4-kits-and-choice
//
// Without a lock on the base branch (nothing released there yet) it says so
// and passes. Exit 0: fine. 1: problems. 2: the command was wrong.
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import yaml from 'js-yaml'
import { LOCK_FILE, readVersions, releasedProblems } from '../tools/lab-tools/lab-versions.js'
import { readCatalog } from '../tools/lab-tools/check-lab.js'

const args = process.argv.slice(2)
const at = args.indexOf('--base')
const base = at > -1 ? args[at + 1] : ''
if (!base || base.startsWith('-') || args.length !== 2) {
  console.error('usage: npm run check:versions -- --base <git ref>, such as origin/main')
  process.exit(2)
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 24 })
try {
  git('rev-parse', '--verify', '--quiet', `${base}^{commit}`)
} catch {
  console.error(`check:versions: ${base} is not a commit here. Fetch it first (git fetch origin <branch>).`)
  process.exit(2)
}
const baseFile = (rel) => {
  try {
    return git('show', `${base}:${rel}`)
  } catch {
    return null
  }
}
const lockText = baseFile(LOCK_FILE)
if (lockText === null) {
  console.log(`check:versions: ${base} has no ${LOCK_FILE} yet, so nothing was released there. Nothing to compare.`)
  process.exit(0)
}
let baseLock
try {
  baseLock = JSON.parse(lockText)
} catch {
  console.error(`check:versions: ${LOCK_FILE} on ${base} is not valid JSON.`)
  process.exit(1)
}
const now = {}
for (const x of readCatalog(root)) {
  if (!x.lab || typeof x.lab.id !== 'string') continue
  now[x.lab.id] = { lab: x.lab, group: x.group, kept: readVersions(root, x.group, x.lab.id, yaml) }
}
const problems = releasedProblems(baseLock, baseFile, now)
if (problems.length) {
  for (const p of problems) console.error(`check:versions: ${p}`)
  console.error(`\n${problems.length} change(s) to released lab versions, compared with ${base}. The guide: docs/add-your-lab.md, "Updating a lab".`)
  process.exit(1)
}
console.log(`check:versions: ${Object.keys(baseLock.labs || {}).length} released labs on ${base}, none changed in a way that breaks sites made with them`)
