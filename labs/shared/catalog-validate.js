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

// The library entry (docs/adding-a-lab.md, "The library entry"): how a lab
// connects, what a student needs, its version, author and licence. Every lab
// connects in one of three ways:
//   page     no tool: everything is native HAX
//   window   a web tool shown in the page, in a frame (tool: terminal, soc, cyberchef)
//   program  something on the student's computer: the page links to it, never frames it
export const CONNECTIONS = ['page', 'window', 'program']
const CONNECTIONS_FOR_TOOL = { terminal: ['window'], soc: ['window'], cyberchef: ['window'], none: ['page', 'program'] }
/** Licences a library lab may use (SPDX ids). No "no derivatives" licence: Kits are meant to be changed. */
export const LAB_LICENSES = Object.freeze({
  'Apache-2.0': 'https://www.apache.org/licenses/LICENSE-2.0',
  MIT: 'https://opensource.org/license/mit',
  'BSD-2-Clause': 'https://opensource.org/license/bsd-2-clause',
  'BSD-3-Clause': 'https://opensource.org/license/bsd-3-clause',
  'CC0-1.0': 'https://creativecommons.org/publicdomain/zero/1.0/',
  'CC-BY-4.0': 'https://creativecommons.org/licenses/by/4.0/',
  'CC-BY-SA-4.0': 'https://creativecommons.org/licenses/by-sa/4.0/',
  'CC-BY-NC-4.0': 'https://creativecommons.org/licenses/by-nc/4.0/',
  'CC-BY-NC-SA-4.0': 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
})
export const LIMITS = Object.freeze({ needs: 10, need: 120, author: 200, version: 1000 })
// lab-schema's plain-text rules: no control, bidi or zero-width characters, no lone surrogates
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/
const BIDI = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/
const ZERO_WIDTH = /[\u200b-\u200d\u2060\ufeff]/
const LONE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/

/** Why a value is not one line of plain text, or '' when it is. */
export function plainTextProblem(value, max) {
  if (typeof value !== 'string' || !value.trim()) return 'is empty'
  if (CONTROL.test(value)) return 'holds a control character (such as a tab or a new line)'
  if (BIDI.test(value)) return 'holds a hidden character that changes the text direction'
  if (ZERO_WIDTH.test(value)) return 'holds a hidden zero-width character'
  if (LONE.test(value)) return 'holds a broken character (half of an emoji or symbol)'
  if (value.length > max) return `is too long (${value.length} characters; keep it to ${max})`
  if (value !== value.trim()) return 'starts or ends with spaces'
  return ''
}

const shown = (v) => {
  const s = typeof v === 'string' ? `"${v}"` : JSON.stringify(v)
  return s === undefined ? String(v) : s.length > 60 ? `${s.slice(0, 57)}...` : s
}

/**
 * Check a lab's library entry: connection, needs, version, author, license.
 * Pure. Returns plain-language problems, one string each; [] when it is valid.
 * @param {object} lab one parsed lab.yaml
 * @returns {string[]}
 */
export function libraryProblems(lab) {
  const out = []
  if (!lab || typeof lab !== 'object' || Array.isArray(lab)) return ['is not a lab: lab.yaml must be a set of fields, such as id: and title:']
  const has = (k) => Object.hasOwn(lab, k) && lab[k] !== undefined && lab[k] !== null
  // connection
  if (!has('connection')) out.push('connection is missing. Say how the lab reaches its tool: page (no tool, everything is in HAX), window (a web tool shown in the page) or program (something on the student\'s computer).')
  else if (!CONNECTIONS.includes(lab.connection)) out.push(`connection ${shown(lab.connection)} is not one of page, window or program.`)
  else if (Object.hasOwn(CONNECTIONS_FOR_TOOL, lab.tool) && !CONNECTIONS_FOR_TOOL[lab.tool].includes(lab.connection)) {
    out.push(lab.tool === 'none'
      ? `connection is window, but the lab has no tool in the page (tool: none). Use page when everything is in HAX, or program when the student works in something on their own computer.`
      : `connection is ${lab.connection}, but the lab shows a web tool in the page (tool: ${lab.tool}). That makes it a window lab.`)
  }
  // needs
  if (!has('needs')) out.push('needs is missing. List what a student needs, one short line each, such as ["Wireshark, free from wireshark.org"]. Use [] when a web browser is enough.')
  else if (!Array.isArray(lab.needs)) out.push(`needs must be a list of short lines, such as ["Wireshark, free from wireshark.org"], not ${shown(lab.needs)}.`)
  else {
    if (lab.needs.length > LIMITS.needs) out.push(`needs has ${lab.needs.length} lines; keep it to ${LIMITS.needs}.`)
    lab.needs.slice(0, LIMITS.needs).forEach((n, i) => {
      if (typeof n !== 'string') out.push(`needs line ${i + 1} must be text, not ${shown(n)}.`)
      else {
        const why = plainTextProblem(n, LIMITS.need)
        if (why) out.push(`needs line ${i + 1} ${why}.`)
      }
    })
    const lower = lab.needs.filter((n) => typeof n === 'string').map((n) => n.trim().toLowerCase())
    if (new Set(lower).size !== lower.length) out.push('needs lists the same line twice.')
    if (lab.connection === 'program' && !lab.needs.length) out.push('a program lab runs on the student\'s computer, so needs must say what to install (at least one line).')
  }
  // version
  if (!has('version')) out.push('version is missing. A new lab starts at version: 1.')
  else if (!Number.isInteger(lab.version) || lab.version < 1 || lab.version > LIMITS.version) out.push(`version must be a whole number from 1 to ${LIMITS.version} (found ${shown(lab.version)}). A new lab starts at 1.`)
  // author
  if (!has('author')) out.push('author is missing. Say who wrote the lab, such as author: djfusco.')
  else {
    const why = plainTextProblem(lab.author, LIMITS.author)
    if (why) out.push(`author ${why}.`)
  }
  // license
  if (!has('license')) out.push('license is missing. Give the lab\'s licence as an SPDX id, such as license: Apache-2.0.')
  else if (typeof lab.license !== 'string' || !Object.hasOwn(LAB_LICENSES, lab.license)) {
    const nd = typeof lab.license === 'string' && /-ND\b|NoDerivatives/i.test(lab.license)
    out.push(nd
      ? `license ${shown(lab.license)} forbids changes, and a Kit is meant to be changed. Use one of: ${Object.keys(LAB_LICENSES).join(', ')}.`
      : `license ${shown(lab.license)} is not one the library takes. Use one of: ${Object.keys(LAB_LICENSES).join(', ')} (SPDX ids, spelled exactly).`)
  }
  return out
}
export const GOAL_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/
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

/** Most a lab.yaml may be, in characters. */
export const LAB_YAML_MAX = 100000

/**
 * Parse one lab.yaml as untrusted text: JSON types only (no dates, no custom
 * tags), a size cap, and one plain-language problem instead of a parser error.
 * @param {string} text
 * @param {{ load: Function, JSON_SCHEMA: object }} yaml js-yaml
 * @returns {{ lab: object|null, problem: string }}
 */
export function readLabYaml(text, yaml) {
  if (typeof text !== 'string') return { lab: null, problem: 'is not text' }
  if (text.length > LAB_YAML_MAX) return { lab: null, problem: `is too long (${text.length} characters; keep it under ${LAB_YAML_MAX})` }
  let lab
  try {
    lab = yaml.load(text, { schema: yaml.JSON_SCHEMA, json: false })
  } catch (e) {
    const line = e && e.mark && Number.isInteger(e.mark.line) ? ` near line ${e.mark.line + 1}` : ''
    return { lab: null, problem: `is not valid YAML${line}: ${String((e && e.reason) || 'it could not be read')}. Check the indentation and quotes there.` }
  }
  if (!lab || typeof lab !== 'object' || Array.isArray(lab)) return { lab: null, problem: 'must be a set of fields, such as id: and title:, not a list or a single value' }
  return { lab, problem: '' }
}

/**
 * lab.yaml's author and license must match the last entry of the lineage.json
 * beside it (kit-schema lineage: the last entry is this lab).
 * @returns {string[]}
 */
export function lineageProblems(lab, lineage) {
  const last = Array.isArray(lineage) && lineage.length ? lineage[lineage.length - 1] : null
  if (!last || typeof last !== 'object') return ['lineage.json must be a list with at least one entry']
  const out = []
  const lid = last.license && last.license.id
  const lname = last.author && last.author.name
  if (lab.license !== lid) out.push(`license in lab.yaml (${lab.license}) differs from lineage.json (${lid}). Make them the same.`)
  if (lab.author !== lname) out.push(`author in lab.yaml (${lab.author}) differs from lineage.json (${lname}). Make them the same.`)
  return out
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
    for (const problem of libraryProblems(lab)) bad(lab, problem)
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
      // lab-schema's goal ids allow - too (the Wireshark lab's goals use it)
      if (!GOAL_ID.test((g && g.id) || '')) bad(lab, `${where}: id must be lower-case letters, digits, _ and -, starting with a letter or digit`)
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
