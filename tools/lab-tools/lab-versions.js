// A lab's versions, checked (docs/add-your-lab.md, "Updating a lab").
//
//   catalog/<kind>/<id>/lab.yaml           the newest version, with changes: (one note per version after 1)
//   catalog/<kind>/<id>/versions/<n>.yaml  each earlier version, as it was released, never edited
//   catalog/versions.lock.json             what was released: written by npm run lock:versions
//
// The rules, each a plain-language problem:
// - version 2 and later each have a change note (changes:), and nothing else does;
// - every earlier version is kept (versions/1.yaml up to the one before), as the same lab;
// - a goal id that stays keeps its meaning: the same kind of evidence;
// - a goal whose answer or check changed is named in changed_goals for that
//   version, so the learner is told its progress starts again;
// - once released (in the lock), an earlier version can't be edited or
//   deleted, the version can't go down, and the goals and answers of the
//   released version can't change without raising it.
// Node only (it reads files and hashes them).

import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { GOAL_ID, plainTextProblem, readLabYaml } from '../../labs/shared/catalog-validate.js'
import { CHANGE_NOTE_MAX, VERSION_MAX, goalCheck, goalDiff, notedChanges, sameCheck } from '../../labs/shared/lab-versions.js'
import { plainProblem } from './plain-files.js'

export const LOCK_FILE = 'catalog/versions.lock.json'
export const VERSIONS_DIR = 'versions'
const VERSION_FILE = /^([1-9][0-9]{0,3})\.yaml$/

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v)
const goalsOf = (def) => (isObj(def) ? (def.kind === 'mission' ? def.milestones : def.goals) : null) || []
const sha = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex')

/** The goals and answers of a definition, as one hash: what may not change without a new version. */
export function goalsHash(def) {
  const goals = goalsOf(def).filter(isObj).map((g) => ({ id: g.id, ...goalCheck(g) })).sort((a, b) => (a.id < b.id ? -1 : 1))
  return sha(JSON.stringify(goals))
}

/**
 * A lab's kept versions, read as untrusted files (no links).
 * @returns {{ archive: Record<string, object>, hashes: Record<string, string>, problems: string[] }}
 */
export function readVersions(root, group, id, yaml) {
  const out = { archive: {}, hashes: {}, problems: [] }
  const rel = `catalog/${group}/${id}/${VERSIONS_DIR}`
  const dir = path.join(root, rel)
  if (!fs.lstatSync(dir, { throwIfNoEntry: false })) return out
  const why = plainProblem(root, dir, 'dir')
  if (why) {
    out.problems.push(`${rel} is a link (or not a folder): ${why}. Keep earlier versions in a plain versions/ folder.`)
    return out
  }
  for (const name of fs.readdirSync(dir).sort()) {
    if (name.startsWith('.')) continue
    const m = VERSION_FILE.exec(name)
    if (!m) {
      out.problems.push(`${rel}/${name} is not a kept version. Name each one after its version, such as versions/1.yaml.`)
      continue
    }
    const file = path.join(dir, name)
    const fileWhy = plainProblem(root, file)
    if (fileWhy) {
      out.problems.push(`${rel}/${name} can't be read: ${fileWhy}.`)
      continue
    }
    const text = fs.readFileSync(file, 'utf8')
    const got = readLabYaml(text, yaml)
    if (got.problem) {
      out.problems.push(`${rel}/${name} ${got.problem}`)
      continue
    }
    out.archive[m[1]] = got.lab
    out.hashes[m[1]] = sha(text)
  }
  return out
}

/** The committed lock, or null when there is none (a test's copy of the catalog). */
export function readLock(root) {
  const file = path.join(root, LOCK_FILE)
  if (!fs.lstatSync(file, { throwIfNoEntry: false })) return null
  const why = plainProblem(root, file)
  if (why) throw new Error(`${LOCK_FILE} can't be read: ${why}`)
  let lock
  try {
    lock = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    throw new Error(`${LOCK_FILE} is not valid JSON. Write it again: npm run lock:versions`)
  }
  if (!isObj(lock) || !isObj(lock.labs)) throw new Error(`${LOCK_FILE} has no labs. Write it again: npm run lock:versions`)
  return lock
}

/** What the lock says about a lab now: its version, its goals' hash, and each kept version's file hash. */
export function lockEntry(lab, hashes) {
  const kept = {}
  for (const n of Object.keys(hashes).map(Number).sort((a, b) => a - b)) kept[String(n)] = hashes[String(n)]
  return { version: lab.version, goals: goalsHash(lab), kept }
}

/** The whole lock for a catalog. */
export function makeLock(entries) {
  const labs = {}
  for (const id of Object.keys(entries).sort()) labs[id] = entries[id]
  return { about: 'Released lab versions. Written by npm run lock:versions and checked by npm run build:catalog. Do not edit it by hand (docs/add-your-lab.md, "Updating a lab").', labs }
}

/**
 * Every problem with a lab's versions.
 * @param {object} lab the newest definition (lab.yaml)
 * @param {{ archive: Record<string, object>, hashes: Record<string, string> }} kept readVersions
 * @param {object|null|undefined} released this lab's entry in the lock (undefined: not released yet)
 * @param {string} where the lab's folder, for messages (catalog/skills/<id>)
 * @returns {string[]}
 */
export function versionProblems(lab, kept, released, where) {
  const out = []
  if (!isObj(lab) || !Number.isInteger(lab.version) || lab.version < 1 || lab.version > VERSION_MAX) return out // libraryProblems says why
  const v = lab.version
  const archive = kept.archive || {}
  const hashes = kept.hashes || {}

  // change notes: one per version after 1, one line each
  if (lab.changes !== undefined) {
    if (!isObj(lab.changes)) out.push('changes must be a list of notes by version, such as changes: { 2: "Added a goal: name the tool." }')
    else {
      for (const [k, note] of Object.entries(lab.changes)) {
        const n = Number(k)
        if (!/^[1-9][0-9]{0,3}$/.test(k) || n < 2 || n > v) out.push(`changes has a note for version ${k}, but notes are for versions 2 to ${v} (the versions after 1, up to this one).`)
        else {
          const why = plainTextProblem(note, CHANGE_NOTE_MAX)
          if (why) out.push(`changes for version ${k} ${why}. Write one line a learner reads: what changed for them.`)
        }
      }
    }
  }
  for (let n = 2; n <= v; n++) {
    if (!isObj(lab.changes) || !Object.hasOwn(lab.changes, String(n))) out.push(`version ${n} has no change note. Add one line under changes:, such as changes: { ${n}: "Reworded the hint for the first goal." }. Learners see it before they update.`)
  }
  // changed_goals: optional, goal ids by version
  if (lab.changed_goals !== undefined && !isObj(lab.changed_goals)) out.push('changed_goals must list goal ids by version, such as changed_goals: { 2: [first_host] }')
  const noted = isObj(lab.changed_goals) ? lab.changed_goals : {}
  for (const [k, ids] of Object.entries(noted)) {
    const n = Number(k)
    if (!/^[1-9][0-9]{0,3}$/.test(k) || n < 2 || n > v) out.push(`changed_goals has version ${k}, but it can only name versions 2 to ${v}.`)
    else if (!Array.isArray(ids) || !ids.length || ids.some((g) => typeof g !== 'string' || !GOAL_ID.test(g))) out.push(`changed_goals for version ${k} must be a list of goal ids.`)
    else if (new Set(ids).size !== ids.length) out.push(`changed_goals for version ${k} names a goal twice.`)
  }

  // every earlier version is kept, as the same lab
  for (let n = 1; n < v; n++) {
    if (!Object.hasOwn(archive, String(n))) out.push(`${where}/${VERSIONS_DIR}/${n}.yaml is missing. Keep every earlier version: sites made with version ${n} still open it. Copy lab.yaml as it was at version ${n} there.`)
  }
  for (const k of Object.keys(archive)) {
    const n = Number(k)
    const def = archive[k]
    if (n >= v) {
      out.push(`${where}/${VERSIONS_DIR}/${k}.yaml is not an earlier version: lab.yaml is version ${v}. Only versions 1 to ${v - 1} are kept there.`)
      continue
    }
    if (!isObj(def) || def.id !== lab.id) out.push(`${where}/${VERSIONS_DIR}/${k}.yaml must be the same lab (id: ${lab.id}).`)
    else if (def.version !== n) out.push(`${where}/${VERSIONS_DIR}/${k}.yaml says version ${JSON.stringify(def.version)}; it must say version: ${n}.`)
    else if (def.kind !== lab.kind) out.push(`${where}/${VERSIONS_DIR}/${k}.yaml is a ${def.kind}, but lab.yaml is a ${lab.kind}. A lab keeps its kind; make a new lab instead.`)
  }

  // goals between each version and the next: ids keep their meaning, changed answers are noted
  const defs = []
  for (let n = 1; n <= v; n++) defs.push(n === v ? lab : archive[String(n)])
  for (let n = 2; n <= v; n++) {
    const before = defs[n - 2]
    const after = defs[n - 1]
    if (!isObj(before) || !isObj(after) || before.kind !== after.kind) continue
    const listed = new Set(Array.isArray(noted[String(n)]) ? noted[String(n)] : [])
    const was = new Map(goalsOf(before).filter(isObj).map((g) => [g.id, g]))
    for (const g of goalsOf(after).filter(isObj)) {
      if (!was.has(g.id)) continue
      const old = was.get(g.id)
      if ((old.evidence || '') !== (g.evidence || '')) out.push(`goal ${g.id} was checked by ${old.evidence || 'judgement'} in version ${n - 1} and by ${g.evidence || 'judgement'} in version ${n}. A goal id keeps its meaning: give the new goal a new id.`)
      else if (!sameCheck(old, g) && !listed.has(g.id)) out.push(`goal ${g.id}: its answer or check changed in version ${n}, so learners who met it may not now. Name it in changed_goals: { ${n}: [${g.id}] } (its progress starts again, and learners are told), or keep the answers it accepted.`)
    }
    for (const id of listed) if (!was.has(id) || !goalsOf(after).some((g) => isObj(g) && g.id === id)) out.push(`changed_goals for version ${n} names ${id}, which is not a goal in both version ${n - 1} and version ${n}. A new goal is new already; list only goals that stay.`)
  }

  // a goal id taken out of the lab is never used again: old progress under that id meant something else
  const gone = new Map()
  for (let n = 2; n <= v; n++) {
    const before = defs[n - 2]
    const after = defs[n - 1]
    if (!isObj(before) || !isObj(after)) continue
    const now = new Set(goalsOf(after).filter(isObj).map((g) => g.id))
    for (const g of goalsOf(before).filter(isObj)) if (!now.has(g.id) && !gone.has(g.id)) gone.set(g.id, n)
    for (const id of now) if (gone.has(id) && gone.get(id) < n) out.push(`goal ${id} was taken out in version ${gone.get(id)} and is back in version ${n}. A goal id is never used again once removed: give it a new id.`)
  }

  // once released, it stays as it was
  if (isObj(released)) {
    const rv = released.version
    if (Number.isInteger(rv) && v < rv) out.push(`version went down, from ${rv} (released) to ${v}. Sites made with version ${rv} would open an older lab. Set version: ${rv} or higher.`)
    for (const [k, h] of Object.entries(isObj(released.kept) ? released.kept : {})) {
      if (!Object.hasOwn(hashes, k)) out.push(`${where}/${VERSIONS_DIR}/${k}.yaml was released and is gone. Put it back as it was: sites made with version ${k} still open it.`)
      else if (hashes[k] !== h) out.push(`${where}/${VERSIONS_DIR}/${k}.yaml was released and has changed. A released version is never edited: put it back as it was (git checkout -- ${where}/${VERSIONS_DIR}/${k}.yaml), and make changes in lab.yaml as a new version.`)
    }
    if (Number.isInteger(rv) && v === rv && released.goals !== goalsHash(lab)) out.push(`the goals or answers of version ${v} changed, and version ${v} was released. Learners have progress on it. Raise the version to ${v + 1}: copy the released lab.yaml to ${VERSIONS_DIR}/${v}.yaml, add a change note, and name any goal whose answer changed in changed_goals.`)
    if (Number.isInteger(rv) && v > rv && Object.hasOwn(archive, String(rv)) && released.goals !== goalsHash(archive[String(rv)])) out.push(`${where}/${VERSIONS_DIR}/${rv}.yaml has different goals or answers from the released version ${rv}. Copy the lab.yaml that was released (git show HEAD:${where}/lab.yaml), not an edited one.`)
  }
  return out
}

/** Whether the lock is behind the catalog for this lab (run npm run lock:versions). */
export function lockIsBehind(lab, kept, released) {
  return JSON.stringify(released || null) !== JSON.stringify(lockEntry(lab, kept.hashes || {}))
}

/** Ids of goals between two versions, for a test or a message: kept, changed, added, removed. */
export const diffVersions = (lab, before, after) => goalDiff(before, after, notedChanges(lab, before.version || 1, after.version || 1))

/**
 * What a pull request may not change, judged against its base branch, not
 * against the lock in the pull request (which the same pull request could
 * rewrite). For every lab the base released:
 * - the lab is still there, and its version did not go down;
 * - each released earlier version (versions/<n>.yaml) is there, byte for byte;
 * - at the same version, the goals and answers are the same;
 * - at a higher version, the newly kept versions/<old>.yaml is the base's
 *   lab.yaml exactly (the released text, not an edited copy).
 * @param {object} baseLock the lock on the base branch
 * @param {(rel: string) => (string|null)} baseFile a file's text on the base branch
 * @param {Record<string, { lab: object, group: string, kept: { archive: object, hashes: Record<string,string> } }>} now this branch's labs
 * @returns {string[]}
 */
export function releasedProblems(baseLock, baseFile, now) {
  const out = []
  for (const [id, rel] of Object.entries(isObj(baseLock) && isObj(baseLock.labs) ? baseLock.labs : {})) {
    if (!isObj(rel)) continue
    const here = now[id]
    if (!here) {
      out.push(`${id}: the lab was released and is gone. Sites made with it still open it; keep it in the catalog.`)
      continue
    }
    const where = `catalog/${here.group}/${id}`
    const v = here.lab.version
    if (Number.isInteger(rel.version) && v < rel.version) out.push(`${id}: version went down, from ${rel.version} (released on the base branch) to ${v}.`)
    for (const [n, h] of Object.entries(isObj(rel.kept) ? rel.kept : {})) {
      if (!Object.hasOwn(here.kept.hashes, n)) out.push(`${where}/${VERSIONS_DIR}/${n}.yaml was released and is gone. Put it back from the base branch.`)
      else if (here.kept.hashes[n] !== h) out.push(`${where}/${VERSIONS_DIR}/${n}.yaml was released and has changed. Put it back from the base branch.`)
    }
    if (v === rel.version && goalsHash(here.lab) !== rel.goals) out.push(`${id}: the goals or answers of released version ${v} changed. Raise the version (docs/add-your-lab.md, "Updating a lab").`)
    if (Number.isInteger(rel.version) && v > rel.version) {
      const was = baseFile(`${where}/lab.yaml`)
      const n = String(rel.version)
      if (!Object.hasOwn(here.kept.hashes, n)) out.push(`${where}/${VERSIONS_DIR}/${n}.yaml is missing: keep the released version ${n}.`)
      else if (typeof was === 'string' && here.kept.hashes[n] !== sha(was)) out.push(`${where}/${VERSIONS_DIR}/${n}.yaml is not the released lab.yaml of version ${n}. Copy it exactly from the base branch: git show <base>:${where}/lab.yaml > ${where}/${VERSIONS_DIR}/${n}.yaml`)
      else if (typeof was !== 'string' && goalsHash(here.kept.archive[n]) !== rel.goals) out.push(`${where}/${VERSIONS_DIR}/${n}.yaml has different goals or answers from the released version ${n}.`)
    }
  }
  return out
}
