// What this browser keeps for a <cyber-lab>: each goal's best result
// (labs/shared/progress.js) and the learner's typed answers
// (labs/shared/work.js), on the site's own origin.
//
// Entries are kept as "cl--<lab id>", never as the bare lab id: an older
// runner lab with the same id on the same origin keeps its own entry, and
// "Clear my answers" here never clears it. Catalog lab ids have no "--".

import * as progress from '../../../labs/shared/progress.js'
import * as work from '../../../labs/shared/work.js'

export const PREFIX = 'cl--'
export const localId = (labId) => `${PREFIX}${labId}`

const own = (o, k) => (o && Object.hasOwn(o, k) ? o[k] : null)

/** This lab's progress entry, or null. */
export const loadProgress = (labId, win = globalThis) => own(progress.load(win).labs, localId(labId))

/** Record one check. `lab` is { id, title }. */
export function saveCheck(lab, check, win = globalThis) {
  return progress.save(
    progress.recordCheck(progress.load(win), { id: localId(lab.id), kind: 'skill', title: lab.title || lab.id }, check),
    win,
  )
}

/** The typed answers kept for this lab, by goal id. */
export function loadAnswers(labId, win = globalThis) {
  const w = own(work.loadAll(win), localId(labId))
  return w ? { ...w.answers } : {}
}

export function saveAnswers(labId, answers, win = globalThis) {
  const prev = own(work.loadAll(win), localId(labId)) || {}
  return work.saveLab(localId(labId), { ...prev, answers }, win)
}

/** Clear this lab's results and answers in this browser, and nothing else. */
export function clear(labId, win = globalThis) {
  const id = localId(labId)
  const rec = progress.load(win)
  delete rec.labs[id]
  progress.save(rec, win)
  const all = work.loadAll(win)
  delete all[id]
  work.saveAll(all, win)
}
