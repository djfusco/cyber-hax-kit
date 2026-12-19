// What cyberAlfred reported, kept in this browser only, under its own key.
// Apart from the kit's own progress (labs/shared/progress.js) on purpose: a
// cyberAlfred "met" never marks a goal the kit checks by hash as answered.
// One report per lab, the one the learner added last. Everything read back is
// checked again with readResultFile, since storage is untrusted too.

import { readResultFile } from './cyberalfred.js'

export const CYBERALFRED_KEY = 'cyberkit.cyberalfred.v1'
const memory = new WeakMap()

function storage(win) {
  try {
    return win.localStorage || null
  } catch {
    return null
  }
}

/** The result file a stored report came from, as JSON text (for checking it again). */
const asFile = (r) => JSON.stringify({ haxLabResult: 1, reportedBy: 'cyberAlfred', lab: r.lab, version: r.version, date: r.date, goals: r.goals.map((g) => (g.feedback ? g : { id: g.id, result: g.result })), ...(r.feedback ? { feedback: r.feedback } : {}) })

/** Keep only reports that still pass the check, for labs in catalog. */
export function normalize(raw, catalog) {
  const out = {}
  if (!raw || typeof raw !== 'object' || raw.version !== 1 || !raw.labs || typeof raw.labs !== 'object') return out
  for (const [id, r] of Object.entries(raw.labs)) {
    if (!r || typeof r !== 'object' || r.lab !== id || !Array.isArray(r.goals)) continue
    let read
    try {
      read = readResultFile(asFile(r), catalog, { now: Date.now() + 366 * 24 * 3600 * 1000 })
    } catch {
      continue
    }
    if (!read.result) continue
    const added = typeof r.added === 'string' && !Number.isNaN(Date.parse(r.added)) ? new Date(r.added).toISOString() : ''
    out[id] = { ...read.result, added }
  }
  return out
}

export function load(catalog, win = globalThis) {
  const s = storage(win)
  try {
    const v = s && s.getItem(CYBERALFRED_KEY)
    if (v) return normalize(JSON.parse(v), catalog)
  } catch {
    // blocked or corrupt: this page's copy
  }
  return normalize(memory.get(win) || null, catalog)
}

/** Keep labs; true when the browser stored it, false when only this page has it. */
function write(labs, win) {
  const rec = { version: 1, labs }
  memory.set(win, rec)
  try {
    const s = storage(win)
    if (!s) return false
    s.setItem(CYBERALFRED_KEY, JSON.stringify(rec))
    return true
  } catch {
    return false // blocked or full: this page keeps it
  }
}

/**
 * Add a checked report (readResultFile's result), replacing the lab's earlier one.
 * @returns {{ labs: object, kept: boolean }} kept is false when the browser
 *   wouldn't store it (blocked or full), so it lasts only while this page is open
 */
export function add(result, catalog, win = globalThis, now = new Date()) {
  const labs = load(catalog, win)
  labs[result.lab] = { ...result, added: now.toISOString() }
  const kept = write(labs, win)
  return { labs: load(catalog, win), kept }
}

export function remove(labId, catalog, win = globalThis) {
  const labs = load(catalog, win)
  delete labs[labId]
  write(labs, win)
  return labs
}

export function clear(win = globalThis) {
  write({}, win)
}
