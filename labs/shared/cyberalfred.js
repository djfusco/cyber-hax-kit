// cyberAlfred: an optional practice companion for program labs. It runs on
// the student's own computer. Every lab works without it.
//
// Three things meet here (docs/result-file.md):
// - the public exercise file the kit serves for a lab that declares
//   companion: cyberalfred (catalog/<group>/<id>/cyberalfred.yaml, served at
//   labs/programs/<id>/cyberalfred.yaml), and what it may hold;
// - the "Start in cyberAlfred" link, the one plain http address a lab page may
//   carry: http://127.0.0.1:8080/start?lab=<encoded https address of that file>;
// - the result file cyberAlfred saves, which My progress loads as untrusted
//   input (readResultFile).
// Pure: no DOM, no storage. Works in browsers and Node 24.

import { plainTextProblem } from './catalog-validate.js'
import { isLocalHost } from '../../vendor/lab-schema/rules.mjs'

export const COMPANION = 'cyberalfred'
export const COMPANIONS = Object.freeze([COMPANION])
export const EXERCISE_FILE = 'cyberalfred.yaml'
/** Where the kit serves a lab's exercise file, under cyberAlfred's allowed path prefix (/labs/). */
export const exercisePath = (id) => `labs/programs/${id}/${EXERCISE_FILE}`
export const START_ORIGIN = 'http://127.0.0.1:8080'
export const START_URL = `${START_ORIGIN}/start`
/** The most an exercise file may be, in bytes (cyberAlfred's HAX_LAB_MAX_BYTES default). */
export const EXERCISE_MAX_BYTES = 65536
/** Where the kit is published by default (catalog-validate DEFAULT_KIT_ORIGIN, src/data/facts.js KIT). */
export const DEFAULT_EXERCISE_ORIGIN = 'https://cyber-hax-kit.vercel.app'

/** The kit origin a start link may point at: kitOrigin when it is a bare https origin, else the default. */
export function exerciseOrigin(kitOrigin) {
  try {
    const u = new URL(String(kitOrigin || ''))
    if (u.protocol === 'https:' && u.origin === String(kitOrigin).replace(/\/$/, '')) return u.origin
  } catch { /* the default */ }
  return DEFAULT_EXERCISE_ORIGIN
}

const PATH_RE = /^\/labs\/programs\/([a-z0-9]+(?:-[a-z0-9]+)*)\/cyberalfred\.yaml$/
const LOCAL = /^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.|\[|.*\.local$|.*\.localhost$)/i

/**
 * The https address of a lab's exercise file on this Kit, or '' when the Kit
 * is not on https (cyberAlfred fetches https only, so a local Kit gets no link).
 */
export function exerciseUrl(kitBase, id) {
  let u
  try {
    u = new URL(exercisePath(id), kitBase)
  } catch {
    return ''
  }
  if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash || LOCAL.test(u.hostname)) return ''
  return exerciseAddressProblem(u.href, id, u.origin) ? '' : u.href
}

/**
 * Why a value is not the https address of lab id's exercise file on the kit
 * at kitOrigin, or ''. Without kitOrigin, any public host, on the default port.
 */
export function exerciseAddressProblem(value, id, kitOrigin) {
  if (typeof value !== 'string' || !value || value.length > 2000) return 'is not an address'
  if (/[\s\\]/.test(value)) return 'holds a space or a backslash'
  let u
  try {
    u = new URL(value)
  } catch {
    return 'is not an address'
  }
  if (u.href !== value) return 'is not written the plain way (its normal form differs)'
  if (u.protocol !== 'https:') return 'must be https'
  if (u.username || u.password) return 'carries a user name or password'
  if (u.search || u.hash || value.includes('?') || value.includes('#')) return 'has a query or a #part'
  if (isLocalHost(u.hostname) || LOCAL.test(u.hostname) || /^[0-9.]+$/.test(u.hostname)) return 'is on this computer, a local network or a bare IP address'
  if (u.hostname.endsWith('.')) return 'has a host ending in a dot'
  if (kitOrigin !== undefined) {
    if (u.origin !== kitOrigin) return `is not on the Kit's own address (${kitOrigin})`
  } else if (u.port) return 'names a port'
  if (/%2e|%2f|%5c/i.test(u.pathname)) return 'has an encoded dot or slash in its path'
  const m = PATH_RE.exec(u.pathname)
  if (!m) return `must end with /${exercisePath(id)}`
  if (m[1] !== id) return `is for lab ${m[1]}, not ${id}`
  return ''
}

/** The "Start in cyberAlfred" link for an exercise file address, or '' if the address isn't one. */
export function startLink(address, id) {
  let origin
  try { origin = new URL(address).origin } catch { return '' }
  if (exerciseAddressProblem(address, id, origin)) return ''
  return `${START_URL}?lab=${encodeURIComponent(address)}`
}

/** Does an address look like a cyberAlfred start link (so it gets the strict check, not the general one)? */
export const looksLikeStartLink = (value) => /^http:\/\/127\.0\.0\.1:8080[/?#]/i.test(String(value || '').replace(/&amp;/gi, '&'))

/**
 * Why href is not exactly a start link for this lab, or ''. The one plain
 * http address a lab page may hold, and only on a program lab that declares
 * companion: cyberalfred. Exactly http://127.0.0.1:8080/start?lab=<x>, where
 * x is encodeURIComponent of that lab's https exercise file address: no other
 * query part, no #part, nothing written another way. The address must be
 * on the kit's own origin (kitOrigin when it is https, else the default).
 */
export function startLinkProblem(href, lab, kitOrigin) {
  if (!lab || typeof lab !== 'object' || lab.connection !== 'program' || lab.companion !== COMPANION) return 'is a cyberAlfred start link, and only a program lab with companion: cyberalfred in lab.yaml may have one'
  const v = String(href || '')
  if (/&/.test(v)) return 'has more than one query part (or a character reference). A start link carries only ?lab='
  const head = `${START_URL}?lab=`
  if (!v.startsWith(head)) return `must start with ${head} exactly`
  const enc = v.slice(head.length)
  if (!/^[A-Za-z0-9%._~!*'()-]+$/.test(enc)) return 'must carry the exercise file address encoded (encodeURIComponent), with nothing after it'
  let address
  try {
    address = decodeURIComponent(enc)
  } catch {
    return 'has a broken %-escape'
  }
  if (encodeURIComponent(address) !== enc) return 'must carry the exercise file address encoded exactly as encodeURIComponent writes it'
  const why = exerciseAddressProblem(address, lab.id, exerciseOrigin(kitOrigin))
  return why ? `carries an exercise file address that ${why}` : ''
}

// ---------------------------------------------------------------- the exercise file

// The fields the public file may hold (cyberAlfred's exercise format, the
// part it takes from the web). Anything else is refused: no check,
// signing_key, sources or hax_source, and no answers.
export const EXERCISE_FIELDS = Object.freeze(['id', 'version', 'title', 'description', 'instructions', 'environment', 'difficulty', 'expected_outcomes', 'learning_objectives', 'acceptable_methods', 'prohibited_behaviors', 'mentor'])
export const OUTCOME_FIELDS = Object.freeze(['id', 'description', 'type', 'weight', 'objective_ids', 'success_criteria', 'evidence_requirements'])
export const OUTCOME_TYPES = Object.freeze(['observed_behavior', 'process'])
const OBJECTIVE_FIELDS = ['id', 'description', 'measurable_skills']
const MENTOR_FIELDS = { allow_questions: 'boolean', default_help_level: 'integer', reveal_answer: 'boolean' }
const TEXT_MAX = 2000
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v)

/**
 * What is wrong with a parsed exercise file, for lab (its lab.yaml), as
 * plain-language problems. The caller checks answers (pageLeakProblems) and
 * the raw text (exerciseTextProblems).
 */
export function exerciseFileProblems(file, lab) {
  const out = []
  if (!isObj(file)) return ['must be a set of fields, such as id: and title:']
  const text = (where, v, max = TEXT_MAX) => {
    const why = plainTextProblem(v, max)
    if (why) out.push(`${where} ${why}. It must be one line of plain text.`)
  }
  const texts = (where, v) => {
    if (!Array.isArray(v) || !v.length || v.length > 20) return out.push(`${where} must be a list of 1 to 20 lines of text.`)
    v.forEach((x, i) => text(`${where} line ${i + 1}`, x, 500))
  }
  const unknown = (where, obj, allowed) => {
    for (const k of Object.keys(obj)) if (!allowed.includes(k)) out.push(`${where}has ${k}:, which the public exercise file may not hold. It may hold only ${allowed.join(', ')}.`)
  }
  unknown('', file, EXERCISE_FIELDS)
  if (file.id !== lab.id) out.push(`id must be ${lab.id}, the lab's id.`)
  if (file.version !== lab.version) out.push(`version must be ${lab.version}, the lab's version in lab.yaml.`)
  if (file.title !== lab.title) out.push('title must be the lab\'s title in lab.yaml.')
  text('title', file.title, 200)
  for (const k of ['description', 'instructions']) text(k, file[k])
  if (file.environment !== undefined && !(isObj(file.environment) && Object.keys(file.environment).length === 1 && ['gui', 'terminal'].includes(file.environment.type))) out.push('environment must be { type: gui } or { type: terminal }.')
  if (file.difficulty !== undefined && !['open', 'beginner', 'intermediate', 'advanced'].includes(file.difficulty)) out.push('difficulty must be open, beginner, intermediate or advanced.')
  const objectives = new Set()
  if (file.learning_objectives !== undefined) {
    if (!Array.isArray(file.learning_objectives) || file.learning_objectives.length > 20) out.push('learning_objectives must be a list of up to 20.')
    else for (const [i, o] of file.learning_objectives.entries()) {
      if (!isObj(o)) { out.push(`learning objective ${i + 1} must be a set of fields.`); continue }
      unknown(`learning objective ${o.id}: `, o, OBJECTIVE_FIELDS)
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(o.id || '') || o.id.length > 64) out.push(`learning objective ${i + 1} needs an id of lower case letters, digits and dashes.`)
      objectives.add(o.id)
      text(`learning objective ${o.id} description`, o.description, 500)
      if (o.measurable_skills !== undefined) texts(`learning objective ${o.id} measurable_skills`, o.measurable_skills)
    }
  }
  const goals = (lab.kind === 'mission' ? lab.milestones : lab.goals) || []
  const want = goals.map((g) => g.id)
  if (!Array.isArray(file.expected_outcomes) || !file.expected_outcomes.length) out.push('expected_outcomes must list the lab\'s goals.')
  else {
    const ids = file.expected_outcomes.map((o) => (isObj(o) ? o.id : undefined))
    if (JSON.stringify(ids) !== JSON.stringify(want)) out.push(`expected_outcomes must be the lab's goals, in order: ${want.join(', ')}.`)
    for (const o of file.expected_outcomes) {
      if (!isObj(o)) { out.push('every expected outcome must be a set of fields.'); continue }
      const where = `expected outcome ${o.id}`
      unknown(`${where}: `, o, OUTCOME_FIELDS)
      if (!OUTCOME_TYPES.includes(o.type)) out.push(`${where}: type must be ${OUTCOME_TYPES.join(' or ')} (cyberAlfred judges it from the screen; a file check is never published).`)
      text(`${where} description`, o.description, 500)
      if (o.weight !== undefined && !(Number.isFinite(o.weight) && o.weight > 0 && o.weight <= 100)) out.push(`${where}: weight must be a number from 1 to 100.`)
      if (o.objective_ids !== undefined && (!Array.isArray(o.objective_ids) || o.objective_ids.some((x) => !objectives.has(x)))) out.push(`${where}: objective_ids must name learning objectives in this file.`)
      for (const k of ['success_criteria', 'evidence_requirements']) if (o[k] !== undefined) texts(`${where} ${k}`, o[k])
    }
  }
  for (const k of ['acceptable_methods', 'prohibited_behaviors']) if (file[k] !== undefined) texts(k, file[k])
  if (file.mentor !== undefined) {
    if (!isObj(file.mentor)) out.push('mentor must be a set of fields.')
    else {
      unknown('mentor ', file.mentor, Object.keys(MENTOR_FIELDS))
      for (const [k, t] of Object.entries(MENTOR_FIELDS)) {
        const v = file.mentor[k]
        if (v !== undefined && (t === 'boolean' ? typeof v !== 'boolean' : !Number.isInteger(v))) out.push(`mentor ${k} must be ${t === 'boolean' ? 'true or false' : 'a whole number'}.`)
      }
      if (file.mentor.reveal_answer !== false) out.push('mentor reveal_answer must be false: the page checks the answers, and cyberAlfred never gives them.')
    }
  }
  return out
}

/** What is wrong with the file's text before parsing: size, and YAML features cyberAlfred refuses. */
export function exerciseTextProblems(text) {
  const out = []
  const bytes = new TextEncoder().encode(String(text)).length
  if (bytes > EXERCISE_MAX_BYTES) out.push(`is too big (${bytes} bytes; cyberAlfred takes at most ${EXERCISE_MAX_BYTES}).`)
  if (/^\ufeff/.test(text)) out.push('starts with a byte order mark. Save it as UTF-8 without one.')
  // anchors, aliases, tags and merge keys: refused by cyberAlfred's safe loader
  for (const [i, line] of String(text).split('\n').entries()) {
    const body = line.replace(/\s+#.*$/, '').replace(/^\s*#.*$/, '')
    if (/(^|[:\-[,{]\s*)[&*!][^\s]/.test(body) || /^\s*<<\s*:/.test(body)) out.push(`line ${i + 1} uses a YAML anchor, alias, tag or merge key. Write the value out in full.`)
  }
  return out
}

/** Every text value in a parsed file, for the answer check. */
export function exerciseStrings(file) {
  const out = []
  const walk = (v) => {
    if (typeof v === 'string' || typeof v === 'number') out.push(String(v))
    else if (Array.isArray(v)) v.forEach(walk)
    else if (isObj(v)) for (const [k, x] of Object.entries(v)) { if (k !== 'version' && k !== 'weight' && k !== 'default_help_level') walk(x) }
  }
  walk(file)
  return out
}

// ---------------------------------------------------------------- the result file

export const RESULT_MAX_BYTES = 16384
export const RESULTS = Object.freeze(['met', 'partly', 'not_yet', 'not_checked'])
export const RESULT_FIELDS = Object.freeze(['haxLabResult', 'reportedBy', 'lab', 'version', 'date', 'goals', 'feedback'])
export const RESULT_GOAL_FIELDS = Object.freeze(['id', 'result', 'feedback'])
/** lab-schema's goal id rule: letters, digits, _, . and -, up to 64 characters. */
export const RESULT_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/
export const RESULT_GOALS_MAX = 50
export const GOAL_FEEDBACK_MAX = 280
export const FEEDBACK_MAX = 500
const RFC3339_UTC = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?Z$/
/** How far in the future a date may be (clock differences), in ms. */
const FUTURE_SLACK = 24 * 60 * 60 * 1000
/** A key from the file, safe to show: no hidden characters, short. */
const shownKey = (k) => JSON.stringify(String(k).replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, '')).slice(0, 40)
// lab-schema's plain text also refuses the line and paragraph separators
const SEPARATORS = /[\u2028\u2029]/

/**
 * Parse JSON strictly: RFC 8259 only (JSON.parse's grammar), and a repeated
 * key in an object is an error, not "the last one wins". Objects have no
 * prototype, so "__proto__" is only a key. Nesting is capped.
 * @throws {SyntaxError}
 */
export function parseStrictJson(text, maxDepth = 8, opts = {}) {
  const s = String(text)
  let i = 0
  const fail = (why) => { throw new SyntaxError(`${why} at ${i}`) }
  const ws = () => { while (i < s.length && (s[i] === ' ' || s[i] === '\t' || s[i] === '\n' || s[i] === '\r')) i++ }
  const str = () => {
    const start = i
    i++ // the opening quote
    while (i < s.length) {
      const c = s.charCodeAt(i)
      if (c === 0x22) { i++; return JSON.parse(s.slice(start, i)) }
      if (c < 0x20) fail('a control character in a string')
      if (c === 0x5c) {
        const e = s[i + 1]
        if (e === 'u') { if (!/^[0-9a-fA-F]{4}$/.test(s.slice(i + 2, i + 6))) fail('a bad \\u escape'); i += 6 }
        else if ('"\\/bfnrt'.includes(e) && e !== undefined) i += 2
        else fail('a bad escape')
      } else i++
    }
    fail('an unclosed string')
  }
  const value = (depth) => {
    if (depth > maxDepth) fail('nesting too deep')
    ws()
    const c = s[i]
    if (c === '{') {
      i++
      const obj = Object.create(null)
      ws()
      if (s[i] === '}') { i++; return obj }
      for (;;) {
        ws()
        if (s[i] !== '"') fail('a key must be a string')
        const k = str()
        if (Object.hasOwn(obj, k)) fail(`the key ${JSON.stringify(k).slice(0, 40)} twice`)
        ws()
        if (s[i] !== ':') fail('a missing :')
        i++
        obj[k] = value(depth + 1)
        ws()
        if (s[i] === ',') { i++; continue }
        if (s[i] === '}') { i++; return obj }
        fail('a missing , or }')
      }
    }
    if (c === '[') {
      i++
      const arr = []
      ws()
      if (s[i] === ']') { i++; return arr }
      for (;;) {
        arr.push(value(depth + 1))
        ws()
        if (s[i] === ',') { i++; continue }
        if (s[i] === ']') { i++; return arr }
        fail('a missing , or ]')
      }
    }
    if (c === '"') return str()
    const m = /^(?:-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)/.exec(s.slice(i, i + 400))
    if (!m) fail('an unexpected character')
    if (opts.integersOnly && /[.eE]/.test(m[0])) fail('a number that is not a plain whole number')
    i += m[0].length
    return JSON.parse(m[0])
  }
  const v = value(0)
  ws()
  if (i !== s.length) fail('text after the end')
  return v
}

function lineProblem(v, max) {
  if (typeof v === 'string' && SEPARATORS.test(v)) return 'holds a line separator'
  return plainTextProblem(v, max)
}

/** Is a date RFC 3339 UTC ("2026-12-17T20:00:00Z"), and a real day and time? */
export function rfc3339UtcProblem(v, now = Date.now()) {
  const m = typeof v === 'string' ? RFC3339_UTC.exec(v) : null
  if (!m) return 'must be a date and time in UTC, such as 2026-12-17T20:00:00Z'
  const [y, mo, d, h, mi, se] = m.slice(1, 7).map(Number)
  const t = Date.UTC(y, mo - 1, d, h, mi, se)
  const back = new Date(t)
  if (y < 2000 || back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d || h > 23 || mi > 59 || se > 59) return 'is not a real date and time'
  if (t > now + FUTURE_SLACK) return 'is in the future'
  return ''
}

/**
 * Read a result file as untrusted input. Never throws.
 * @param {string|Uint8Array|ArrayBuffer} input the file's bytes, or its text
 * @param {object[]} catalog the library (src/data/catalog.js CATALOG)
 * @param {{ now?: number }} [opts]
 * @returns {{ result: null | { lab: string, version: number, date: string, goals: {id: string, result: string, feedback: string}[], feedback: string }, problems: string[] }}
 */
export function readResultFile(input, catalog, opts = {}) {
  const now = Number.isFinite(opts.now) ? opts.now : Date.now()
  const no = (...problems) => ({ result: null, problems })
  let text
  if (typeof input === 'string') {
    if (input.length > RESULT_MAX_BYTES || new TextEncoder().encode(input).length > RESULT_MAX_BYTES) return no(`is bigger than ${RESULT_MAX_BYTES / 1024} KB, so it is not a cyberAlfred result file.`)
    text = input
  } else if (input instanceof Uint8Array || input instanceof ArrayBuffer) {
    const bytes = input instanceof ArrayBuffer ? new Uint8Array(input) : input
    if (bytes.length > RESULT_MAX_BYTES) return no(`is bigger than ${RESULT_MAX_BYTES / 1024} KB, so it is not a cyberAlfred result file.`)
    try {
      text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
    } catch {
      return no('is not UTF-8 text.')
    }
  } else return no('is not a file.')
  if (text.startsWith('\ufeff')) return no('starts with a byte order mark. cyberAlfred never writes one.')
  let data
  try {
    data = parseStrictJson(text, 4, { integersOnly: true })
  } catch {
    return no('is not valid JSON (or it has a field twice, or a number that is not a plain whole number).')
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return no('is not a cyberAlfred result file: it must be one JSON object.')
  const problems = []
  for (const k of Object.keys(data)) if (!RESULT_FIELDS.includes(k)) problems.push(`has a field this format doesn't have (${shownKey(k)}). A result file holds only ${RESULT_FIELDS.join(', ')}.`)
  if (data.haxLabResult !== 1) problems.push('is not a result file this Kit reads (haxLabResult must be 1).')
  if (data.reportedBy !== 'cyberAlfred') problems.push('must say reportedBy: "cyberAlfred".')
  let lab = null
  if (typeof data.lab !== 'string' || !RESULT_ID.test(data.lab)) problems.push('has a lab id that breaks the id rules (letters, digits, _, . and -, up to 64 characters).')
  else {
    lab = (catalog || []).find((l) => l && l.id === data.lab) || null
    if (!lab) problems.push(`is for a lab that isn't in this Kit's library (${data.lab}).`)
  }
  if (!Number.isInteger(data.version) || data.version < 1 || data.version > 1000) problems.push('has a version that is not a whole number from 1 to 1000.')
  else if (lab && data.version > (Number.isInteger(lab.version) ? lab.version : 1)) problems.push(`is for version ${data.version} of the lab, but this Kit has version ${Number.isInteger(lab.version) ? lab.version : 1}. Load it in a Kit that has that version.`)
  const dateWhy = rfc3339UtcProblem(data.date, now)
  if (dateWhy) problems.push(`has a date that ${dateWhy}.`)
  if (data.feedback !== undefined) {
    const why = lineProblem(data.feedback, FEEDBACK_MAX)
    if (why) problems.push(`has feedback that ${why} (one line of plain text, up to ${FEEDBACK_MAX} characters).`)
  }
  const goals = []
  if (!Array.isArray(data.goals) || !data.goals.length || data.goals.length > RESULT_GOALS_MAX) problems.push(`must list 1 to ${RESULT_GOALS_MAX} goals.`)
  else {
    const known = lab ? ((lab.kind === 'mission' ? lab.milestones : lab.goals) || []).map((g) => g.id) : null
    const seen = new Set()
    data.goals.forEach((g, n) => {
      const where = `goal ${n + 1}`
      if (!g || typeof g !== 'object' || Array.isArray(g)) return problems.push(`${where} is not a set of fields.`)
      for (const k of Object.keys(g)) if (!RESULT_GOAL_FIELDS.includes(k)) problems.push(`${where} has a field this format doesn't have (${shownKey(k)}).`)
      if (typeof g.id !== 'string' || !RESULT_ID.test(g.id)) return problems.push(`${where} has an id that breaks the id rules.`)
      if (seen.has(g.id)) problems.push(`${where} repeats the goal ${g.id}.`)
      seen.add(g.id)
      if (known && !known.includes(g.id)) problems.push(`${where} (${g.id}) is not a goal of ${lab.id}.`)
      if (!RESULTS.includes(g.result)) problems.push(`${where} has a result that is not one of ${RESULTS.join(', ')}.`)
      if (g.feedback !== undefined) {
        const why = lineProblem(g.feedback, GOAL_FEEDBACK_MAX)
        if (why) problems.push(`${where} has feedback that ${why} (one line of plain text, up to ${GOAL_FEEDBACK_MAX} characters).`)
      }
      goals.push({ id: g.id, result: g.result, feedback: typeof g.feedback === 'string' ? g.feedback : '' })
    })
  }
  if (problems.length) return { result: null, problems }
  return { result: { lab: lab.id, version: data.version, date: data.date, goals, feedback: typeof data.feedback === 'string' ? data.feedback : '' }, problems: [] }
}
