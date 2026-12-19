// One-time conversion of a catalog lab.yaml into <cyber-lab> HTML
// (redesign phase 4; authoring is HAX-only after this, Dave 2026-12-08).
// scripts/convert-catalog.mjs runs it and commits catalog/**/exercise.html.
// Pure: data in, HTML out, no DOM and no network.
//
// How each lab.yaml goal becomes a <cyber-lab-goal>:
//   evidence: answer + answer_sha256   accepted answers (match), its prompt
//   indicators: { min, sha256 }        "any N of these": match plus need=min,
//                                       prompted by the mission's final
//                                       question with the same id, if any
//   match: <regex>                      kind="command" pattern=<regex>
//   anything else                       kind="judgement", with its
//                                       demonstration (and the lab's
//                                       acceptable methods and what does not
//                                       count) as the hidden rubric
// The hashes are copied as they are: lab.yaml and <cyber-lab> both hash
// sha256("<lab id>:<normalized answer>"), and the lab id stays the same, so
// match-lab is the lab's id. No answer is ever written in the clear.
// Weights and pass_score are dropped: <cyber-lab> counts goals met.

import { esc } from './html.js'
import { KIT } from './data/facts.js'

/** Where the tools are, until the HAX team hosts the default lab origin on its own registrable domain (haxtheweb/issues#3494; name to follow). */
export const DEFAULT_LAB_ORIGIN = new URL(KIT.defaultUrl).origin

/**
 * A lab's tool address, relative to the lab origin. The SOC console speaks
 * the hax-lab protocol and is listed in the lab supplier file; the terminal
 * and CyberChef are plain embeds until phase 5 lists them and makes them
 * speak the protocol.
 */
export const TOOL_PATHS = Object.freeze({
  soc: '/.well-known/lab-supplier.json',
  terminal: `/${KIT.labs.linux}`,
  cyberchef: `/${KIT.labs.cyberchef}`,
  web: '',
  none: '',
})

/**
 * The tool's lab id in the supplier file's list. Only tools listed there
 * have one. A page stores it as <machineName>#<id> (toolRef).
 */
export const TOOL_LABS = Object.freeze({ soc: 'soc' })

/** The lab reference a page stores for a tool on a lab origin: <machineName>#<id>, or ''. */
export function toolRef(lab, labOrigin = DEFAULT_LAB_ORIGIN) {
  if (!Object.hasOwn(TOOL_LABS, lab.tool)) return ''
  return `${new URL(labOrigin).hostname}#${TOOL_LABS[lab.tool]}`
}

/** Which tools can send what the goals need: commands and notes need the protocol. */
export const TOOL_SENDS_EVIDENCE = Object.freeze({ soc: true, terminal: false, cyberchef: false, web: false, none: false })

const goalsOf = (lab) => (lab.kind === 'mission' ? lab.milestones : lab.goals) || []
const attrs = (o) => Object.entries(o).filter(([, v]) => v !== '' && v != null).map(([k, v]) => ` ${k}="${esc(v)}"`).join('')
const line = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim()

/**
 * The tool address for a lab, on a lab origin (https, or http on loopback).
 * A web tool on its own site (tool: web) is its tool_url, as it is: a plain
 * embed (lab-schema Tier 0), never moved to the Kit's origin.
 */
export function toolAddress(lab, labOrigin = DEFAULT_LAB_ORIGIN) {
  if (lab.tool === 'web') return typeof lab.tool_url === 'string' ? lab.tool_url : ''
  const p = TOOL_PATHS[lab.tool] || ''
  if (!p) return ''
  const origin = new URL(labOrigin).origin
  return `${origin}${p}`
}

/** The hidden rubric for a judgement goal: what counts, from lab.yaml. */
export function rubricFor(lab, goal) {
  const parts = [line(goal.demonstration)]
  if (lab.acceptable_methods && lab.acceptable_methods.length) parts.push(`Acceptable: ${lab.acceptable_methods.map(line).join(' ')}`)
  if (lab.prohibited_behaviors && lab.prohibited_behaviors.length) parts.push(`Does not count: ${lab.prohibited_behaviors.map(line).join(' ')}`)
  return parts.filter(Boolean).join(' ')
}

/** One lab.yaml goal as the attributes of a <cyber-lab-goal>. */
export function goalAttributes(lab, goal) {
  const base = { 'goal-id': goal.id }
  if (goal.evidence === 'answer' && goal.answer_sha256) {
    return { ...base, match: [].concat(goal.answer_sha256).map((h) => `sha256:${h}`).join(' '), 'match-lab': lab.id, prompt: line(goal.prompt) }
  }
  if (goal.indicators && Array.isArray(goal.indicators.sha256)) {
    const final = (lab.final_questions || []).find((q) => q.id === goal.id)
    return {
      ...base,
      match: goal.indicators.sha256.map((h) => `sha256:${h}`).join(' '),
      'match-lab': lab.id,
      need: String(goal.indicators.min || 1),
      prompt: line(final ? final.prompt : goal.title),
    }
  }
  if (goal.match) return { ...base, kind: 'command', pattern: goal.match }
  return { ...base, kind: 'judgement', rubric: rubricFor(lab, goal) }
}

/** A lab.yaml lab as <cyber-lab> HTML. */
export function labToExercise(lab, { labOrigin = DEFAULT_LAB_ORIGIN } = {}) {
  const goals = goalsOf(lab)
  const titleOf = (id) => (goals.find((g) => g.id === id) || { title: id }).title
  const tool = toolAddress(lab, labOrigin)
  const out = [`<cyber-lab${attrs({ 'lab-id': lab.id, tool, 'tool-lab': tool ? toolRef(lab, labOrigin) : '' })}>`]
  out.push(`  <h3 slot="title">${esc(line(lab.title))}</h3>`)
  for (const g of goals) out.push(`  <cyber-lab-goal${attrs(goalAttributes(lab, g))}>${esc(line(g.title))}</cyber-lab-goal>`)
  for (const hint of lab.hints || []) out.push(`  <details slot="hint"><summary>Hint: ${esc(line(titleOf(hint.goal)))}</summary><p>${esc(line(hint.text))}</p></details>`)
  out.push('</cyber-lab>')
  return `${out.join('\n')}\n`
}
