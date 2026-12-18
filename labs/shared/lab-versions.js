// A lab's versions (docs/add-your-lab.md, "Updating a lab").
//
// A lab's version goes up only for a change a learner would notice: a goal
// added or removed, an answer that changed, a hint or prompt reworded. The
// definition a site was made with stays in the Kit (catalog/<kind>/<id>/
// versions/<n>.yaml, compiled to src/data/lab-versions.js), so an old site
// keeps running what it was made with. The runner never switches by itself:
// the learner presses "Update this lab" or "Keep my version", and that choice
// is kept in this browser, never in the site.
//
// Pure, apart from the choice store at the end. Works in browsers and Node 24.

/** The highest version a lab may have (catalog-validate.js LIMITS.version). */
export const VERSION_MAX = 1000
/** A change note: one line of plain text, at most this long. */
export const CHANGE_NOTE_MAX = 280

// ---------------------------------------------------------------- the address

// The runner address carries the version as a word, `version=v2`, not a bare
// number: a number in a page would read like a lab answer to the no-answers
// scan (test/no-answers-in-pages.test.js), as layout=shared does.
const TOKEN = /^v([1-9][0-9]{0,3})$/

/** The address word for a version: 2 -> "v2". */
export function versionToken(n) {
  if (!Number.isInteger(n) || n < 1 || n > VERSION_MAX) throw new RangeError(`not a lab version: ${n}`)
  return `v${n}`
}

/**
 * The version an address asks for, from every value of its `version`
 * parameter. Exactly one well-formed value counts; none, several, or a bad
 * one (v0, v-1, v01, 2, v1e3, v99999) read as an address from a site made
 * before versions: version 1.
 * @param {string[]} values
 * @returns {{ version: number, given: boolean }}
 */
export function readVersionToken(values) {
  if (!Array.isArray(values) || values.length !== 1 || typeof values[0] !== 'string') return { version: 1, given: false }
  const m = TOKEN.exec(values[0])
  const n = m ? Number(m[1]) : 0
  return n >= 1 && n <= VERSION_MAX ? { version: n, given: true } : { version: 1, given: false }
}

// ---------------------------------------------------------------- definitions

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v)
const goalList = (def) => (isObj(def) ? (def.kind === 'mission' ? def.milestones : def.goals) : null) || []

/** A lab's newest version (its lab.yaml). */
export const newestVersion = (lab) => (isObj(lab) && Number.isInteger(lab.version) && lab.version >= 1 ? lab.version : 1)

/**
 * The definition of one version of a lab: the lab itself for its newest
 * version, else the kept copy. Null when the Kit doesn't have it.
 * @param {object} lab the newest definition (src/data/catalog.js)
 * @param {Record<string, Record<string, object>>} archive src/data/lab-versions.js
 * @param {number} n
 */
export function definitionFor(lab, archive, n) {
  if (!isObj(lab) || !Number.isInteger(n)) return null
  if (n === newestVersion(lab)) return lab
  const kept = isObj(archive) && Object.hasOwn(archive, lab.id) && isObj(archive[lab.id]) && Object.hasOwn(archive[lab.id], String(n)) ? archive[lab.id][String(n)] : null
  return isObj(kept) && kept.id === lab.id && kept.version === n ? kept : null
}

/** The change notes from after version `from` up to `to`, oldest first: [{ version, note }]. */
export function notesBetween(lab, from, to) {
  const notes = isObj(lab) && isObj(lab.changes) ? lab.changes : {}
  const out = []
  for (let v = Math.max(2, from + 1); v <= to && v <= VERSION_MAX; v++) {
    if (Object.hasOwn(notes, String(v)) && typeof notes[String(v)] === 'string') out.push({ version: v, note: notes[String(v)] })
  }
  return out
}

/** What decides a goal: how it is checked and what passes. Two goals with the same check give the same result. */
export function goalCheck(g) {
  if (!isObj(g)) return null
  const hashes = [].concat(g.answer_sha256 || []).filter((h) => typeof h === 'string').sort()
  const ind = isObj(g.indicators) ? { sha256: [].concat(g.indicators.sha256 || []).filter((h) => typeof h === 'string').sort(), min: g.indicators.min } : null
  return { evidence: g.evidence || '', hashes, indicators: ind, match: typeof g.match === 'string' ? g.match : null }
}

/**
 * Whether a learner who met a goal under `before` still meets it under
 * `after`: the same evidence, every answer accepted before still accepted
 * (more accepted forms are fine), and the same indicators and pattern.
 */
export function sameCheck(before, after) {
  const a = goalCheck(before)
  const b = goalCheck(after)
  if (!a || !b || a.evidence !== b.evidence || a.match !== b.match) return false
  if (!a.hashes.every((h) => b.hashes.includes(h))) return false
  return JSON.stringify(a.indicators) === JSON.stringify(b.indicators)
}

/** Goal ids the lab says changed (changed_goals) in the versions after `from` up to `to`. */
export function notedChanges(lab, from, to) {
  const noted = isObj(lab) && isObj(lab.changed_goals) ? lab.changed_goals : {}
  const out = new Set()
  for (let v = Math.max(2, from + 1); v <= to && v <= VERSION_MAX; v++) {
    const list = Object.hasOwn(noted, String(v)) ? noted[String(v)] : null
    if (Array.isArray(list)) for (const id of list) if (typeof id === 'string') out.add(id)
  }
  return out
}

/**
 * How the goals move from one version to another.
 *   kept     the same id and the same check: progress stays
 *   changed  the same id, but its answer or check changed (or the lab says so): progress starts again
 *   added    new in `after`
 *   removed  gone from `after`
 * `noted` is the ids the newest definition lists in changed_goals between the two.
 */
export function goalDiff(before, after, noted = new Set()) {
  const was = new Map(goalList(before).filter(isObj).map((g) => [g.id, g]))
  const now = goalList(after).filter(isObj)
  const out = { kept: [], changed: [], added: [], removed: [] }
  for (const g of now) {
    if (!was.has(g.id)) out.added.push(g.id)
    else if (noted.has(g.id) || !sameCheck(was.get(g.id), g)) out.changed.push(g.id)
    else out.kept.push(g.id)
  }
  const ids = new Set(now.map((g) => g.id))
  for (const id of was.keys()) if (!ids.has(id)) out.removed.push(id)
  return out
}

/**
 * Goals whose results can't be shared between two versions: in `running`,
 * the ids that changed or are gone in `other`. A check on `running` must
 * not record them into a record made with `other` (progress.recordCheck).
 */
export function differingGoals(running, other, noted = new Set()) {
  const d = goalDiff(running, other, noted)
  return new Set([...d.changed, ...d.removed])
}

/** The goal titles for ids, from a definition (the id when it has none). */
export const titlesOf = (def, ids) => ids.map((id) => (goalList(def).find((g) => isObj(g) && g.id === id) || { title: id }).title || id)

// ---------------------------------------------------------------- progress

/** How many earlier versions' results a lab's progress keeps. */
export const EARLIER_MAX = 20

/**
 * Move a lab's progress from one version to another. Goals kept between the
 * two keep their result; changed and removed goals' results are set aside
 * under `earlier` (with the version they were from), never deleted. The lab
 * is complete again only once the new version is.
 * @param {object} record a normalized progress record (progress.js)
 * @param {object} before the definition the progress was made with
 * @param {object} after the definition being moved to
 * @param {Set<string>} [noted] changed_goals between the two
 * @returns {{ record: object, kept: string[], cleared: string[], added: string[] }}
 */
export function carryOver(record, before, after, noted = new Set()) {
  const diff = goalDiff(before, after, noted)
  const labs = isObj(record) && isObj(record.labs) ? record.labs : {}
  const id = after && after.id
  const rec = Object.hasOwn(labs, id) ? labs[id] : null
  if (!rec) return { record, kept: diff.kept, cleared: [], added: diff.added }
  const goals = {}
  const aside = {}
  for (const [gid, g] of Object.entries(rec.goals || {})) {
    if (diff.kept.includes(gid)) goals[gid] = g
    else aside[gid] = g
  }
  const cleared = Object.keys(aside)
  const earlier = Array.isArray(rec.earlier) ? [...rec.earlier] : []
  const changes = cleared.length > 0 || diff.added.length > 0
  if (changes) earlier.push({ version: before.version || 1, goals: aside, complete: rec.complete === true, completedAt: rec.completedAt || '', score: rec.score || 0 })
  const next = {
    ...rec,
    version: after.version || 1,
    goals,
    // a new or changed goal is not met yet, so the lab is not complete yet
    complete: changes ? false : rec.complete,
    completedAt: changes ? '' : rec.completedAt,
    score: changes ? scoreOf(after, goals) : rec.score,
    earlier: earlier.slice(-EARLIER_MAX),
  }
  return { record: { ...record, labs: { ...labs, [id]: next } }, kept: diff.kept, cleared, added: diff.added }
}

/**
 * One lab's progress record (a lab entry of progress.js) brought up to
 * version `to`, with carryOver, when both definitions are known; else null
 * (the caller sets every result aside: progress.setAside).
 */
export function carryLabRecord(newest, archive, labRecord, to) {
  if (!isObj(newest) || !isObj(labRecord)) return null
  const from = Number.isInteger(labRecord.version) ? labRecord.version : 1
  const before = definitionFor(newest, archive, from)
  const after = definitionFor(newest, archive, to)
  if (!before || !after) return null
  const r = carryOver({ labs: { [newest.id]: labRecord } }, before, after, notedChanges(newest, from, to))
  return r.record.labs[newest.id]
}

// the share of the new version's goal weight that is met (assess.js scores the same way)
function scoreOf(def, goals) {
  const list = goalList(def).filter(isObj)
  const weight = (g) => (Number.isFinite(g.weight) && g.weight > 0 ? g.weight : 1)
  const total = list.reduce((s, g) => s + weight(g), 0)
  const got = list.filter((g) => goals[g.id] && goals[g.id].status === 'met').reduce((s, g) => s + weight(g), 0)
  return total ? Math.round((got / total) * 100) : 0
}

// ---------------------------------------------------------------- the learner's choice

/** Where the learner's choices are kept (this browser, the Kit's origin). */
export const CHOICE_KEY = 'cyberkit.labversions.v1'
const memory = new WeakMap()

function storage(win) {
  try {
    return win.localStorage || null
  } catch {
    return null
  }
}

const okVersion = (n) => Number.isInteger(n) && n >= 1 && n <= VERSION_MAX
const LAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** Keep only well-formed choices from untrusted data: { <lab id>: { run?: n, keep?: n } }. */
export function normalizeChoices(raw) {
  const out = Object.create(null)
  if (!isObj(raw)) return out
  for (const [id, c] of Object.entries(raw)) {
    if (!LAB.test(id) || id.length > 64 || !isObj(c)) continue
    const one = {}
    if (okVersion(c.run)) one.run = c.run
    if (okVersion(c.keep)) one.keep = c.keep
    if (Object.keys(one).length) out[id] = one
  }
  return out
}

/** Every choice in this browser. Blocked or broken storage reads as this page's copy. */
export function loadChoices(win = globalThis) {
  try {
    const s = storage(win)
    const v = s && s.getItem(CHOICE_KEY)
    if (v) return normalizeChoices(JSON.parse(v))
  } catch {
    // blocked or corrupt: fall back to this page's copy
  }
  return normalizeChoices(memory.get(win) || {})
}

/**
 * Two choices for one lab, merged: neither ever goes back. `run` (Update) is
 * the higher of the two, and so is `keep` (Keep my version), so a Keep in one
 * tab never undoes an Update made in another (decide() runs `run` first).
 */
export function mergeChoice(a = {}, b = {}) {
  const x = isObj(a) ? a : {}
  const y = isObj(b) ? b : {}
  const out = {}
  const run = Math.max(okVersion(x.run) ? x.run : 0, okVersion(y.run) ? y.run : 0)
  const keep = Math.max(okVersion(x.keep) ? x.keep : 0, okVersion(y.keep) ? y.keep : 0)
  if (run) out.run = run
  if (keep) out.keep = keep
  return out
}

/** Save one lab's choice, merged with what this browser has (mergeChoice). Returns whether the browser kept it (false: only this page has it). */
export function saveChoice(labId, choice, win = globalThis) {
  const before = loadChoices(win)
  const all = { ...before, [labId]: mergeChoice(Object.hasOwn(before, labId) ? before[labId] : {}, choice) }
  const clean = normalizeChoices(all)
  memory.set(win, clean)
  try {
    const s = storage(win)
    if (!s) return false
    s.setItem(CHOICE_KEY, JSON.stringify(clean))
    return true
  } catch {
    return false
  }
}

/**
 * Which version to run, and whether to offer the newest.
 *   asked    what the address asks for (version 1 when it says nothing)
 *   newest   the lab's newest version
 *   choice   this lab's stored choice: { run } after Update, { keep } after Keep my version
 * The address is never moved back; a choice to update moves it forward. A
 * version newer than the Kit has runs the newest it has.
 * @returns {{ run: number, offer: boolean, tooNew: boolean }}
 */
export function decide(asked, newest, choice = {}) {
  const top = okVersion(newest) ? newest : 1
  const a = okVersion(asked) ? asked : 1
  const tooNew = a > top
  let run = Math.min(a, top)
  const c = isObj(choice) ? choice : {}
  if (okVersion(c.run) && c.run <= top && c.run > run) run = c.run
  const kept = okVersion(c.keep) && c.keep >= top
  // updated: a choice made earlier (perhaps in another site) moved this address forward
  return { run, offer: run < top && !kept, tooNew, updated: run > Math.min(a, top) }
}
