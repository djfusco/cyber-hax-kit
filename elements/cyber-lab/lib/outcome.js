// The outcome of one Check my progress, as one xAPI 1.0.3 statement (PRAW
// 2e0e8483, 6150b048), and how a saved result is put back.
//
// One statement per check, never a stream. The interaction is a choice over
// the lab's goals: result.response lists the ids of the goals met, and the
// correct response is every goal. Goal ids are the author's own goal-id
// attributes, so reordering or rewording goals keeps the record comparable.
// The statement carries ids, counts and the goal texts the author wrote,
// never the learner's commands, answers or notes.
//
// Outcomes are claims, not proof: the check runs in the learner's browser.
// They are for practice and feedback.

import { buildStatement, choiceResponse, XAPI_EXTENSIONS, XAPI_ITEM_DELIMITER } from '@haxtheweb/user-action/lib/xapi.js'
import { goalIdOk } from './model.js'

export const TAG = 'cyber-lab'

/** What this element records (read by HAX's xAPI vocabulary generator). */
export const XAPI_VOCABULARY = Object.freeze({
  tag: TAG,
  event: 'user-engagement',
  verbs: ['answered'],
  objectType: 'http://adlnet.gov/expapi/activities/cmi.interaction',
  interactionType: 'choice',
  result: ['success', 'completion', 'response', 'score'],
  countsTowardCompletion: true,
  done: 'every goal of the lab is met at one check',
})

/**
 * The statement for one check. `objectId` is the activity id
 * (activityId(element, labId) in the element).
 */
export function outcomeStatement({ objectId, lab, check, timestamp }) {
  const metIds = lab.goals.filter((g) => Object.hasOwn(check.results, g.id) && check.results[g.id].status === 'met').map((g) => g.id)
  return buildStatement({
    verb: 'answered',
    object: {
      id: objectId,
      name: (lab.title || lab.id).slice(0, 120),
      interactionType: 'choice',
      choices: lab.goals.map((g) => ({ id: g.id, description: (g.text || g.id).slice(0, 200) })),
      correctResponsesPattern: [choiceResponse(lab.goals.map((g) => g.id))],
    },
    result: {
      success: check.complete,
      completion: check.complete,
      response: choiceResponse(metIds),
      score: { raw: metIds.length, min: 0, max: lab.goals.length },
    },
    context: { extensions: { [XAPI_EXTENSIONS.element]: TAG } },
    ...(timestamp ? { timestamp } : {}),
  })
}

/** The user-engagement detail HAX listeners read. */
export function engagementDetail(lab, check, statement) {
  return {
    activityDisplay: 'answered',
    objectName: (lab.title || lab.id).slice(0, 120),
    objectId: lab.id,
    resultSuccess: check.complete,
    resultCompletion: check.complete,
    resultScore: lab.goals.length ? check.met / lab.goals.length : 0,
    statement,
  }
}

/** Goal ids met in a saved response ("a[,]b"), keeping only goals the lab still has. */
export function metFromResponse(response, lab) {
  if (typeof response !== 'string' || !response) return []
  const known = new Set(lab.goals.map((g) => g.id))
  return [...new Set(response.split(XAPI_ITEM_DELIMITER))].filter((id) => goalIdOk(id) && known.has(id))
}

const RANK = { not_yet: 0, partly: 1, met: 2 }

/**
 * Put saved results back: from the learner record (a HAX listener's answer
 * to learner-progress-request: { response, done }) and from this browser's
 * progress (labs/shared/progress.js, one lab's entry). The better status
 * wins. Ids the lab no longer has are ignored.
 * Returns { results: { goalId: { status, how, note } }, done }.
 */
export function restoreResults(lab, { record = null, local = null } = {}) {
  const results = {}
  const known = new Set(lab.goals.map((g) => g.id))
  const put = (id, r) => {
    if (!known.has(id) || !r || !Object.hasOwn(RANK, r.status)) return
    const old = Object.hasOwn(results, id) ? results[id] : null
    if (!old || RANK[r.status] > RANK[old.status]) results[id] = { status: r.status, how: r.how === 'answer' || r.how === 'match' ? r.how : 'ai', note: typeof r.note === 'string' ? r.note.slice(0, 300) : '' }
  }
  if (local && local.goals && typeof local.goals === 'object') for (const id of Object.keys(local.goals)) put(id, local.goals[id])
  const rec = record && typeof record === 'object' ? record : null
  if (rec) for (const id of metFromResponse(rec.response, lab)) put(id, { status: 'met', how: { answer: 'answer', command: 'match' }[lab.goals.find((g) => g.id === id).kind] || 'ai' })
  const allMet = lab.goals.length > 0 && lab.goals.every((g) => Object.hasOwn(results, g.id) && results[g.id].status === 'met')
  return { results, done: allMet || !!(rec && rec.done === true) }
}
