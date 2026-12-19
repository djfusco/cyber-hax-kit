// Validate the catalog and compile it to src/data/catalog.js.
//   npm run build:catalog              (node scripts/build-catalog.mjs [--root <dir>])
//   npm run lock:versions              (--lock) also write catalog/versions.lock.json,
//                                      once every rule passes: record what is released
// Reads catalog/{skills,missions}/<id>/lab.yaml and each lab's fixtures/*.json
// (plus fixtures/*.private.json when present: git-ignored fixtures that may
// contain real answers, to prove the hashes). Any problem stops the build.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import yaml from 'js-yaml'
import { BUILTIN_PAGES, checkFixture, lineageProblems, readLabYaml, validateCatalog } from '../labs/shared/catalog-validate.js'
import { decodeFixture } from '../labs/shared/fixture.js'
import { SCENARIOS } from '../src/data/facts.js'
import { parseJson, plainProblem, readPlain } from '../tools/lab-tools/plain-files.js'
import { LOCK_FILE, lockEntry, lockIsBehind, makeLock, readLock, readVersions, versionProblems } from '../tools/lab-tools/lab-versions.js'

// --root <dir>: another copy of the repository (the tests use one)
const rootFlag = process.argv.indexOf('--root')
const root = rootFlag > -1 ? path.resolve(process.argv[rootFlag + 1]) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ORDER = ['skills', 'missions']
const writeLock = process.argv.includes('--lock')

const labs = []
const fixtures = []
// every file is read without following links (tools/lab-tools/plain-files.js)
const stop = (why) => {
  console.error(`catalog: ${why}`)
  process.exit(1)
}
const read = (abs) => {
  try {
    return readPlain(root, abs)
  } catch (e) {
    return stop(e.message)
  }
}
const readJson = (abs) => {
  const r = parseJson(read(abs))
  if (r.problem) stop(`${path.relative(root, abs)} ${r.problem}. Check its commas and quotes.`)
  return r.value
}
for (const group of ORDER) {
  const dir = path.join(root, 'catalog', group)
  if (!fs.existsSync(dir)) continue
  for (const name of fs.readdirSync(dir).sort()) {
    const file = path.join(dir, name, 'lab.yaml')
    const folderWhy = plainProblem(root, path.join(dir, name), 'dir')
    if (folderWhy) stop(folderWhy)
    if (!fs.existsSync(file)) continue
    const got = readLabYaml(read(file), yaml)
    if (got.problem) stop(`catalog/${group}/${name}/lab.yaml: ${got.problem}`)
    const lab = got.lab
    if (lab && lab.id !== name) console.error(`catalog/${group}/${name}: folder name and id differ (${lab.id})`)
    labs.push(lab)
    const fdir = path.join(dir, name, 'fixtures')
    if (fs.existsSync(fdir)) {
      const why = plainProblem(root, fdir, 'dir')
      if (why) stop(why)
      for (const f of fs.readdirSync(fdir).filter((x) => x.endsWith('.json')).sort()) fixtures.push({ lab, file: path.relative(root, path.join(fdir, f)), data: decodeFixture(readJson(path.join(fdir, f))) })
    }
  }
}

// a library lab's page (pages: html): page.html beside its lab.yaml
const pages = {}
for (const lab of labs) {
  if (!lab || lab.pages !== 'html') continue
  const file = path.join(root, 'catalog', lab.kind === 'mission' ? 'missions' : 'skills', String(lab.id), 'page.html')
  // a plain file only: a link could pull in a file from outside the lab's folder
  if (fs.lstatSync(file, { throwIfNoEntry: false })) pages[lab.id] = read(file)
}
// a companion's public exercise file (companion: cyberalfred): cyberalfred.yaml beside its lab.yaml
const exerciseFiles = {}
for (const lab of labs) {
  if (!lab || lab.companion === undefined) continue
  const file = path.join(root, 'catalog', lab.kind === 'mission' ? 'missions' : 'skills', String(lab.id), 'cyberalfred.yaml')
  // a plain file only, like page.html
  if (fs.lstatSync(file, { throwIfNoEntry: false })) exerciseFiles[lab.id] = read(file)
}
const problems = await validateCatalog(labs, { builtinPages: BUILTIN_PAGES, datasets: SCENARIOS.map((s) => s.id), pages, exerciseFiles, yaml, kitOrigin: process.env.LAB_ORIGIN || undefined })
for (const fx of fixtures) for (const p of await checkFixture(fx.lab, fx.data)) problems.push({ lab: fx.lab.id, problem: `${fx.file}: ${p}` })
// earlier versions (versions/<n>.yaml) and what was released (the lock)
let lock = null
try {
  lock = readLock(root)
} catch (e) {
  stop(e.message)
}
if (!lock && rootFlag < 0 && !writeLock) stop(`${LOCK_FILE} is missing. It records which lab versions were released. Write it: npm run lock:versions`)
const archives = {}
const lockEntries = {}
for (const lab of labs) {
  if (!lab || typeof lab.id !== 'string') continue
  const group = lab.kind === 'mission' ? 'missions' : 'skills'
  const kept = readVersions(root, group, lab.id, yaml)
  for (const p of kept.problems) problems.push({ lab: lab.id, problem: p })
  for (const p of versionProblems(lab, kept, lock ? lock.labs[lab.id] : undefined, `catalog/${group}/${lab.id}`)) problems.push({ lab: lab.id, problem: p })
  // each kept version is still a whole, valid lab (its answers hashed, nothing in plain text)
  for (const [n, def] of Object.entries(kept.archive)) {
    for (const p of await validateCatalog([def], { builtinPages: BUILTIN_PAGES, datasets: SCENARIOS.map((s) => s.id), yaml })) {
      if (!/^builds_on: no lab/.test(p.problem)) problems.push({ lab: lab.id, problem: `versions/${n}.yaml: ${p.problem}` })
    }
  }
  if (Object.keys(kept.archive).length) archives[lab.id] = kept.archive
  lockEntries[lab.id] = { lab, kept }
}
const folderMismatch = labs.filter((l, i) => l && !fs.existsSync(path.join(root, 'catalog', l.kind === 'mission' ? 'missions' : 'skills', l.id, 'lab.yaml')))
for (const l of folderMismatch) problems.push({ lab: l.id, problem: `must live in catalog/${l.kind === 'mission' ? 'missions' : 'skills'}/${l.id}/lab.yaml` })

if (problems.length) {
  for (const p of problems) console.error(`catalog: ${p.lab}: ${p.problem}`)
  process.exit(1)
}
// the lock: written on request, otherwise it must say what the catalog says
if (writeLock) {
  const entries = Object.fromEntries(Object.entries(lockEntries).map(([id, x]) => [id, lockEntry(x.lab, x.kept.hashes)]))
  fs.writeFileSync(path.join(root, LOCK_FILE), `${JSON.stringify(makeLock(entries), null, 2)}\n`)
  console.log(`catalog: ${LOCK_FILE} written (${Object.keys(entries).length} labs)`)
} else if (lock) {
  const behind = Object.entries(lockEntries).filter(([id, x]) => lockIsBehind(x.lab, x.kept, lock.labs[id])).map(([id]) => id)
  const gone = Object.keys(lock.labs).filter((id) => !Object.hasOwn(lockEntries, id))
  if (behind.length || gone.length) {
    console.error(`catalog: ${LOCK_FILE} does not record ${[...behind, ...gone.map((id) => `${id} (removed)`)].join(', ')} yet. The lock records each released version: when a pull request adds a lab or raises a lab's version, run npm run lock:versions once and commit the lock with it. Other changes never need it.`)
    process.exit(1)
  }
}
// The exercises: catalog/**/exercise.html (the HAX-edited source since phase 4)
// and the lineage.json beside it (where it came from, and its license).
const exercises = {}
for (const lab of labs) {
  const dir = path.join(root, 'catalog', lab.kind === 'mission' ? 'missions' : 'skills', lab.id)
  const html = path.join(dir, 'exercise.html')
  const lineage = path.join(dir, 'lineage.json')
  if (!fs.lstatSync(html, { throwIfNoEntry: false })) continue
  if (!fs.lstatSync(lineage, { throwIfNoEntry: false })) {
    console.error(`catalog: ${lab.id}: exercise.html has no lineage.json beside it`)
    process.exit(1)
  }
  exercises[lab.id] = { html: read(html), lineage: readJson(lineage) }
  // lab.yaml's author and license say the same as the lineage's last entry
  const differ = lineageProblems(lab, exercises[lab.id].lineage)
  if (differ.length) {
    for (const p of differ) console.error(`catalog: ${lab.id}: ${p}`)
    process.exit(1)
  }
}
fs.writeFileSync(path.join(root, 'src', 'data', 'exercises.js'), `// Generated by scripts/build-catalog.mjs from catalog/**/exercise.html and lineage.json. Do not edit: edit those files and run npm run build:catalog.\nexport const EXERCISES = ${JSON.stringify(exercises, null, 2)}\n`)

fs.writeFileSync(path.join(root, 'src', 'data', 'lab-pages.js'), `// Generated by scripts/build-catalog.mjs from catalog/**/page.html (labs with pages: html). Do not edit: edit those files and run npm run build:catalog.\nexport const LAB_PAGES = ${JSON.stringify(pages, null, 2)}\n`)

fs.writeFileSync(path.join(root, 'src', 'data', 'lab-versions.js'), `// Generated by scripts/build-catalog.mjs from catalog/**/versions/<n>.yaml: each lab's earlier versions, as released, for sites made with them. Do not edit.\nexport const LAB_VERSIONS = ${JSON.stringify(archives, null, 2)}\n`)

const body = `// Generated by scripts/build-catalog.mjs from catalog/**/lab.yaml. Do not edit: change the YAML and run npm run build:catalog.\nexport const CATALOG = ${JSON.stringify(labs, null, 2)}\n`
fs.writeFileSync(path.join(root, 'src', 'data', 'catalog.js'), body)
console.log(`catalog: ${Object.keys(exercises).length} exercises, ${labs.length} labs (${labs.filter((l) => l.kind === 'skill').length} skills, ${labs.filter((l) => l.kind === 'mission').length} missions), ${fixtures.length} fixtures, all valid`)
