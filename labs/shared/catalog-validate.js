// Validate catalog labs (docs/learning-model.md). Pure: takes parsed lab
// objects, returns problems. Used by scripts/build-catalog.mjs and the tests.

import { matchedHashes } from './hash.js'
import { decideDeterministic, goalsOf } from './assess.js'

export const TOOLS = ['terminal', 'soc', 'cyberchef', 'none']
export const AI_PARTS = ['terminal', 'soc']
export const LEVELS = ['beginner', 'intermediate', 'advanced']
export const EVIDENCE = ['terminal', 'soc', 'answer']
export const KITS = ['cyber-kit-generator', 'cybersecurity-lab-kit']
const HEX = /^[0-9a-f]{64}$/
const FORBIDDEN_KEYS = ['answer', 'answers', 'truth', 'solution', 'solutions', 'ground_truth', 'expected_answer']

const isStr = (v) => typeof v === 'string' && v.trim().length > 0
const isObj = (v) => !!v && typeof v === 'object'
const list = (v) => (Array.isArray(v) ? v : [])

function walkKeys(obj, path, out) {
  if (!obj || typeof obj !== 'object') return
  for (const [k, v] of Object.entries(obj)) {
    if (FORBIDDEN_KEYS.includes(k)) out.push(`${path}${k}`)
    walkKeys(v, `${path}${k}.`, out)
  }
}

/**
 * @param {object[]} labs parsed lab.yaml objects
 * @param {{ builtinPages: string[], datasets: string[] }} known
 * @returns {Promise<Array<{ lab: string, problem: string }>>}
 */
export async function validateCatalog(labs, known) {
  const problems = []
  const bad = (lab, problem) => problems.push({ lab: (lab && lab.id) || '?', problem })
  const ids = new Set()
  for (const lab of labs) {
    if (!lab || typeof lab !== 'object') {
      bad(lab, 'not a lab object')
      continue
    }
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(lab.id || '')) bad(lab, 'id must be lower-case letters, digits and dashes')
    if (ids.has(lab.id)) bad(lab, 'duplicate id')
    ids.add(lab.id)
    if (!['skill', 'mission'].includes(lab.kind)) bad(lab, 'kind must be skill or mission')
    for (const f of ['title', 'summary', 'instructions']) if (!isStr(lab[f])) bad(lab, `${f} is required`)
    if (!LEVELS.includes(lab.level)) bad(lab, `level must be one of ${LEVELS.join(', ')}`)
    if (!Number.isInteger(lab.minutes) || lab.minutes < 1) bad(lab, 'minutes must be a whole number of minutes')
    if (!TOOLS.includes(lab.tool)) bad(lab, `tool must be one of ${TOOLS.join(', ')}`)
    if (!(lab.pages === 'generated' || (typeof lab.pages === 'string' && lab.pages.startsWith('builtin:') && known.builtinPages.includes(lab.pages.slice(8))))) bad(lab, 'pages must be "generated" or builtin:<known page set>')
    // kits: which Kits offer the lab (src/kit.js CATALOG_KITS); missing means every Kit
    if (lab.kits !== undefined && (!Array.isArray(lab.kits) || !lab.kits.length || lab.kits.some((k) => !KITS.includes(k)))) bad(lab, `kits must be a list of ${KITS.join(', ')}`)
    const forbidden = []
    walkKeys(lab, '', forbidden)
    if (forbidden.length) bad(lab, `plain answers are not allowed (found ${forbidden.join(', ')}); store answer_sha256 instead`)

    const given = goalsOf(lab)
    if (!Array.isArray(given) || !given.length) bad(lab, lab.kind === 'mission' ? 'a mission needs milestones' : 'a skill needs goals')
    if (list(given).some((g) => !isObj(g))) bad(lab, 'every goal must be an object')
    const goals = list(given).filter(isObj)
    const gids = new Set()
    let needsAi = false
    for (const g of goals) {
      const where = `goal ${g && g.id}`
      if (!/^[a-z0-9_]{1,64}$/.test((g && g.id) || '')) bad(lab, `${where}: id must be lower-case letters, digits and _`)
      if (gids.has(g.id)) bad(lab, `${where}: duplicate goal id`)
      gids.add(g.id)
      if (!isStr(g.title)) bad(lab, `${where}: title is required`)
      if (lab.kind === 'skill') {
        if (!EVIDENCE.includes(g.evidence)) bad(lab, `${where}: evidence must be one of ${EVIDENCE.join(', ')}`)
        if (!(Number.isFinite(g.weight) && g.weight > 0)) bad(lab, `${where}: weight must be a positive number`)
      }
      if (g.evidence === 'answer') {
        if (!isStr(g.prompt)) bad(lab, `${where}: an answer goal needs a prompt`)
        const hashes = [].concat(g.answer_sha256 || [])
        if (!hashes.length || !hashes.every((h) => HEX.test(h))) bad(lab, `${where}: answer_sha256 must be sha256 hex (node scripts/hash-answer.mjs)`)
      } else {
        if (!isStr(g.demonstration)) bad(lab, `${where}: demonstration (what counts as evidence) is required`)
        if (!g.indicators) needsAi = true
      }
      if (g.match !== undefined) {
        try {
          new RegExp(g.match, 'i') // eslint-disable-line no-new
        } catch {
          bad(lab, `${where}: match is not a valid regular expression`)
        }
      }
      if (g.indicators !== undefined) {
        const ind = g.indicators
        if (!ind || !Array.isArray(ind.sha256) || !ind.sha256.every((h) => HEX.test(h))) bad(lab, `${where}: indicators.sha256 must be a list of sha256 hex`)
        else if (!Number.isInteger(ind.min) || ind.min < 1 || ind.min > ind.sha256.length) bad(lab, `${where}: indicators.min must be between 1 and the number of hashes`)
      }
    }
    if (needsAi && !AI_PARTS.includes(lab.ai_part)) bad(lab, `some goals need AI to assess, so ai_part must be one of ${AI_PARTS.join(', ')}`)
    if (lab.kind === 'skill' && !(Number.isFinite(lab.pass_score) && lab.pass_score > 0 && lab.pass_score <= 100)) bad(lab, 'pass_score must be between 1 and 100')
    if (lab.kind === 'mission') {
      if (!isStr(lab.briefing)) bad(lab, 'a mission needs a briefing')
      if (lab.tool === 'soc' && !known.datasets.includes(lab.dataset)) bad(lab, `dataset must be one of ${known.datasets.join(', ')}`)
      if (!Array.isArray(lab.final_questions) || !lab.final_questions.length || !lab.final_questions.every((q) => isObj(q) && /^[a-z0-9_]+$/.test(q.id || '') && isStr(q.prompt))) bad(lab, 'a mission needs final_questions, each with an id and a prompt')
    }
    if (lab.hints !== undefined && !Array.isArray(lab.hints)) bad(lab, 'hints must be a list')
    const hints = list(lab.hints)
    for (const h of hints) {
      if (!isObj(h)) {
        bad(lab, 'every hint must be an object')
        continue
      }
      if (!gids.has(h.goal)) bad(lab, `hint for unknown goal ${h.goal}`)
      if (!isStr(h.text)) bad(lab, `hint for ${h.goal} has no text`)
    }
    // no hint, prompt or instruction may give an answer away
    const hashes = goals.flatMap((g) => [].concat(g.answer_sha256 || [], (g.indicators && g.indicators.sha256) || []))
    if (hashes.length) {
      const texts = [lab.instructions, lab.summary, ...hints.filter(isObj).map((h) => h.text), ...goals.map((g) => `${g.title} ${g.prompt || ''}`)]
      const leaked = await matchedHashes(lab.id, texts.join('\n'), hashes)
      if (leaked.length) bad(lab, `an answer appears in the lab's own text (hints, prompts, titles or instructions): ${leaked.length} leak(s)`)
    }
  }
  for (const lab of labs) {
    if (!isObj(lab)) continue
    if (lab.builds_on !== undefined && !Array.isArray(lab.builds_on)) bad(lab, 'builds_on must be a list')
    for (const dep of list(lab.builds_on)) {
      const d = labs.find((x) => isObj(x) && x.id === dep)
      if (!d) bad(lab, `builds_on: no lab ${dep}`)
      else if (d.kind !== 'skill') bad(lab, `builds_on: ${dep} is not a skill`)
    }
  }
  return problems
}

/**
 * Run a lab's fixtures through the deterministic checks.
 * fixture: { evidence: {...}, expect: { met: [ids], not_met: [ids] } }
 */
export async function checkFixture(lab, fixture) {
  const { decided } = await decideDeterministic(lab, fixture.evidence || {})
  const problems = []
  for (const id of (fixture.expect && fixture.expect.met) || []) if ((decided[id] || {}).status !== 'met') problems.push(`expected ${id} met, got ${(decided[id] || {}).status || 'left for AI'}`)
  for (const id of (fixture.expect && fixture.expect.not_met) || []) if ((decided[id] || {}).status === 'met') problems.push(`expected ${id} not met, but it was`)
  return problems
}
