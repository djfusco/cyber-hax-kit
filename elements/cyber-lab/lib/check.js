// Check my progress, for one <cyber-lab>. Pure: no DOM and no network; the
// learner's AI call is passed in.
//
// 1. Answer goals: the learner's typed answer is normalized and hashed with
//    the lab id, and the hash is compared with the goal's match list.
// 2. Judgement goals: the learner's own AI judges them from the evidence
//    (labs/shared/assess.js), only when `complete` is given. A "met" must
//    quote the evidence, or it becomes "partly".
// 3. Goals with nothing to check against stay "not yet".
//
// The evidence from the tool is untrusted. It has already been cleaned by
// labs/shared/hax-lab.js (text only, size caps); here it is only ever read as
// data, and every note that comes back is plain text.

import { checkProgress, STATUSES } from '../../../labs/shared/assess.js'
import { LIMITS, toAssessLab } from './model.js'

const text = (v) => (typeof v === 'string' ? v : '')
const texts = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [])

/**
 * The evidence in the shape assess.js reads. `tool` is what the tool sent
 * (commands, queries, notes), `answers` the learner's typed answers by goal id.
 */
export function toAssessEvidence(tool, answers, goalIds) {
  const t = tool && typeof tool === 'object' ? tool : {}
  const a = {}
  const src = answers && typeof answers === 'object' ? answers : {}
  for (const id of goalIds) if (Object.hasOwn(src, id) && typeof src[id] === 'string') a[id] = src[id].slice(0, LIMITS.answer)
  return {
    commands: texts(t.commands),
    searches: texts(t.queries).map((query) => ({ query })),
    notes: text(t.notes),
    answers: a,
  }
}

/**
 * Run one check. Returns
 *   { results: { goalId: { status, how, note, noteKey } }, met, total,
 *     complete, aiUsed, aiError, aiPending, evidenceCut, personalRemoved, toolCut }
 * `noteKey` names a message the element translates; `note` is text from
 * assess.js or the AI, shown as text only.
 */
export async function checkLab(lab, { tool = null, answers = {}, complete = null } = {}) {
  const ids = lab.goals.map((g) => g.id)
  const assessLab = toAssessLab(lab)
  const ev = toAssessEvidence(tool, answers, ids)
  const typed = (id) => (Object.hasOwn(ev.answers, id) ? ev.answers[id] : '')
  const r = await checkProgress(assessLab, ev, complete)
  const results = {}
  for (const g of lab.goals) {
    if (g.kind === 'none') {
      results[g.id] = { status: 'not_yet', how: 'answer', note: '', noteKey: 'goalUnchecked' }
      continue
    }
    const got = r.results[g.id] || { status: 'not_yet', how: g.kind === 'answer' ? 'answer' : 'ai', note: '' }
    const status = STATUSES.includes(got.status) ? got.status : 'not_yet'
    const how = got.how === 'answer' ? 'answer' : 'ai'
    let noteKey = ''
    if (how === 'answer') noteKey = status === 'met' ? 'answerRight' : typed(g.id).trim() ? 'answerNotYet' : 'answerMissing'
    else if (!complete) noteKey = 'needsAi'
    else if (!r.aiUsed) noteKey = 'aiFailed'
    results[g.id] = { status, how, note: noteKey ? '' : String(got.note || '').slice(0, 300), noteKey }
  }
  const met = lab.goals.filter((g) => results[g.id].status === 'met').length
  return {
    results,
    met,
    total: lab.goals.length,
    complete: lab.goals.length > 0 && met === lab.goals.length,
    aiUsed: r.aiUsed,
    aiError: r.aiError ? String(r.aiError).slice(0, 300) : '',
    aiPending: r.pendingCount,
    evidenceCut: r.evidenceCut,
    personalRemoved: r.personalRemoved,
    toolCut: tool && Number.isFinite(tool.cut) ? Math.max(0, tool.cut) : 0,
  }
}

/** Whether the lab has goals only the AI can judge. */
export const needsAi = (lab) => lab.goals.some((g) => g.kind === 'judgement')
