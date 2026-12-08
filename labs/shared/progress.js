// One progress record per person, across all their sites.
//
// Outcomes only (PRAW: tracking records the outcome, not the stream): each
// goal's best status, when, how it was decided, and a one-line note. Never
// keystrokes, transcripts or raw AI text. Kept in this browser (localStorage)
// by default; the person can download it to a file they keep anywhere, and
// load it again (merging, newest and best wins). The My progress page shows
// everything that is recorded.

export const PROGRESS_KEY = 'cyberkit.progress.v1'
const RANK = { not_yet: 0, partly: 1, met: 2 }

export const empty = () => ({ version: 1, labs: {} })

function storage(win) {
  try {
    return win.localStorage || null
  } catch {
    return null
  }
}
const memory = new WeakMap()

const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '')
const iso = (v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : '')

/** Keep only well-formed fields from untrusted data (a stored or loaded record). */
export function normalize(raw) {
  const out = empty()
  if (!raw || typeof raw !== 'object' || raw.version !== 1 || !raw.labs || typeof raw.labs !== 'object') return out
  for (const [id, lab] of Object.entries(raw.labs)) {
    if (!/^[a-z0-9-]{1,64}$/.test(id) || !lab || typeof lab !== 'object') continue
    const goals = {}
    for (const [gid, g] of Object.entries(lab.goals || {})) {
      // own keys only: "constructor" is not a status, and "__proto__" is not a goal id.
      // Dashes are allowed for <cyber-lab-goal goal-id="find-file">.
      if (!/^[a-z0-9_-]{1,64}$/.test(gid) || gid === '__proto__' || !g || !Object.hasOwn(RANK, g.status)) continue
      goals[gid] = { status: g.status, at: iso(g.at), how: ['answer', 'match', 'indicators', 'ai', 'self'].includes(g.how) ? g.how : 'ai', note: str(g.note, 300) }
    }
    out.labs[id] = {
      kind: lab.kind === 'mission' ? 'mission' : 'skill',
      title: str(lab.title, 120),
      started: iso(lab.started),
      updated: iso(lab.updated),
      complete: lab.complete === true,
      completedAt: iso(lab.completedAt),
      score: Number.isFinite(lab.score) ? Math.max(0, Math.min(100, Math.round(lab.score))) : 0,
      checks: Number.isFinite(lab.checks) ? Math.max(0, Math.floor(lab.checks)) : 0,
      goals,
    }
  }
  return out
}

export function load(win = globalThis) {
  const s = storage(win)
  try {
    const v = s && s.getItem(PROGRESS_KEY)
    if (v) return normalize(JSON.parse(v))
  } catch {
    // blocked or corrupt: fall back to this page's copy
  }
  return normalize(memory.get(win) || empty())
}

export function save(record, win = globalThis) {
  const r = normalize(record)
  memory.set(win, r)
  try {
    const s = storage(win)
    if (s) s.setItem(PROGRESS_KEY, JSON.stringify(r))
  } catch {
    // storage blocked or full: this page keeps it; Download my progress still works
  }
  return r
}

/**
 * Record one Check my progress. Goals keep their best status ever (a met goal
 * stays met); the lab is complete once it has been complete.
 */
export function recordCheck(record, lab, check, now = new Date()) {
  const r = normalize(record)
  const at = now.toISOString()
  const prev = r.labs[lab.id] || { kind: lab.kind, title: lab.title, started: at, goals: {}, checks: 0, complete: false, completedAt: '', score: 0 }
  const goals = { ...prev.goals }
  for (const [gid, res] of Object.entries(check.results || {})) {
    const old = goals[gid]
    if (!old || RANK[res.status] > RANK[old.status]) goals[gid] = { status: res.status, at, how: res.how, note: res.note || '' }
  }
  const complete = prev.complete || check.complete === true
  r.labs[lab.id] = {
    kind: lab.kind,
    title: lab.title,
    started: prev.started || at,
    updated: at,
    complete,
    completedAt: prev.completedAt || (complete ? at : ''),
    score: Math.max(prev.score || 0, check.score || 0),
    checks: (prev.checks || 0) + 1,
    goals,
  }
  return normalize(r)
}

/** Merge a loaded file into the current record: for each goal the better (then newer) result wins. */
export function merge(current, incoming) {
  const a = normalize(current)
  const b = normalize(incoming)
  for (const [id, lab] of Object.entries(b.labs)) {
    const mine = a.labs[id]
    if (!mine) {
      a.labs[id] = lab
      continue
    }
    const goals = { ...mine.goals }
    for (const [gid, g] of Object.entries(lab.goals)) {
      const m = goals[gid]
      if (!m || RANK[g.status] > RANK[m.status] || (RANK[g.status] === RANK[m.status] && g.at > m.at)) goals[gid] = g
    }
    a.labs[id] = {
      ...mine,
      started: [mine.started, lab.started].filter(Boolean).sort()[0] || '',
      updated: [mine.updated, lab.updated].filter(Boolean).sort().pop() || '',
      complete: mine.complete || lab.complete,
      completedAt: [mine.completedAt, lab.completedAt].filter(Boolean).sort()[0] || '',
      score: Math.max(mine.score, lab.score),
      checks: mine.checks + lab.checks,
      goals,
    }
  }
  return normalize(a)
}

/** The file the person downloads (and can load again). */
export function toFile(record) {
  return JSON.stringify({ ...normalize(record), exported: new Date().toISOString(), note: 'Cyber Kit progress. Keep this file somewhere safe; load it on My progress to carry on.' }, null, 2)
}
export function fromFile(text) {
  return normalize(JSON.parse(text))
}
