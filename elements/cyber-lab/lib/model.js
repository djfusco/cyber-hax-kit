// The exercise, read from the light DOM of <cyber-lab>.
//
// Pure functions, no Lit and no browser: they take anything with
// getAttribute, children and textContent, so the tests can feed them hostile
// markup. Authored content stays in light DOM and is never rewritten here.
//
//   <cyber-lab lab-id="linux-file-permissions" tool="https://labs.example.edu/.well-known/hax-lab.json" tool-version="1.2.0">
//     <h3 slot="title">Find the world-writable file</h3>
//     <cyber-lab-goal goal-id="find-file" match="sha256:..." match-lab="linux-file-permissions">Find the file anyone can write to.</cyber-lab-goal>
//     <cyber-lab-goal goal-id="explain" kind="judgement">Explain why it is a risk.</cyber-lab-goal>
//     <details slot="hint"><summary>Hint</summary><p>Look at find -perm.</p></details>
//   </cyber-lab>
//
// There is no data-correct anywhere. An answer goal stores only
// sha256("<lab id>:<normalized answer>") (labs/shared/hash.js), and
// match-lab says which lab id the hashes were made with. When the lab id
// changes, those hashes can never match again: the goal is "stale" until the
// author types its answers again.

import { answerHash, normalizeAnswer } from '../../../labs/shared/hash.js'
import { plainText } from '../../../labs/shared/hax-lab.js'

// 60, not 64: this browser keeps a lab's progress as "cl--<lab id>" (local.js)
export const LAB_ID = /^[a-z0-9][a-z0-9-]{0,59}$/
export const GOAL_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/
// ids that are names on every object ("constructor", "toString"...): results
// and answers are looked up by goal id, so these are refused as goal ids
const RESERVED = new Set([...Object.getOwnPropertyNames(Object.prototype), 'prototype'])
/** A goal id that can be used as a key. */
export const goalIdOk = (id) => typeof id === 'string' && GOAL_ID.test(id) && !RESERVED.has(id)
const HEX64 = /^[0-9a-f]{64}$/

export const LIMITS = Object.freeze({
  goals: 50, // goals read from one exercise
  goalText: 2000, // characters of one goal's text
  title: 200,
  prompt: 200, // the label of a goal's answer box
  hashes: 20, // accepted answers per goal
  answer: 500, // characters of a learner's typed answer (labs/shared/work.js)
})

export const KINDS = Object.freeze(['answer', 'judgement', 'none', 'stale'])

const attr = (el, name) => {
  try {
    const v = el && typeof el.getAttribute === 'function' ? el.getAttribute(name) : null
    return typeof v === 'string' ? v : ''
  } catch {
    return ''
  }
}
const kids = (el) => {
  try {
    return el && el.children ? Array.from(el.children) : []
  } catch {
    return []
  }
}
const tagOf = (el) => {
  try {
    return String((el && (el.localName || el.tagName)) || '').toLowerCase()
  } catch {
    return ''
  }
}
const textOf = (el) => {
  try {
    return el && typeof el.textContent === 'string' ? el.textContent : ''
  } catch {
    return ''
  }
}

/** Plain text on one line, control characters removed, cut to max. */
export function oneLine(s, max) {
  return plainText(String(s == null ? '' : s).slice(0, max * 4), max * 4).replace(/\s+/g, ' ').trim().slice(0, max)
}

/** The accepted answer hashes in a match attribute: "sha256:<hex> sha256:<hex>". Invalid parts are dropped. */
export function parseMatch(value) {
  const out = []
  for (const part of String(value || '').trim().split(/\s+/)) {
    if (!part) continue
    const m = /^sha256:(.+)$/i.exec(part)
    const hex = m ? m[1].toLowerCase() : ''
    if (HEX64.test(hex) && !out.includes(hex)) out.push(hex)
    if (out.length >= LIMITS.hashes) break
  }
  return out
}

export function formatMatch(hashes) {
  return [...new Set(hashes)].filter((h) => HEX64.test(h)).slice(0, LIMITS.hashes).map((h) => `sha256:${h}`).join(' ')
}

/**
 * Add one accepted answer to a match attribute value. Returns the new value.
 * Only the hash is returned: the answer itself goes nowhere.
 */
export async function addAcceptedAnswer(labId, answer, match = '') {
  if (!LAB_ID.test(String(labId || ''))) throw new Error('lab-id')
  if (!normalizeAnswer(answer)) throw new Error('empty')
  const h = await answerHash(labId, String(answer).slice(0, LIMITS.answer))
  return formatMatch([...parseMatch(match), h])
}

/** What one <cyber-lab-goal> says, read from its attributes and text. */
export function readGoal(el) {
  const id = attr(el, 'goal-id').trim()
  const hashes = parseMatch(attr(el, 'match'))
  const asked = attr(el, 'kind').trim().toLowerCase()
  const kind = hashes.length ? 'answer' : asked === 'judgement' ? 'judgement' : 'none'
  return {
    id,
    kind,
    hashes,
    matchLab: attr(el, 'match-lab').trim(),
    text: oneLine(textOf(el), LIMITS.goalText),
    prompt: oneLine(attr(el, 'prompt'), LIMITS.prompt),
    both: hashes.length > 0 && asked === 'judgement',
  }
}

/**
 * The whole exercise. Never throws. `problems` lists what an author should
 * fix (shown in edit mode): goals with a missing, bad or repeated id are left
 * out, so a learner never sees a goal that can't be recorded.
 */
export function readLab(el) {
  const problems = []
  const rawId = attr(el, 'lab-id').trim()
  const id = LAB_ID.test(rawId) ? rawId : ''
  if (!id) problems.push({ code: 'lab-id' })
  const children = kids(el)
  const titleEl = children.find((c) => attr(c, 'slot') === 'title')
  const goals = []
  const seen = new Set()
  for (const c of children) {
    if (tagOf(c) !== 'cyber-lab-goal') continue
    if (goals.length >= LIMITS.goals) {
      problems.push({ code: 'too-many' })
      break
    }
    const g = readGoal(c)
    if (!goalIdOk(g.id)) {
      problems.push({ code: 'goal-id', goal: oneLine(g.id, 64) })
      continue
    }
    if (seen.has(g.id)) {
      problems.push({ code: 'goal-repeated', goal: g.id })
      continue
    }
    seen.add(g.id)
    let kind = g.kind
    // hashes made with another lab id never match: say so, don't check them
    // (no match-lab: hashes from before it existed, or typed by hand; trusted)
    if (kind === 'answer' && id && g.matchLab && g.matchLab !== id) {
      kind = 'stale'
      problems.push({ code: 'goal-stale', goal: g.id, was: oneLine(g.matchLab, 64) })
    }
    if (kind === 'none') problems.push({ code: 'goal-unchecked', goal: g.id })
    if (g.both && kind === 'answer') problems.push({ code: 'goal-both', goal: g.id })
    goals.push({ id: g.id, kind, hashes: kind === 'stale' ? [] : g.hashes, text: g.text, prompt: g.prompt })
  }
  return {
    id,
    title: oneLine(titleEl ? textOf(titleEl) : '', LIMITS.title),
    tool: attr(el, 'tool').trim(),
    toolVersion: attr(el, 'tool-version').trim(),
    goals,
    problems,
  }
}

/**
 * The lab in the shape labs/shared/assess.js checks. Answer goals compare a
 * hash; judgement goals go to the learner's AI with the goal text as what
 * counts. Goals with nothing to check against, or stale hashes, are left out
 * (checkLab marks them itself), so they are never sent to an AI.
 */
export function toAssessLab(lab) {
  return {
    id: lab.id,
    kind: 'skill',
    title: lab.title || lab.id,
    pass_score: 100,
    goals: lab.goals
      .filter((g) => g.kind === 'answer' || g.kind === 'judgement')
      .map((g) => (g.kind === 'answer'
        ? { id: g.id, title: g.text, evidence: 'answer', answer_sha256: g.hashes }
        : { id: g.id, title: g.text, demonstration: g.text })),
  }
}
