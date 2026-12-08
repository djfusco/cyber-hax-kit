// Check my progress, for one <cyber-lab>. Pure: no DOM and no network; the
// learner's AI call is passed in.
//
// 1. Answer goals: the learner's typed answer is normalized and hashed with
//    the lab id, and the hash is compared with the goal's match list. No AI.
//    A goal with need="N" reads the answer as a list (commas,
//    semicolons or new lines) and is met when N different items are in the
//    match list; fewer than N but at least one is "partly" (namedCount).
//    More than namedCap(N) items is guessing, so none are checked.
// 1b. Command goals: met when one of the commands the tool sent matches the
//    goal's pattern (lib/pattern.js, linear time). The learner's typed text
//    is never tested. No tool evidence: not yet.
// 2. Judgement goals: the learner's own AI judges them (labs/shared/assess.js),
//    only when `complete` is given. The AI is sent only what the tool sent
//    (commands, queries, notes), never the learner's typed answers.
//    A "met" must quote at least QUOTE_MIN of that, found in one command,
//    query or the notes, or it becomes "partly" (groundIn).
// 3. Goals with nothing to check against, or with stale hashes, stay "not yet".
//
// The evidence from the tool is untrusted. It has already been cleaned by
// labs/shared/hax-lab.js (text only, size caps); here it is only ever read as
// data, and every note that comes back is plain text. A tool, or text the
// learner pasted into it, can still steer the AI: grounding only makes a
// "met" point at real text. Outcomes are claims, not proof.

import { checkProgress, redactPersonal, STATUSES } from '../../../labs/shared/assess.js'
import { normalizeAnswer, sha256hex, tokens } from '../../../labs/shared/hash.js'
import { LIMITS, toAssessLab } from './model.js'
import { anyCommandMatches } from './pattern.js'

/** The most items, and candidate strings, read from one any-N answer. */
export const NAMED_LIMITS = Object.freeze({ items: 40, candidates: 200 })

/**
 * The most answers a learner may give at once for a goal that needs `need`.
 * More than this is guessing: nothing is checked, and the learner is asked
 * for their best `need`.
 */
export const namedCap = (need) => Math.max(need * 3, need + 2)

/**
 * How many different accepted answers a typed list names: the answer is
 * split on commas, semicolons and new lines, and each item counts as itself
 * (normalized) or as any token in it (an address, a name in a sentence), the
 * way the old mission indicators were read. Each item counts for one accepted
 * answer at most, so a pile of guesses in one item is still one answer.
 * More items than namedCap(need): { found: 0, tooMany: true }, none checked.
 * Never sent anywhere.
 */
export async function namedCount(labId, typed, hashes, need = 1) {
  const wanted = new Set(hashes)
  const found = new Set()
  const seen = new Set()
  const items = String(typed == null ? '' : typed).slice(0, LIMITS.answer).split(/[,;\n]+/).filter((x) => x.trim())
  if (items.length > namedCap(need)) return { found: 0, tooMany: true }
  for (const item of items.slice(0, NAMED_LIMITS.items)) {
    for (const c of [normalizeAnswer(item), ...tokens(item)]) {
      if (!c || seen.has(c)) continue
      if (seen.size >= NAMED_LIMITS.candidates) return { found: found.size, tooMany: false }
      seen.add(c)
      const h = await sha256hex(`${labId}:${c}`)
      if (wanted.has(h) && !found.has(h)) {
        found.add(h)
        break // one accepted answer per item
      }
    }
  }
  return { found: found.size, tooMany: false }
}

const text = (v) => (typeof v === 'string' ? v : '')
const texts = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [])

/** The shortest quote that can make an AI "met". */
export const QUOTE_MIN = Object.freeze({ chars: 12, words: 3 })

/** What the tool sent, in the shape assess.js reads. No typed answers. */
export function toolEvidence(tool) {
  const t = tool && typeof tool === 'object' ? tool : {}
  return { commands: texts(t.commands), searches: texts(t.queries).map((query) => ({ query })), notes: text(t.notes) }
}

/** The learner's typed answers for these goals, in the shape assess.js reads. */
export function answerEvidence(answers, goalIds) {
  const a = {}
  const src = answers && typeof answers === 'object' ? answers : {}
  for (const id of goalIds) if (Object.hasOwn(src, id) && typeof src[id] === 'string') a[id] = src[id].slice(0, LIMITS.answer)
  return { answers: a }
}

const squash = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim()

/**
 * The grounding test for an AI "met": the quote is at least QUOTE_MIN long
 * and is found inside one of the tool's commands, queries or its notes (as
 * sent, or as the AI saw it with personal details removed). The "$ " and
 * "search: " labels the AI was shown are allowed in front.
 */
export function groundIn(tool) {
  const ev = toolEvidence(tool)
  const items = []
  for (const s of [...ev.commands, ...ev.searches.map((q) => q.query), ev.notes]) {
    if (!s) continue
    items.push(squash(s), squash(redactPersonal(s).text))
  }
  return (quote) => {
    const q = squash(quote).replace(/^(?:\$ |search: )/, '')
    if (q.length < QUOTE_MIN.chars || q.split(' ').length < QUOTE_MIN.words) return false
    return items.some((i) => i.includes(q))
  }
}

const get = (o, id) => (o && Object.hasOwn(o, id) ? o[id] : null)

/**
 * Run one check. Returns
 *   { results: { goalId: { status, how, note, noteKey } }, met, total,
 *     complete, aiUsed, aiError, aiPending, evidenceCut, personalRemoved, toolCut }
 * `noteKey` names a message the element translates; `note` is text from
 * assess.js or the AI, shown as text only.
 */
export async function checkLab(lab, { tool = null, answers = {}, complete = null } = {}) {
  const assessLab = toAssessLab(lab)
  const answerGoals = assessLab.goals.filter((g) => g.evidence === 'answer')
  const judged = assessLab.goals.filter((g) => g.evidence !== 'answer')
  const typedIds = lab.goals.filter((g) => g.kind === 'answer').map((g) => g.id)
  const typedEv = answerEvidence(answers, typedIds)
  const typed = (id) => get(typedEv.answers, id) || ''
  const commands = toolEvidence(tool).commands
  // two checks, so the AI never sees a typed answer
  const a = await checkProgress({ ...assessLab, goals: answerGoals }, typedEv, null)
  const j = judged.length
    ? await checkProgress({ ...assessLab, goals: judged }, toolEvidence(tool), complete, { ground: groundIn(tool) })
    : { results: {}, aiUsed: false, aiError: '', pendingCount: 0, evidenceCut: 0, personalRemoved: 0 }
  const results = {}
  for (const g of lab.goals) {
    if (g.kind === 'none' || g.kind === 'stale') {
      results[g.id] = { status: 'not_yet', how: 'answer', note: '', noteKey: g.kind === 'stale' ? 'goalStale' : 'goalUnchecked' }
      continue
    }
    if (g.kind === 'command') {
      const seen = anyCommandMatches(g.pattern, commands)
      results[g.id] = { status: seen ? 'met' : 'not_yet', how: 'match', note: '', noteKey: seen ? 'commandSeen' : tool ? 'commandNotYet' : 'commandNoTool' }
      continue
    }
    if (g.kind === 'answer' && g.named) {
      const text = typed(g.id)
      const { found, tooMany } = text.trim() ? await namedCount(lab.id, text, g.hashes, g.need) : { found: 0, tooMany: false }
      const status = found >= g.need ? 'met' : found > 0 ? 'partly' : 'not_yet'
      results[g.id] = {
        status,
        how: 'answer',
        note: '',
        noteKey: tooMany ? 'namedTooMany' : status === 'met' ? 'namedAll' : status === 'partly' ? 'namedSome' : text.trim() ? 'namedNone' : 'answerMissing',
        noteValues: { found, need: g.need },
      }
      continue
    }
    const got = get(g.kind === 'answer' ? a.results : j.results, g.id) || { status: 'not_yet', how: g.kind === 'answer' ? 'answer' : 'ai', note: '' }
    const status = STATUSES.includes(got.status) ? got.status : 'not_yet'
    const how = got.how === 'answer' ? 'answer' : 'ai'
    let noteKey = ''
    if (how === 'answer') noteKey = status === 'met' ? 'answerRight' : typed(g.id).trim() ? 'answerNotYet' : 'answerMissing'
    else if (!complete) noteKey = 'needsAi'
    else if (!j.aiUsed) noteKey = 'aiFailed'
    results[g.id] = { status, how, note: noteKey ? '' : String(got.note || '').slice(0, 300), noteKey }
  }
  const met = lab.goals.filter((g) => results[g.id].status === 'met').length
  return {
    results,
    met,
    total: lab.goals.length,
    complete: lab.goals.length > 0 && met === lab.goals.length,
    aiUsed: j.aiUsed,
    aiError: j.aiError ? String(j.aiError).slice(0, 300) : '',
    aiPending: j.pendingCount,
    evidenceCut: j.evidenceCut,
    personalRemoved: j.personalRemoved,
    toolCut: tool && Number.isFinite(tool.cut) ? Math.max(0, tool.cut) : 0,
  }
}

/** Whether the lab has goals only the AI can judge. */
export const needsAi = (lab) => lab.goals.some((g) => g.kind === 'judgement')
