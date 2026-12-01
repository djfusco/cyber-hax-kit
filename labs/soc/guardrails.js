// SPL validation and input sanitisation for the in-browser SOC console.
//
// A rule-for-rule JavaScript port of local-ai-cyberlab's
// mcp-server/security.py (synced copy: labs/soc-docker/lab/mcp-server/security.py).
// Same allowlists, limits, error codes and messages, so the AI meets the same
// guardrails in the browser as in Docker. Its tests are a port of the lab's
// tests/test_security.py (test/soc-guardrails.test.js). If security.py
// changes, change this file and its tests in the same commit.
//
// The model and everything in the logs are untrusted. Every query is checked
// here before the search engine sees it.

export const MAX_QUERY_LENGTH = 4000
export const MAX_SUBSEARCH_DEPTH = 2
export const MAX_PIPELINE_SEGMENTS = 25

export const ALLOWED_COMMANDS = new Set([
  'search', 'where', 'eval', 'stats', 'eventstats', 'streamstats',
  'timechart', 'chart', 'table', 'fields', 'rename', 'sort', 'head',
  'tail', 'dedup', 'rex', 'regex', 'top', 'rare', 'bin', 'bucket',
  'transaction', 'fillnull', 'makemv', 'mvexpand', 'mvcombine', 'nomv',
  'spath', 'convert', 'reverse', 'uniq', 'addtotals', 'addinfo',
  'fieldsummary', 'xyseries', 'untable', 'strcat', 'accum', 'delta',
  'autoregress', 'contingency', 'cluster', 'kmeans', 'anomalydetection',
  'join', 'append', 'appendcols', 'union', 'format', 'return', 'iplocation',
  'eventcount', 'tstats', 'metadata', 'foreach', 'timewrap', 'predict',
  'outlier',
])

export const ALLOWED_GENERATING_COMMANDS = new Set(['tstats', 'metadata', 'eventcount', 'search', 'makeresults'])

export const KNOWN_DANGEROUS_COMMANDS = new Set([
  'delete', 'collect', 'mcollect', 'meventcollect', 'tscollect',
  'outputlookup', 'outputcsv', 'outputtext', 'sendemail', 'sendalert',
  'script', 'run', 'rest', 'map', 'inputlookup', 'inputcsv', 'lookup',
  'loadjob', 'savedsearch', 'dbinspect', 'crawl', 'dump', 'summaryindex',
  'sistats', 'sichart', 'sitimechart', 'sitop', 'sirare', 'localop',
  'redistribute', 'sendtohttp', 'fit', 'apply', 'history', 'audit',
  'datamodel', 'from', 'pivot', 'walklex', 'typeahead', 'makejson',
])

const SEARCH_CLAUSE_COMMANDS = new Set(['search', 'tstats', 'metadata', 'eventcount'])

const INLINE_TIME_RE = /(?<![\w.])(earliest|latest|starttime|endtime|starttimeu|endtimeu|_index_earliest|_index_latest|timeformat|startdaysago|enddaysago|startminutesago|endminutesago|starthoursago|endhoursago|daysago|hoursago|minutesago|searchtimespanhours|searchtimespanminutes|searchtimespandays)\s*(=|::)/i
const INDEX_EQ_RE = () => /(?<![\w.])index\s*(!=|=|::)\s*("[^"]*"|'[^']*'|[^\s()[\]|]+)/gi
const INDEX_IN_RE = () => /(?<![\w.])index\s+in\s*\(([^)]*)\)/gi
const NAME_RE = /^[A-Za-z0-9_][A-Za-z0-9_:.-]{0,99}$/
const FIELD_RE = /^[A-Za-z_][A-Za-z0-9_.-]{0,99}$/
const COMMAND_RE = /^[A-Za-z_][A-Za-z0-9_]*$/

export class SPLValidationError extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}
const fail = (code, message) => {
  throw new SPLValidationError(code, message)
}
const sorted = (set) => `['${[...set].sort().join("', '")}']`

// ------------------------------------------------------------- tokenising

/** Replace the contents of double-quoted strings with spaces (quotes kept). */
export function maskQuoted(text) {
  let out = ''
  let inQ = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inQ) {
      if (c === '\\' && i + 1 < text.length) {
        out += '  '
        i++
        continue
      }
      if (c === '"') {
        inQ = false
        out += '"'
      } else out += ' '
    } else {
      if (c === '"') inQ = true
      out += c
    }
  }
  if (inQ) fail('unterminated_quote', 'Query has an unterminated double quote.')
  return out
}

function splitTopLevel(text, masked) {
  const segments = []
  const subsearches = []
  let depth = 0
  let start = 0
  let subStart = -1
  for (let i = 0; i < masked.length; i++) {
    const c = masked[i]
    if (c === '[') {
      if (depth === 0) subStart = i
      depth++
    } else if (c === ']') {
      depth--
      if (depth < 0) fail('unbalanced_brackets', "Unbalanced ']' in query.")
      if (depth === 0) subsearches.push([subStart + 1, i])
    } else if (c === '|' && depth === 0) {
      segments.push(text.slice(start, i))
      start = i + 1
    }
  }
  if (depth !== 0) fail('unbalanced_brackets', "Unbalanced '[' in query.")
  segments.push(text.slice(start))
  return { segments, subsearches }
}

function stripSubsearches(masked) {
  let out = ''
  let depth = 0
  for (const c of masked) {
    if (c === '[') {
      depth++
      out += ' '
    } else if (c === ']') {
      depth--
      out += ' '
    } else out += depth ? ' ' : c
  }
  return out
}

// ------------------------------------------------------------- validation

function assertIndex(name, allowed) {
  if (!name || /[*?%]/.test(name)) fail('index_wildcard', `Wildcard or empty index references are not permitted ('${name}'). Allowed: ${sorted(allowed)}`)
  if (!allowed.has(name.toLowerCase())) fail('index_not_allowed', `Index '${name}' is not permitted. Allowed: ${sorted(allowed)}`)
}

function checkIndexes(clauseMasked, clauseRaw, allowed, found) {
  for (const m of clauseMasked.matchAll(INDEX_EQ_RE())) {
    const op = m[1]
    const valStart = m.index + m[0].length - m[2].length
    const rawVal = clauseRaw.slice(valStart, valStart + m[2].length).trim().replace(/^["']+|["']+$/g, '')
    if (op === '!=') fail('index_negation', 'Negated index filters (index!=) are not permitted; name the index explicitly.')
    assertIndex(rawVal, allowed)
    found.add(rawVal.toLowerCase())
  }
  for (const m of clauseMasked.matchAll(INDEX_IN_RE())) {
    const listStart = m.index + m[0].indexOf('(') + 1
    const rawList = clauseRaw.slice(listStart, listStart + m[1].length)
    const names = rawList.split(/[\s,]+/).map((n) => n.trim().replace(/^["']+|["']+$/g, '')).filter(Boolean)
    if (!names.length) fail('index_invalid', 'Empty index IN () list.')
    for (const n of names) {
      assertIndex(n, allowed)
      found.add(n.toLowerCase())
    }
  }
  // Fail closed: any index-like reference not consumed above is rejected.
  const rest = clauseMasked.replace(INDEX_EQ_RE(), ' ').replace(INDEX_IN_RE(), ' ')
  if (/(?<![\w.])index\s*(=|!=|::|<|>|\bin\b)/i.test(rest)) fail('index_invalid', 'Unrecognised index reference; use index=<name> or index IN (<names>).')
}

function validate(text0, allowed, depth, foundIdx, cmds) {
  if (depth > MAX_SUBSEARCH_DEPTH) fail('subsearch_depth', `Subsearch nesting deeper than ${MAX_SUBSEARCH_DEPTH} is not permitted.`)
  if (text0.includes('`')) fail('macro_not_allowed', 'Search macros (backticks) are not permitted.')
  const text = text0.trim()
  const masked = maskQuoted(text)
  let { segments, subsearches } = splitTopLevel(text, masked)
  if (segments.length > MAX_PIPELINE_SEGMENTS) fail('too_many_commands', `Pipeline has more than ${MAX_PIPELINE_SEGMENTS} commands.`)

  for (const [s, e] of subsearches) {
    let inner = text.slice(s, e).trim()
    if (/^search\s/i.test(inner)) inner = inner.slice(6).trimStart()
    if (!inner) fail('empty_subsearch', 'Empty subsearch [].')
    validate(inner, allowed, depth + 1, foundIdx, cmds)
  }

  const leadingGenerating = text.startsWith('|')
  if (leadingGenerating) {
    if (segments[0].trim()) fail('parse_error', 'Unexpected text before leading pipe.')
    segments = segments.slice(1)
    if (!segments.length) fail('empty_command', 'Query consists only of a pipe.')
  }

  let leadingCmd = null
  let leadingHasIndex = false
  segments.forEach((seg, n) => {
    const segMasked = stripSubsearches(maskQuoted(seg))
    const stripped = segMasked.trim()
    if (!stripped) fail('empty_command', "Empty pipeline segment ('||' or trailing '|').")
    let command
    if (n === 0 && !leadingGenerating) command = 'search'
    else {
      const firstWord = stripped.split(/\s+/)[0]
      command = firstWord.toLowerCase()
      if (!COMMAND_RE.test(command)) fail('invalid_command', `Invalid command token '${firstWord.slice(0, 40)}'.`)
      const allowedSet = n === 0 && leadingGenerating ? ALLOWED_GENERATING_COMMANDS : ALLOWED_COMMANDS
      if (!allowedSet.has(command)) {
        if (KNOWN_DANGEROUS_COMMANDS.has(command)) fail('command_prohibited', `Command '${command}' is prohibited (write, admin, external or arbitrary-search capability).`)
        fail('command_not_allowed', `Command '${command}' is not in the read-only allowlist.`)
      }
    }
    if (n === 0) leadingCmd = command
    cmds.push(command)
    if (SEARCH_CLAUSE_COMMANDS.has(command)) {
      if (INLINE_TIME_RE.test(segMasked)) fail('inline_time_modifier', 'Inline time modifiers (earliest=, latest=, ...) are not permitted; use the earliest_time/latest_time parameters.')
      const idxLocal = new Set()
      checkIndexes(segMasked, seg, allowed, idxLocal)
      for (const i of idxLocal) foundIdx.add(i)
      if (n === 0 && idxLocal.size) leadingHasIndex = true
    }
  })

  if (leadingGenerating) {
    if (['tstats', 'metadata', 'eventcount'].includes(leadingCmd) && !leadingHasIndex) fail('index_required', `'| ${leadingCmd}' must specify index=<name> explicitly. Allowed: ${sorted(allowed)}`)
    if (leadingCmd === 'makeresults') leadingHasIndex = true
    if (leadingCmd === 'search' && !leadingHasIndex) fail('index_required', "'| search' must specify index=<name> explicitly.")
  }
  return leadingHasIndex
}

/** Validate a model-supplied query. Returns { original, spl, commands, indexes, autoScoped } or throws. */
export function validateSpl(query, allowedIndexes, defaultIndex) {
  if (typeof query !== 'string') fail('invalid_type', 'Query must be a string.')
  const q = query.trim()
  if (!q) fail('empty_query', 'Query is empty.')
  if (q.length > MAX_QUERY_LENGTH) fail('query_too_long', `Query exceeds ${MAX_QUERY_LENGTH} characters.`)
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x08\x0b-\x1f\x7f]/.test(q)) fail('control_characters', 'Query contains control characters.')
  const allowed = new Set([...allowedIndexes].map((i) => i.toLowerCase()))
  if (!allowed.has(defaultIndex.toLowerCase())) fail('config_error', 'Default index is not in the allowed index list.')
  let body = q
  if (/^search\s/i.test(body)) body = body.slice(6).trimStart()
  const found = new Set()
  const cmds = []
  const hasIndex = validate(body, allowed, 0, found, cmds)
  let spl
  let auto = false
  if (body.startsWith('|')) spl = body
  else if (!hasIndex) {
    spl = `search index=${defaultIndex} ${body}`
    found.add(defaultIndex.toLowerCase())
    auto = true
  } else spl = `search ${body}`
  return { original: query, spl, commands: cmds, indexes: found, autoScoped: auto }
}

// ------------------------------------------------------------- parameters

export function validateName(value, what) {
  if (typeof value !== 'string' || !NAME_RE.test(value)) fail('invalid_parameter', `Invalid ${what}: must match ${NAME_RE.source}`)
  return value
}

export function validateFieldName(value) {
  if (typeof value !== 'string' || !FIELD_RE.test(value)) fail('invalid_parameter', `Invalid field name: must match ${FIELD_RE.source}`)
  return value
}

export function clampInt(value, lo, hi, what) {
  if (typeof value !== 'number' || !Number.isInteger(value)) fail('invalid_parameter', `${what} must be an integer.`)
  if (value < lo || value > hi) fail('limit_exceeded', `${what} must be between ${lo} and ${hi} (got ${value}).`)
  return value
}

// ------------------------------------------------------------- time

const REL_RE = /^(?:(?<sign>[+-])(?<num>\d{1,6})?(?<unit>s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours|d|day|days|w|week|weeks|mon|month|months|y|yr|yrs|year|years))?(?:@(?<snap>s|m|h|d|w|w0|mon|y))?$/
const UNIT_SECONDS = { s: 1, m: 60, h: 3600, d: 86400, w: 604800 }
const unitKey = (u) => (u.startsWith('mon') ? 'mon' : ['m', 'min', 'mins', 'minute', 'minutes'].includes(u) ? 'm' : u[0])

/** 'now', relative ('-24h', '-7d@d', '@d'), epoch seconds or ISO 8601. Returns a Date. */
export function parseTime(value, now = new Date()) {
  if (typeof value !== 'string' || !value.trim() || value.length > 40) fail('invalid_time', `Invalid time value: '${value}'`)
  const v = value.trim()
  if (v.toLowerCase() === 'now') return new Date(now.getTime())
  if (/^\d{9,11}(\.\d+)?$/.test(v)) return new Date(Number(v) * 1000)
  const m = REL_RE.exec(v)
  if (m && (m.groups.unit || m.groups.snap)) {
    let t = new Date(now.getTime())
    if (m.groups.unit) {
      let n = Number(m.groups.num || 1)
      if (m.groups.sign === '+') n = -n
      const uk = unitKey(m.groups.unit)
      const secs = uk === 'mon' ? 30 * 86400 : uk === 'y' ? 365 * 86400 : UNIT_SECONDS[uk]
      t = new Date(t.getTime() - n * secs * 1000)
    }
    const snap = m.groups.snap
    if (snap) {
      if (snap === 's') t.setUTCMilliseconds(0)
      else if (snap === 'm') t.setUTCSeconds(0, 0)
      else if (snap === 'h') t.setUTCMinutes(0, 0, 0)
      else if (snap === 'd') t.setUTCHours(0, 0, 0, 0)
      else if (snap === 'w' || snap === 'w0') {
        t = new Date(t.getTime() - t.getUTCDay() * 86400000)
        t.setUTCHours(0, 0, 0, 0)
      } else if (snap === 'mon') {
        t.setUTCDate(1)
        t.setUTCHours(0, 0, 0, 0)
      } else if (snap === 'y') {
        t.setUTCMonth(0, 1)
        t.setUTCHours(0, 0, 0, 0)
      }
    }
    return t
  }
  // ISO 8601; a time with no zone is UTC, as in the Python original
  const isoish = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?)?(Z|[+-]\d{2}:?\d{2})?$/.exec(v)
  if (isoish) {
    const withZone = isoish[1] && !isoish[4] ? `${v}Z` : v
    const d = new Date(withZone)
    if (!Number.isNaN(d.getTime())) return d
  }
  fail('invalid_time', `Unsupported time format '${value}'. Use 'now', relative (-24h, -7d@d) or ISO 8601 (2026-11-20T00:00:00Z).`)
}

/** Returns [earliestSeconds, latestSeconds] or throws. */
export function resolveTimeRange(earliest, latest, maxWindowDays, now = new Date()) {
  const e = parseTime(earliest, now)
  const l = parseTime(latest, now)
  if (e >= l) fail('invalid_time_range', `earliest_time (${e.toISOString()}) must be before latest_time (${l.toISOString()}).`)
  const days = (l - e) / 86400000
  if (days > maxWindowDays) fail('time_window_exceeded', `Time window ${Math.floor(days)} days exceeds the maximum of ${maxWindowDays} days.`)
  return [e.getTime() / 1000, l.getTime() / 1000]
}

// ------------------------------------------------------------- output

/** Truncate oversized values and strip control characters. Never interpreted. */
export function sanitizeValue(value, maxLen) {
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => sanitizeValue(v, maxLen))
  if (typeof value === 'string') {
    // eslint-disable-next-line no-control-regex
    let v = value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '')
    if (v.length > maxLen) v = `${v.slice(0, maxLen)}...[truncated ${v.length - maxLen} chars]`
    return v
  }
  return value
}
