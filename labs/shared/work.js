// The learner's in-progress work in a lab: typed answers, mission notes and
// final answers, so a long lab can be stopped and picked up again. Kept in this
// browser with the progress record, and included in Download my progress.
// (Progress itself stays outcomes only; this is the learner's own writing.)

export const WORK_KEY = 'cyberkit.work.v1'
// The most kept per field, in characters. The runner shows these limits and
// says when a field reaches one, so nothing is cut silently (PRAW 9b2e454c).
export const LIMITS = Object.freeze({ answer: 500, final: 4000, notes: 20000 })
const memory = new WeakMap()
const strMap = (o, n) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k, v]) => /^[a-z0-9_-]{1,64}$/.test(k) && typeof v === 'string').map(([k, v]) => [k, v.slice(0, n)]))

export function normalize(raw) {
  const out = {}
  if (!raw || typeof raw !== 'object') return out
  for (const [id, w] of Object.entries(raw)) {
    if (!/^[a-z0-9-]{1,64}$/.test(id) || !w || typeof w !== 'object') continue
    out[id] = { answers: strMap(w.answers, LIMITS.answer), finals: strMap(w.finals, LIMITS.final), notes: typeof w.notes === 'string' ? w.notes.slice(0, LIMITS.notes) : '', savedAt: typeof w.savedAt === 'string' ? w.savedAt.slice(0, 40) : '' }
  }
  return out
}

function store(win) {
  try {
    return win.localStorage || null
  } catch {
    return null
  }
}

export function loadAll(win = globalThis) {
  try {
    const s = store(win)
    const v = s && s.getItem(WORK_KEY)
    if (v) return normalize(JSON.parse(v))
  } catch {
    // fall back to this page's copy
  }
  return normalize(memory.get(win) || {})
}

export function saveLab(labId, work, win = globalThis) {
  const all = { ...loadAll(win), [labId]: { ...work, savedAt: new Date().toISOString() } }
  const n = normalize(all)
  memory.set(win, n)
  try {
    const s = store(win)
    if (s) s.setItem(WORK_KEY, JSON.stringify(n))
  } catch {
    // storage blocked: kept for this page only
  }
  return n[labId]
}

export function saveAll(all, win = globalThis) {
  const n = normalize(all)
  memory.set(win, n)
  try {
    const s = store(win)
    if (s) s.setItem(WORK_KEY, JSON.stringify(n))
  } catch {
    // ignore
  }
  return n
}
