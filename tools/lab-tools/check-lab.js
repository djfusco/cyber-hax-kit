// npm run check:lab <id>: is this lab ready for a pull request?
// Runs the catalog's own rules (labs/shared/catalog-validate.js, the same
// ones build-catalog runs) on one lab, then what only its files can show:
// lineage.json against kit-schema, exercise.html in step with lab.yaml, the
// fixtures, page.html, and starter text left from new:lab.
// With --online (opt-in) it also reads a web tool's frame headers.
// Every problem names the file and says what to do.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import yaml from 'js-yaml'
import Ajv2020 from 'ajv/dist/2020.js'
import {
  BUILTIN_PAGES, checkFixture, FILE_MAX_BYTES, exerciseTagProblems, labIdProblem, lineageProblems, readLabYaml, STARTER_MARK, starterProblems, validateCatalog,
} from '../../labs/shared/catalog-validate.js'
import { decodeFixture } from '../../labs/shared/fixture.js'
import { SCENARIOS } from '../../src/data/facts.js'
import { LABS } from '../../src/content/labs.js'
import { labToExercise } from '../../src/convert-lab.js'
import { KIT_OWN_LABS } from '../../src/kit.js'
import { checkToolOnline } from './tool-headers.js'
import { siteLeakProblems } from './site-leaks.js'
import { parseJson, plainProblem } from './plain-files.js'
import { LOCK_FILE, VERSIONS_DIR, lockIsBehind, readLock, readVersions, versionProblems } from './lab-versions.js'

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const GROUPS = ['skills', 'missions']

let lineageSchema
function validateLineage(value) {
  if (!lineageSchema) {
    const ajv = new Ajv2020({ allErrors: true, strict: false })
    ajv.addFormat('uri', (s) => { try { return !!new URL(s) } catch { return false } })
    ajv.addFormat('date', /^\d{4}-\d{2}-\d{2}$/)
    lineageSchema = ajv.compile(JSON.parse(fs.readFileSync(path.join(repo, 'vendor/kit-schema/lineage.schema.json'), 'utf8')))
  }
  if (lineageSchema(value)) return []
  return lineageSchema.errors.slice(0, 5).map((e) => `${e.instancePath || 'the list'} ${e.message}`)
}

/** Every lab.yaml under root's catalog, read as untrusted text, following no link. */
export function readCatalog(root) {
  const labs = []
  for (const group of GROUPS) {
    const dir = path.join(root, 'catalog', group)
    if (!fs.existsSync(dir)) continue
    for (const name of fs.readdirSync(dir).sort()) {
      const file = path.join(dir, name, 'lab.yaml')
      if (!fs.lstatSync(file, { throwIfNoEntry: false }) && !fs.lstatSync(path.join(dir, name)).isSymbolicLink()) continue
      const why = plainProblem(root, file)
      const read = why ? { lab: null, problem: `can't be read: ${why}` } : readLabYaml(fs.readFileSync(file, 'utf8'), yaml)
      labs.push({ group, name, file: `catalog/${group}/${name}/lab.yaml`, lab: read.lab, problem: read.problem })
    }
  }
  return labs
}

/** A lab file that is there (even as a link), so it is checked rather than skipped. */
const present = (abs) => Boolean(fs.lstatSync(abs, { throwIfNoEntry: false }))

/** Folders under catalog/ named id. */
const foldersFor = (root, id) => GROUPS.filter((g) => present(path.join(root, 'catalog', g, id)) && (present(path.join(root, 'catalog', g, id, 'lab.yaml')) || fs.lstatSync(path.join(root, 'catalog', g, id)).isSymbolicLink()))

/**
 * Check one lab.
 * @param {string} root the repository (or a test's copy of its catalog)
 * @param {string} id the lab id, which is its folder name
 * @param {{ strict?: boolean, online?: boolean, fetch?: Function, lookup?: Function, kitOrigin?: string, siteLeaks?: boolean }} [opts]
 *   strict: starter text from new:lab is a problem, not a warning (check:lab --all)
 *   kitOrigin: where the kit's tools are (default: LAB_ORIGIN, else cyber-hax-kit.vercel.app)
 *   siteLeaks: false skips the built-site answer check (tests on a copy of the catalog)
 * @returns {Promise<{ id: string, connection: string, problems: {file: string, message: string}[], warnings: {file: string, message: string}[], notes: string[] }>}
 */
export async function checkLab(root, id, opts = {}) {
  const problems = []
  const warnings = []
  const notes = []
  const result = { id, connection: '', problems, warnings, notes }
  const idWhy = labIdProblem(id)
  if (idWhy) {
    problems.push({ file: '(the id you gave)', message: `The lab id ${idWhy}` })
    return result
  }
  const found = foldersFor(root, id)
  if (!found.length) {
    problems.push({ file: `catalog/skills/${id}/lab.yaml`, message: `There is no lab ${id}: neither catalog/skills/${id}/lab.yaml nor catalog/missions/${id}/lab.yaml exists. Start one with npm run new:lab, or check the spelling.` })
    return result
  }
  if (found.length > 1) problems.push({ file: `catalog/missions/${id}/lab.yaml`, message: `${id} is both a skill and a mission. Keep one folder: catalog/skills/${id}/ or catalog/missions/${id}/.` })
  const group = found[0]
  const rel = (f) => `catalog/${group}/${id}/${f}`
  const dir = path.join(root, 'catalog', group, id)
  const all = readCatalog(root)
  const mine = all.find((x) => x.group === group && x.name === id)
  if (mine.problem) {
    problems.push({ file: mine.file, message: `lab.yaml ${mine.problem}` })
    return result
  }
  const lab = mine.lab
  result.connection = typeof lab.connection === 'string' ? lab.connection : ''
  const at = (message) => problems.push({ file: mine.file, message })

  // where it lives
  if (lab.id !== id) at(`id in lab.yaml is ${JSON.stringify(lab.id)}, but the folder is ${id}. Make them the same.`)
  const wantGroup = lab.kind === 'mission' ? 'missions' : lab.kind === 'skill' ? 'skills' : ''
  if (wantGroup && wantGroup !== group) at(`kind is ${lab.kind}, so the lab belongs in catalog/${wantGroup}/${id}/. Move the folder, or change kind.`)

  // the catalog's rules, with every other lab there (for duplicate ids and builds_on)
  const labs = all.filter((x) => x.lab).map((x) => x.lab)
  const pages = {}
  const pageFile = path.join(dir, 'page.html')
  let pageLink = false
  if (lab.pages === 'html' && present(pageFile)) {
    // a link could pull in a file from anywhere: the page is a plain file in the folder
    const why = plainProblem(root, pageFile)
    if (why) {
      problems.push({ file: rel('page.html'), message: `page.html is a link (or not a plain file): ${why}.` })
      pageLink = true
    } else pages[lab.id] = fs.readFileSync(pageFile, 'utf8')
  }
  // a companion's public exercise file (docs/result-file.md)
  const exerciseFiles = {}
  const companionFile = path.join(dir, 'cyberalfred.yaml')
  let companionLink = false
  if (lab.companion !== undefined && present(companionFile)) {
    const why = plainProblem(root, companionFile)
    if (why) {
      problems.push({ file: rel('cyberalfred.yaml'), message: `cyberalfred.yaml is a link (or not a plain file): ${why}.` })
      companionLink = true
    } else exerciseFiles[lab.id] = fs.readFileSync(companionFile, 'utf8')
  } else if (lab.companion === undefined && present(companionFile)) {
    problems.push({ file: rel('cyberalfred.yaml'), message: 'cyberalfred.yaml is here, but lab.yaml has no companion: cyberalfred. Add it to lab.yaml, or remove the file.' })
  }
  const kitOrigin = opts.kitOrigin || process.env.LAB_ORIGIN || undefined
  const known = { builtinPages: [...BUILTIN_PAGES], datasets: SCENARIOS.map((s) => s.id), pages, exerciseFiles, yaml, kitOrigin }
  for (const p of await validateCatalog(labs, known)) {
    if (!(p.lab === lab.id || (p.lab === '?' && !lab.id))) continue
    if (pageLink && p.problem.startsWith('page.html is missing')) continue
    if (companionLink && p.problem.startsWith('cyberalfred.yaml is missing')) continue
    // a page.html problem is about that file
    if (p.problem.startsWith('page.html ')) problems.push({ file: rel('page.html'), message: p.problem })
    else if (p.problem.startsWith('cyberalfred.yaml ')) problems.push({ file: rel('cyberalfred.yaml'), message: p.problem })
    else at(p.problem)
  }
  // versions: change notes, earlier versions kept, released ones unchanged (lab-versions.js)
  if (Number.isInteger(lab.version) && typeof lab.id === 'string' && lab.id === id) {
    const kept = readVersions(root, group, id, yaml)
    for (const why of kept.problems) problems.push({ file: rel(VERSIONS_DIR), message: why })
    let lock = null
    try {
      lock = readLock(root)
    } catch (e) {
      problems.push({ file: LOCK_FILE, message: e.message })
    }
    const released = lock ? lock.labs[id] : undefined
    for (const why of versionProblems(lab, kept, released, `catalog/${group}/${id}`)) {
      const m = /^(catalog\/[^ ]+\/versions\/\d+\.yaml) /.exec(why)
      problems.push({ file: m ? m[1] : mine.file, message: why })
    }
    for (const [n, def] of Object.entries(kept.archive)) {
      for (const p of await validateCatalog([def], { builtinPages: [...BUILTIN_PAGES], datasets: SCENARIOS.map((s) => s.id), yaml })) {
        if (!/^builds_on: no lab/.test(p.problem)) problems.push({ file: rel(`${VERSIONS_DIR}/${n}.yaml`), message: p.problem })
      }
    }
    if (lock && !problems.length && lockIsBehind(lab, kept, released)) problems.push({ file: LOCK_FILE, message: released ? `this lab's version ${lab.version} is not recorded yet. You are releasing a new version: run npm run lock:versions once, and commit ${LOCK_FILE} with it.` : `this lab is new, so its version 1 is not recorded yet. Run npm run lock:versions once, and commit ${LOCK_FILE} with the lab. Later changes need it again only when you raise the version.` })
  }
  if (lab.pages === 'generated' || (typeof lab.pages === 'string' && lab.pages.startsWith('builtin:'))) {
    if (!KIT_OWN_LABS.includes(lab.id)) warnings.push({ file: mine.file, message: `pages is ${lab.pages}. A library lab's page is page.html (pages: html), written in HAX from the shared layout, so it can be edited there.` })
  }
  // a program lab with its own page set must open the program there
  if (lab.connection === 'program' && typeof lab.pages === 'string' && lab.pages.startsWith('builtin:')) {
    const b = LABS[lab.pages.slice(8)]
    if (b && typeof b.open !== 'function') at(`a program lab's page must say how to get the program and open the lab, but its page set ${lab.pages} has no open part. Use pages: html, with a page.html that says it.`)
  }

  // data files: in files/, listed under files:, plain files, small
  const filesDir = path.join(dir, 'files')
  const listed = Array.isArray(lab.files) ? lab.files.filter((f) => typeof f === 'string') : []
  const filesOk = present(filesDir) && !plainProblem(root, filesDir, 'dir')
  if (present(filesDir) && !filesOk) problems.push({ file: rel('files'), message: 'files is a link (or not a folder). Make files/ a plain folder in the lab\'s folder.' })
  const there = filesOk ? fs.readdirSync(filesDir).filter((f) => !f.startsWith('.')).sort() : []
  for (const f of listed) {
    const file = path.join(filesDir, f)
    if (!there.includes(f)) problems.push({ file: rel(`files/${f}`), message: `files/${f} is listed in lab.yaml but isn't in the lab's files/ folder. Add it, or take it off the list.` })
    else {
      const st = fs.lstatSync(file)
      if (!st.isFile()) problems.push({ file: rel(`files/${f}`), message: `files/${f} is a link or a folder. Put the file itself in files/.` })
      else if (st.size > FILE_MAX_BYTES) problems.push({ file: rel(`files/${f}`), message: `files/${f} is ${(st.size / 1048576).toFixed(1)} MB; a lab's file may be ${FILE_MAX_BYTES / 1048576} MB at most. Cut it to what the lab needs, or link a copy on its own https site.` })
    }
  }
  for (const f of there) if (!listed.includes(f)) problems.push({ file: rel(`files/${f}`), message: `files/${f} isn't listed in lab.yaml. List it under files:, or remove it: the Kit serves only listed files.` })
  // a program lab needs something to work on: a file of its own, or one on an https site
  if (lab.connection === 'program' && pages[lab.id] && !/\s(?:href|link|source)="(?:https:\/\/|files\/)/.test(pages[lab.id])) {
    warnings.push({ file: rel('page.html'), message: 'a program lab\'s page should link what the student opens in the program: a data file in files/ (href="files/<name>"), or the https address where the author keeps it. It links neither.' })
  }
  // answers in other pages of a built site (the compiled catalog: run build-catalog first)
  if (opts.siteLeaks !== false && (lab.connection === 'program' || !KIT_OWN_LABS.includes(lab.id))) {
    for (const why of siteLeakProblems(lab)) at(why)
  }

  // lineage.json: kit-schema lineage, and the same author and licence
  const lineageFile = path.join(dir, 'lineage.json')
  const lineageWhy = present(lineageFile) ? plainProblem(root, lineageFile) : ''
  if (lineageWhy) problems.push({ file: rel('lineage.json'), message: `lineage.json can't be read: ${lineageWhy}.` })
  else if (!present(lineageFile)) problems.push({ file: rel('lineage.json'), message: 'lineage.json is missing. It says where the lab came from and its licence. npm run new:lab writes one; copy its shape.' })
  else {
    const parsed = parseJson(fs.readFileSync(lineageFile, 'utf8'))
    const lineage = parsed.value
    if (parsed.problem) problems.push({ file: rel('lineage.json'), message: `lineage.json ${parsed.problem}. Check its commas and quotes.` })
    if (lineage !== undefined) {
      for (const why of validateLineage(lineage)) problems.push({ file: rel('lineage.json'), message: `lineage.json does not fit kit-schema's lineage: ${why}.` })
      if (Array.isArray(lineage) && lineage.length) for (const why of lineageProblems(lab, lineage)) problems.push({ file: rel('lineage.json'), message: why })
    }
  }

  // exercise.html: the <cyber-lab> made from lab.yaml, used by the code-carrying site
  const exerciseFile = path.join(dir, 'exercise.html')
  const exerciseWhy = present(exerciseFile) ? plainProblem(root, exerciseFile) : ''
  if (exerciseWhy) problems.push({ file: rel('exercise.html'), message: `exercise.html can't be read: ${exerciseWhy}.` })
  else if (!present(exerciseFile)) problems.push({ file: rel('exercise.html'), message: 'exercise.html is missing. Make it from lab.yaml: node scripts/convert-catalog.mjs' })
  else {
    const html = fs.readFileSync(exerciseFile, 'utf8')
    for (const why of exerciseTagProblems(html)) problems.push({ file: rel('exercise.html'), message: `exercise.html ${why}` })
    if (!problems.some((p) => p.file === mine.file)) {
      let made = ''
      try {
        made = labToExercise(lab)
      } catch { /* the lab.yaml problems above say why */ }
      if (made && made !== html) problems.push({ file: rel('exercise.html'), message: 'exercise.html is out of step with lab.yaml (goals, hints, title or tool). Write it again from lab.yaml: node scripts/convert-catalog.mjs' })
    }
  }

  // fixtures: sample evidence run through the checks
  const fdir = path.join(dir, 'fixtures')
  const fdirWhy = present(fdir) ? plainProblem(root, fdir, 'dir') : ''
  if (fdirWhy) problems.push({ file: rel('fixtures'), message: `fixtures can't be read: ${fdirWhy}.` })
  else if (present(fdir)) {
    for (const f of fs.readdirSync(fdir).filter((x) => x.endsWith('.json')).sort()) {
      const why = plainProblem(root, path.join(fdir, f))
      if (why) {
        problems.push({ file: rel(`fixtures/${f}`), message: `can't be read: ${why}.` })
        continue
      }
      const parsed = parseJson(fs.readFileSync(path.join(fdir, f), 'utf8'))
      if (parsed.problem) {
        problems.push({ file: rel(`fixtures/${f}`), message: `${parsed.problem}. Check its commas and quotes.` })
        continue
      }
      let data
      try {
        data = decodeFixture(parsed.value)
      } catch {
        problems.push({ file: rel(`fixtures/${f}`), message: 'is not a fixture the kit can read.' })
        continue
      }
      for (const why of await checkFixture(lab, data)) problems.push({ file: rel(`fixtures/${f}`), message: `${why}. Fix the fixture, or the goal it tests.` })
    }
  }

  // starter text new:lab left for the author, in page.html too
  if (pages[lab.id] && pages[lab.id].includes(STARTER_MARK)) (opts.strict ? problems : warnings).push({ file: rel('page.html'), message: `page.html still has starter text ("${STARTER_MARK} ..."). Write your own, in HAX or here.` })
  for (const why of starterProblems(lab)) (opts.strict ? problems : warnings).push({ file: mine.file, message: why })

  // what can't be checked offline
  if (lab.tool === 'web') {
    if (opts.online && typeof lab.tool_url === 'string') {
      const v = await checkToolOnline(lab.tool_url, { fetch: opts.fetch, lookup: opts.lookup, kitOrigin })
      for (const why of v.problems) at(`tool_url: ${why}`)
      notes.push(...v.notes)
      if (v.ok) notes.push(`tool_url: ${lab.tool_url} lets every https site show it in a frame.`)
    } else notes.push('The tool\'s headers were not checked. Run again with --online to fetch them (one request to tool_url).')
    notes.push('By hand: open the tool and use it with the keyboard only (Tab, Enter, arrow keys). Say in your pull request that it works.')
  }
  return result
}

/** Check every lab in root's catalog. */
export async function checkAll(root, opts = {}) {
  const out = []
  for (const x of readCatalog(root)) out.push(await checkLab(root, x.name, opts))
  return out
}

/** One lab's result as plain text, for the terminal. */
export function report(r) {
  const lines = []
  if (!r.problems.length) lines.push(`ok   ${r.id}${r.connection ? ` (${r.connection} lab)` : ''}: no problems`)
  else {
    lines.push(`FAIL ${r.id}: ${r.problems.length} problem${r.problems.length === 1 ? '' : 's'}`)
    const byFile = new Map()
    for (const p of r.problems) byFile.set(p.file, [...(byFile.get(p.file) || []), p.message])
    for (const [file, msgs] of byFile) {
      lines.push(`  ${file}`)
      for (const m of msgs) lines.push(`    - ${m}`)
    }
  }
  if (r.warnings.length) {
    lines.push('  Before you open a pull request:')
    for (const w of r.warnings) lines.push(`    - ${w.file}: ${w.message}`)
  }
  for (const n of r.notes) lines.push(`  note: ${n}`)
  return lines.join('\n')
}
