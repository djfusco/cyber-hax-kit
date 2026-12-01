// A small, read-only search engine for the in-browser SOC console.
//
// It runs a useful subset of Splunk's SPL over the lab's events, in memory.
// Field extraction follows the lab's own Splunk configuration
// (labs/soc-docker/lab/splunk/apps/cyberlab/default/props.conf). Queries must
// pass guardrails.js first; this engine only ever reads. Commands outside the
// subset are refused with code "not_supported_in_browser", never guessed at.

export class SearchError extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}
const fail = (code, message) => {
  throw new SearchError(code, message)
}

export const SUPPORTED_COMMANDS = ['search', 'where', 'eval', 'stats', 'table', 'fields', 'rename', 'sort', 'head', 'tail', 'dedup', 'top', 'rare', 'rex', 'regex', 'bin', 'bucket', 'timechart', 'reverse', 'fillnull', 'tstats', 'fieldsummary', 'makeresults']

// ------------------------------------------------------------------ fields

// props.conf [linux_secure] EXTRACT-* (search-time extractions), in order.
const LINUX_SECURE = [
  /^\w{3}\s+\d+\s+[\d:]+\s+(?<dest_host>\S+)\s+(?<process>[\w\-.]+)(?:\[(?<pid>\d+)\])?:/,
  /sshd\[\d+\]:\s+Failed (?<auth_method>\S+) for (?:invalid user )?(?<user>\S+) from (?<src>[\d.]+) port (?<src_port>\d+)/,
  /sshd\[\d+\]:\s+Accepted (?<auth_method>\S+) for (?<user>\S+) from (?<src>[\d.]+) port (?<src_port>\d+)/,
  /sshd\[\d+\]:\s+Invalid user (?<user>\S+) from (?<src>[\d.]+)/,
  /sshd\[\d+\]:\s+(?:Disconnected from|Connection closed by|Received disconnect from)(?: authenticating| invalid)?(?: user (?<user>\S+))? (?<src>[\d.]+) port (?<src_port>\d+)/,
  /pam_unix\((?<pam_service>[\w-]+):session\): session (?<session_action>opened|closed) for user (?<user>[\w.-]+)/,
  /sudo(?:\[\d+\])?:\s+(?<user>[\w.-]+) : (?:(?<sudo_error>[^;]+) ; )?TTY=(?<tty>\S+) ; PWD=(?<pwd>\S+) ; USER=(?<run_as>\S+) ; COMMAND=(?<command>.+)$/,
  /useradd\[\d+\]:\s+new user: name=(?<new_user>[^,]+)/,
]
// props.conf EVAL-action
function linuxAction(raw) {
  if (/Failed (password|publickey)/.test(raw)) return 'failure'
  if (/Invalid user/.test(raw)) return 'invalid_user'
  if (/Accepted (password|publickey)/.test(raw)) return 'success'
  if (/sudo.*COMMAND=/.test(raw)) return 'sudo'
  if (/session opened/.test(raw)) return 'session_open'
  if (/session closed/.test(raw)) return 'session_close'
  if (/useradd/.test(raw)) return 'account_created'
  if (/Disconnected from|Connection closed by|Received disconnect/.test(raw)) return 'disconnect'
  return 'other'
}
// Splunk's built-in access_combined extraction
const ACCESS = /^(?<clientip>\S+) (?<ident>\S+) (?<user>\S+) \[(?<req_time>[^\]]+)\] "(?<method>\S+) (?<uri>\S+) (?<version>[^"]*)" (?<status>\d{3}) (?<bytes>\d+|-) "(?<referer>[^"]*)" "(?<useragent>[^"]*)"/

/** Extract search-time fields for one event, as Splunk would for this lab. */
export function extractFields(ev) {
  const f = {}
  const raw = ev._raw
  if (ev.sourcetype === 'linux_secure') {
    for (const re of LINUX_SECURE) {
      const m = re.exec(raw)
      if (m) for (const [k, v] of Object.entries(m.groups)) if (v !== undefined && f[k] === undefined) f[k] = v
    }
    f.action = linuxAction(raw)
    if (f.process) f.app = f.process
  } else if (ev.sourcetype === 'cyberlab:firewall') {
    for (const m of raw.matchAll(/(?:^|\s)([A-Za-z_][\w.]*)=("[^"]*"|\S+)/g)) f[m[1]] = m[2].replace(/^"|"$/g, '')
  } else if (ev.sourcetype === 'access_combined') {
    const m = ACCESS.exec(raw)
    if (m) {
      Object.assign(f, m.groups)
      const [path, query] = f.uri.split('?')
      f.uri_path = path
      if (query !== undefined) f.uri_query = query
      if (f.bytes === '-') delete f.bytes
      f.src = f.clientip
    }
  }
  return f
}

/** Turn the lab's HEC records into searchable events (fields extracted once). */
export function loadEvents(records) {
  return records.map((r) => {
    const ev = {
      _time: Number(r.time),
      host: r.host,
      source: r.source,
      sourcetype: r.sourcetype,
      index: r.index || 'cyberlab',
      _raw: r.event,
      ...(r.fields || {}),
    }
    return Object.assign(ev, extractFields(ev))
  })
}

// ------------------------------------------------------------------ tokens

/** Split a clause into tokens, keeping "quoted strings" and (parens) apart. */
function tokenize(text) {
  const out = []
  let i = 0
  while (i < text.length) {
    const c = text[i]
    if (/\s/.test(c)) {
      i++
      continue
    }
    if (c === '(' || c === ')' || c === ',') {
      out.push(c)
      i++
      continue
    }
    let tok = ''
    while (i < text.length && !/[\s(),]/.test(text[i])) {
      if (text[i] === '"') {
        let j = i + 1
        while (j < text.length && text[j] !== '"') j += text[j] === '\\' ? 2 : 1
        tok += text.slice(i, j + 1)
        i = j + 1
      } else tok += text[i++]
    }
    out.push(tok)
  }
  return out
}
const unquote = (s) => (s.length >= 2 && s.startsWith('"') && s.endsWith('"') ? s.slice(1, -1).replace(/\\(.)/g, '$1') : s)
const globToRe = (g) => new RegExp(`^${g.split('*').map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`, 'i')
const isNum = (v) => v !== null && v !== undefined && v !== '' && !Number.isNaN(Number(v))

// ------------------------------------------------------------------ search clause

/** Compile a search clause (terms, field=value, NOT, OR, parentheses) to a predicate. */
export function compileSearch(clause) {
  const toks = tokenize(clause)
  let pos = 0
  const peek = () => toks[pos]
  const parseOr = () => {
    let left = parseAnd()
    while (peek() && peek().toUpperCase() === 'OR') {
      pos++
      const right = parseAnd()
      const l = left
      left = (e) => l(e) || right(e)
    }
    return left
  }
  const parseAnd = () => {
    const parts = []
    while (peek() && peek() !== ')' && peek().toUpperCase() !== 'OR') {
      if (peek().toUpperCase() === 'AND') {
        pos++
        continue
      }
      parts.push(parseNot())
    }
    return (e) => parts.every((p) => p(e))
  }
  const parseNot = () => {
    if (peek() && peek().toUpperCase() === 'NOT') {
      pos++
      const inner = parseNot()
      return (e) => !inner(e)
    }
    if (peek() === '(') {
      pos++
      const inner = parseOr()
      if (peek() !== ')') fail('parse_error', 'Missing ) in search.')
      pos++
      return inner
    }
    if (toks[pos + 1] && toks[pos + 1].toUpperCase() === 'IN' && toks[pos + 2] === '(') {
      const field = toks[pos]
      pos += 3
      const values = []
      while (peek() && peek() !== ')') {
        if (peek() !== ',') values.push(unquote(peek()))
        pos++
      }
      if (peek() !== ')') fail('parse_error', `Missing ) after ${field} IN (.`)
      pos++
      if (field.toLowerCase() === 'index') return (e) => values.some((v) => v.toLowerCase() === String(e.index).toLowerCase())
      const res = values.map(globToRe)
      return (e) => e[field] !== undefined && res.some((re) => re.test(String(e[field])))
    }
    return term(toks[pos++])
  }
  const term = (tok) => {
    const m = /^([A-Za-z_][\w.:-]*)(!=|>=|<=|=|>|<|::)(.*)$/.exec(tok)
    if (m) {
      const [, field, op, rawVal] = m
      const val = unquote(rawVal)
      if (field.toLowerCase() === 'index') return (e) => String(e.index).toLowerCase() === val.toLowerCase()
      if (op === '=' || op === '::' || op === '!=') {
        const re = globToRe(val)
        const test = (e) => e[field] !== undefined && e[field] !== null && re.test(String(e[field]))
        return op === '!=' ? (e) => e[field] !== undefined && !test(e) : test
      }
      const n = Number(val)
      return (e) => {
        const v = Number(e[field])
        if (!isNum(e[field]) || Number.isNaN(n)) return false
        return op === '>' ? v > n : op === '<' ? v < n : op === '>=' ? v >= n : v <= n
      }
    }
    const word = unquote(tok)
    if (word === '*') return () => true
    if (word.includes('*')) {
      const re = new RegExp(word.split('*').map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*'), 'i')
      return (e) => re.test(e._raw)
    }
    const lw = word.toLowerCase()
    return (e) => e._raw.toLowerCase().includes(lw)
  }
  const pred = parseOr()
  if (pos < toks.length) fail('parse_error', `Unexpected '${toks[pos]}' in search.`)
  return pred
}

// ------------------------------------------------------------------ expressions (eval / where)

function exprTokens(src) {
  const re = /\s*(?:("(?:[^"\\]|\\.)*")|('(?:[^'\\]|\\.)*')|(\d+(?:\.\d+)?)|(==|!=|>=|<=|&&|\|\||[-+*/%().,<>=!])|([A-Za-z_][\w.]*))/y
  const out = []
  let m
  re.lastIndex = 0
  while (re.lastIndex < src.length && (m = re.exec(src))) {
    if (m[1]) out.push({ t: 'str', v: unquote(m[1]) })
    else if (m[2]) out.push({ t: 'field', v: m[2].slice(1, -1) })
    else if (m[3]) out.push({ t: 'num', v: Number(m[3]) })
    else if (m[4]) out.push({ t: 'op', v: m[4] })
    else if (m[5]) out.push({ t: 'id', v: m[5] })
  }
  if (src.slice(re.lastIndex).trim()) fail('parse_error', `Cannot read expression near '${src.slice(re.lastIndex, re.lastIndex + 20)}'.`)
  return out
}

const FUNCS = {
  if: (c, a, b) => (truthy(c) ? a : b),
  case: (...args) => {
    for (let i = 0; i + 1 < args.length; i += 2) if (truthy(args[i])) return args[i + 1]
    return null
  },
  coalesce: (...a) => a.find((x) => x !== null && x !== undefined && x !== ''),
  lower: (s) => (s == null ? null : String(s).toLowerCase()),
  upper: (s) => (s == null ? null : String(s).toUpperCase()),
  len: (s) => (s == null ? null : String(s).length),
  round: (x, d = 0) => Math.round(Number(x) * 10 ** d) / 10 ** d,
  floor: (x) => Math.floor(Number(x)),
  ceil: (x) => Math.ceil(Number(x)),
  abs: (x) => Math.abs(Number(x)),
  tonumber: (x) => (isNum(x) ? Number(x) : null),
  tostring: (x) => (x == null ? null : String(x)),
  isnull: (x) => x === null || x === undefined,
  isnotnull: (x) => x !== null && x !== undefined,
  match: (s, re) => s != null && new RegExp(re).test(String(s)),
  like: (s, pat) => s != null && new RegExp(`^${String(pat).replace(/[.+?^${}()|[\]\\*]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.')}$`, 'i').test(String(s)),
  substr: (s, start, n) => (s == null ? null : String(s).substr(Number(start) - 1, n === undefined ? undefined : Number(n))),
  strftime: (t, fmt) => strftime(Number(t), String(fmt)),
  now: () => Math.floor(Date.now() / 1000),
  cidrmatch: (cidr, ip) => cidrMatch(String(cidr), String(ip)),
}
const truthy = (v) => v === true || (v !== false && v !== null && v !== undefined && v !== 0 && v !== '')

function cidrMatch(cidr, ip) {
  const [base, bits] = cidr.split('/')
  const toInt = (a) => a.split('.').reduce((n, o) => (n << 8) + Number(o), 0) >>> 0
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(ip) || !/^\d+\.\d+\.\d+\.\d+$/.test(base)) return false
  const mask = bits === undefined ? 0xffffffff : Number(bits) === 0 ? 0 : (0xffffffff << (32 - Number(bits))) >>> 0
  return (toInt(base) & mask) === (toInt(ip) & mask)
}

export function strftime(t, fmt) {
  const d = new Date(t * 1000)
  const p = (n, w = 2) => String(n).padStart(w, '0')
  const map = { Y: d.getUTCFullYear(), m: p(d.getUTCMonth() + 1), d: p(d.getUTCDate()), H: p(d.getUTCHours()), M: p(d.getUTCMinutes()), S: p(d.getUTCSeconds()), F: `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`, T: `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`, z: '+0000', '%': '%' }
  return fmt.replace(/%([YmdHMSFTz%])/g, (_, k) => map[k])
}

/** Compile an eval/where expression to a function of an event. */
export function compileExpr(src) {
  const toks = exprTokens(src)
  let pos = 0
  const peek = () => toks[pos]
  const isOp = (v) => peek() && peek().t === 'op' && peek().v === v
  const isWord = (v) => peek() && peek().t === 'id' && peek().v.toUpperCase() === v
  const bin = (next, ops) => () => {
    let left = next()
    for (;;) {
      const op = ops.find((o) => (o.length > 2 || /^[A-Z]+$/.test(o) ? isWord(o) : isOp(o)))
      if (!op) return left
      pos++
      const right = next()
      const l = left
      left = (e) => apply(op, l(e), right(e))
    }
  }
  const apply = (op, a, b) => {
    switch (op) {
      case 'OR': case '||': return truthy(a) || truthy(b)
      case 'AND': case '&&': return truthy(a) && truthy(b)
      case '=': case '==': return isNum(a) && isNum(b) ? Number(a) === Number(b) : String(a) === String(b)
      case '!=': return isNum(a) && isNum(b) ? Number(a) !== Number(b) : String(a) !== String(b)
      case '>': return isNum(a) && isNum(b) ? Number(a) > Number(b) : String(a) > String(b)
      case '<': return isNum(a) && isNum(b) ? Number(a) < Number(b) : String(a) < String(b)
      case '>=': return isNum(a) && isNum(b) ? Number(a) >= Number(b) : String(a) >= String(b)
      case '<=': return isNum(a) && isNum(b) ? Number(a) <= Number(b) : String(a) <= String(b)
      case '+': return isNum(a) && isNum(b) ? Number(a) + Number(b) : `${a}${b}`
      case '.': return `${a == null ? '' : a}${b == null ? '' : b}`
      case '-': return Number(a) - Number(b)
      case '*': return Number(a) * Number(b)
      case '/': return Number(a) / Number(b)
      case '%': return Number(a) % Number(b)
    }
  }
  let parseOr
  const primary = () => {
    const t = toks[pos++]
    if (!t) fail('parse_error', 'Expression ended early.')
    if (t.t === 'num' || t.t === 'str') return () => t.v
    if (t.t === 'field') return (e) => e[t.v]
    if (t.t === 'op' && t.v === '(') {
      const inner = parseOr()
      if (!isOp(')')) fail('parse_error', 'Missing ) in expression.')
      pos++
      return inner
    }
    if (t.t === 'op' && t.v === '!') {
      const inner = primary()
      return (e) => !truthy(inner(e))
    }
    if (t.t === 'op' && t.v === '-') {
      const inner = primary()
      return (e) => -Number(inner(e))
    }
    if (t.t === 'id') {
      if (t.v.toUpperCase() === 'NOT') {
        const inner = primary()
        return (e) => !truthy(inner(e))
      }
      if (t.v === 'true' || t.v === 'false') return () => t.v === 'true'
      if (isOp('(')) {
        const fn = FUNCS[t.v.toLowerCase()]
        if (!fn) fail('not_supported_in_browser', `Function ${t.v}() is not available in the browser lab.`)
        pos++
        const args = []
        while (!isOp(')')) {
          args.push(parseOr())
          if (isOp(',')) pos++
          else if (!isOp(')')) fail('parse_error', `Expected , or ) in ${t.v}().`)
        }
        pos++
        return (e) => fn(...args.map((a) => a(e)))
      }
      return (e) => e[t.v]
    }
    fail('parse_error', `Unexpected '${t.v}' in expression.`)
  }
  const mul = bin(primary, ['*', '/', '%'])
  const add = bin(mul, ['+', '-', '.'])
  const cmp = bin(add, ['==', '!=', '>=', '<=', '>', '<', '='])
  const and = bin(cmp, ['AND', '&&'])
  parseOr = bin(and, ['OR', '||'])
  const fn = parseOr()
  if (pos < toks.length) fail('parse_error', `Unexpected '${toks[pos].v}' in expression.`)
  return fn
}

// ------------------------------------------------------------------ pipeline

/** Split a validated query into pipeline segments, respecting quotes. */
export function splitPipes(q) {
  const segs = []
  let cur = ''
  let inQ = false
  for (let i = 0; i < q.length; i++) {
    const c = q[i]
    if (c === '"' && q[i - 1] !== '\\') inQ = !inQ
    if (c === '|' && !inQ) {
      segs.push(cur)
      cur = ''
    } else cur += c
  }
  segs.push(cur)
  return segs.map((s) => s.trim())
}

const splitList = (s) => s.split(/[\s,]+/).filter(Boolean)
const opts = (args) => {
  const o = {}
  const rest = args.replace(/(\w+)=("[^"]*"|\S+)/g, (_, k, v) => {
    o[k.toLowerCase()] = unquote(v)
    return ' '
  })
  return { o, rest: rest.trim() }
}
const fieldOrder = (rows) => {
  const seen = new Set()
  for (const r of rows) for (const k of Object.keys(r)) seen.add(k)
  return [...seen]
}

// stats-style aggregation, shared by stats / top / rare / timechart / tstats
function parseAggs(spec) {
  // fn(arg) [as name], where arg may itself contain parentheses: count(eval(x!="y"))
  const aggs = []
  let i = 0
  const src = spec.trim()
  while (i < src.length) {
    while (i < src.length && /[\s,]/.test(src[i])) i++
    const m = /^(\w+)/.exec(src.slice(i))
    if (!m) break
    const fn = m[1].toLowerCase()
    i += m[1].length
    let arg = null
    if (src[i] === '(') {
      let depth = 0
      let inQ = false
      const start = i + 1
      for (; i < src.length; i++) {
        if (src[i] === '"' && src[i - 1] !== '\\') inQ = !inQ
        if (inQ) continue
        if (src[i] === '(') depth++
        if (src[i] === ')' && --depth === 0) break
      }
      if (depth !== 0) fail('parse_error', `Missing ) in ${fn}().`)
      arg = src.slice(start, i).trim()
      i++
    }
    let as = arg === null ? fn : `${fn}(${arg})`
    const asM = /^\s+as\s+("[^"]+"|[\w.]+)/i.exec(src.slice(i))
    if (asM) {
      as = unquote(asM[1])
      i += asM[0].length
    }
    const evalM = arg && /^eval\(([\s\S]*)\)$/i.exec(arg)
    aggs.push({ fn, field: evalM ? null : arg, cond: evalM ? compileExpr(evalM[1]) : null, as })
  }
  return aggs
}
const AGG = {
  count: (rows, f) => (f ? rows.filter((r) => r[f] !== undefined && r[f] !== null).length : rows.length),
  c: (rows, f) => AGG.count(rows, f),
  dc: (rows, f) => new Set(rows.map((r) => r[f]).filter((v) => v !== undefined)).size,
  distinct_count: (rows, f) => AGG.dc(rows, f),
  sum: (rows, f) => rows.reduce((s, r) => s + (isNum(r[f]) ? Number(r[f]) : 0), 0),
  avg: (rows, f) => {
    const v = rows.filter((r) => isNum(r[f])).map((r) => Number(r[f]))
    return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 1000) / 1000 : null
  },
  mean: (rows, f) => AGG.avg(rows, f),
  min: (rows, f) => {
    const v = rows.map((r) => r[f]).filter((x) => x !== undefined)
    return v.length ? (v.every(isNum) ? Math.min(...v.map(Number)) : v.sort()[0]) : null
  },
  max: (rows, f) => {
    const v = rows.map((r) => r[f]).filter((x) => x !== undefined)
    return v.length ? (v.every(isNum) ? Math.max(...v.map(Number)) : v.sort().at(-1)) : null
  },
  values: (rows, f) => [...new Set(rows.map((r) => r[f]).filter((v) => v !== undefined).map(String))].sort().slice(0, 100),
  list: (rows, f) => rows.map((r) => r[f]).filter((v) => v !== undefined).slice(0, 100),
  earliest: (rows, f) => {
    const s = [...rows].filter((r) => r[f] !== undefined).sort((a, b) => a._time - b._time)
    return s.length ? s[0][f] : null
  },
  latest: (rows, f) => {
    const s = [...rows].filter((r) => r[f] !== undefined).sort((a, b) => b._time - a._time)
    return s.length ? s[0][f] : null
  },
  first: (rows, f) => (rows.find((r) => r[f] !== undefined) || {})[f],
  last: (rows, f) => {
    const r = [...rows].reverse().find((x) => x[f] !== undefined)
    return r ? r[f] : null
  },
}
function aggregate(rows, aggs, by) {
  const groups = new Map()
  for (const r of rows) {
    if (by.some((b) => r[b] === undefined || r[b] === null)) continue
    const key = JSON.stringify(by.map((b) => r[b]))
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(r)
  }
  if (!by.length) groups.set('[]', rows)
  const out = []
  for (const [key, g] of groups) {
    const row = {}
    JSON.parse(key).forEach((v, i) => (row[by[i]] = v))
    for (const a of aggs) {
      const fn = AGG[a.fn]
      if (!fn) fail('not_supported_in_browser', `stats function ${a.fn}() is not available in the browser lab.`)
      row[a.as] = a.cond ? fn(g.filter((r) => truthy(a.cond(r))), null) : fn(g, a.field)
    }
    out.push(row)
  }
  // like Splunk, groups come back sorted by the by-field values
  if (by.length) out.sort((x, y) => { for (const b of by) { const c = compare(x[b], y[b]); if (c) return c } return 0 })
  return out
}
const spanSeconds = (span) => {
  const m = /^(\d+)?(s|m|h|d|w)$/.exec(span || '1h')
  if (!m) fail('parse_error', `Unsupported span '${span}'. Use for example span=1h, 30m or 1d.`)
  return (Number(m[1] || 1)) * { s: 1, m: 60, h: 3600, d: 86400, w: 604800 }[m[2]]
}
function compare(a, b) {
  if (isNum(a) && isNum(b)) return Number(a) - Number(b)
  if (a === undefined || a === null) return 1
  if (b === undefined || b === null) return -1
  return String(a).localeCompare(String(b))
}

const COMMANDS = {
  where(rows, args) {
    const f = compileExpr(args)
    return rows.filter((r) => truthy(f(r)))
  },
  search(rows, args) {
    const p = compileSearch(args)
    return rows.filter(p)
  },
  eval(rows, args) {
    const assigns = []
    let depth = 0
    let inQ = false
    let cur = ''
    for (const c of args) {
      if (c === '"') inQ = !inQ
      if (!inQ && c === '(') depth++
      if (!inQ && c === ')') depth--
      if (!inQ && depth === 0 && c === ',') {
        assigns.push(cur)
        cur = ''
      } else cur += c
    }
    assigns.push(cur)
    const compiled = assigns.map((a) => {
      const m = /^\s*([A-Za-z_][\w.]*)\s*=(?!=)\s*([\s\S]+)$/.exec(a)
      if (!m) fail('parse_error', `eval needs field=expression, got '${a.trim()}'.`)
      return [m[1], compileExpr(m[2])]
    })
    return rows.map((r) => {
      const o = { ...r }
      for (const [k, f] of compiled) o[k] = f(o)
      return o
    })
  },
  stats(rows, args) {
    const [spec, byPart] = args.split(/\s+by\s+/i)
    return aggregate(rows, parseAggs(spec), byPart ? splitList(byPart) : [])
  },
  table(rows, args) {
    const fields = splitList(args)
    return rows.map((r) => {
      const o = {}
      for (const f of fields) {
        if (f.includes('*')) {
          const re = globToRe(f)
          for (const k of Object.keys(r)) if (re.test(k)) o[k] = r[k]
        } else o[f] = r[f]
      }
      return o
    })
  },
  fields(rows, args) {
    const minus = args.trim().startsWith('-')
    const list = splitList(args.replace(/^[-+]\s*/, ''))
    const res = list.map((f) => globToRe(f))
    return rows.map((r) => {
      const o = {}
      for (const [k, v] of Object.entries(r)) {
        const hit = res.some((re) => re.test(k))
        if (minus ? !hit : hit || k === '_time' || k === '_raw') o[k] = v
      }
      return o
    })
  },
  rename(rows, args) {
    const pairs = [...args.matchAll(/("[^"]+"|[\w.*]+)\s+as\s+("[^"]+"|[\w.]+)/gi)].map((m) => [unquote(m[1]), unquote(m[2])])
    return rows.map((r) => {
      const o = { ...r }
      for (const [a, b] of pairs) if (a in o) {
        o[b] = o[a]
        delete o[a]
      }
      return o
    })
  },
  sort(rows, args) {
    let parts = splitList(args)
    let limit
    if (parts[0] && /^\d+$/.test(parts[0])) limit = Number(parts.shift())
    const keys = []
    for (let i = 0; i < parts.length; i++) {
      let p = parts[i]
      let dir = 1
      if (p === '-' || p === '+') {
        dir = p === '-' ? -1 : 1
        p = parts[++i]
      } else if (p.startsWith('-') || p.startsWith('+')) {
        dir = p[0] === '-' ? -1 : 1
        p = p.slice(1)
      }
      const num = /^num\((.+)\)$/.exec(p)
      keys.push({ f: num ? num[1] : p, dir })
    }
    const out = [...rows].sort((a, b) => {
      for (const k of keys) {
        const c = compare(a[k.f], b[k.f]) * k.dir
        if (c) return c
      }
      return 0
    })
    return limit ? out.slice(0, limit) : out
  },
  head(rows, args) {
    return rows.slice(0, Number(args.trim() || 10))
  },
  tail(rows, args) {
    const n = Number(args.trim() || 10)
    return rows.slice(-n).reverse()
  },
  reverse(rows) {
    return [...rows].reverse()
  },
  dedup(rows, args) {
    const fields = splitList(opts(args).rest)
    const seen = new Set()
    return rows.filter((r) => {
      const k = JSON.stringify(fields.map((f) => r[f]))
      if (fields.some((f) => r[f] === undefined) || seen.has(k)) return false
      seen.add(k)
      return true
    })
  },
  top(rows, args, rare = false) {
    const { o, rest } = opts(args)
    const [fpart, byPart] = rest.split(/\s+by\s+/i)
    const fields = splitList(fpart)
    const by = byPart ? splitList(byPart) : []
    const limit = Number(o.limit || 10)
    const counted = aggregate(rows, [{ fn: 'count', field: null, as: 'count' }], [...by, ...fields])
    const groups = new Map()
    for (const r of counted) {
      const k = JSON.stringify(by.map((b) => r[b]))
      if (!groups.has(k)) groups.set(k, [])
      groups.get(k).push(r)
    }
    const out = []
    for (const g of groups.values()) {
      const total = g.reduce((s, r) => s + r.count, 0)
      g.sort((a, b) => (rare ? a.count - b.count : b.count - a.count))
      for (const r of g.slice(0, limit)) out.push({ ...r, percent: Math.round((r.count / total) * 100000) / 1000 })
    }
    return out
  },
  rare(rows, args) {
    return COMMANDS.top(rows, args, true)
  },
  rex(rows, args) {
    const { o, rest } = opts(args)
    const field = o.field || '_raw'
    const re = new RegExp(unquote(rest))
    return rows.map((r) => {
      const m = r[field] !== undefined ? re.exec(String(r[field])) : null
      return m && m.groups ? { ...r, ...Object.fromEntries(Object.entries(m.groups).filter(([, v]) => v !== undefined)) } : r
    })
  },
  regex(rows, args) {
    const m = /^([\w.]+)\s*(!?=)\s*([\s\S]+)$/.exec(args.trim())
    const [field, op, pat] = m ? [m[1], m[2], unquote(m[3].trim())] : ['_raw', '=', unquote(args.trim())]
    const re = new RegExp(pat)
    return rows.filter((r) => re.test(String(r[field] === undefined ? '' : r[field])) === (op === '='))
  },
  bin(rows, args) {
    const { o, rest } = opts(args)
    const field = rest || '_time'
    const span = spanSeconds(o.span)
    return rows.map((r) => (isNum(r[field]) ? { ...r, [field]: Math.floor(Number(r[field]) / span) * span } : r))
  },
  bucket(rows, args) {
    return COMMANDS.bin(rows, args)
  },
  timechart(rows, args) {
    const { o, rest } = opts(args)
    const span = spanSeconds(o.span)
    const [spec, byPart] = rest.split(/\s+by\s+/i)
    const aggs = parseAggs(spec)
    const binned = rows.map((r) => ({ ...r, _time: Math.floor(r._time / span) * span }))
    if (!byPart) return aggregate(binned, aggs, ['_time']).sort((a, b) => a._time - b._time)
    const by = byPart.trim()
    const flat = aggregate(binned, aggs, ['_time', by])
    const out = new Map()
    for (const r of flat) {
      if (!out.has(r._time)) out.set(r._time, { _time: r._time })
      out.get(r._time)[r[by]] = r[aggs[0].as]
    }
    return [...out.values()].sort((a, b) => a._time - b._time)
  },
  fillnull(rows, args) {
    const { o, rest } = opts(args)
    const value = o.value === undefined ? 0 : o.value
    const fields = splitList(rest)
    const all = fields.length ? fields : fieldOrder(rows)
    return rows.map((r) => {
      const x = { ...r }
      for (const f of all) if (x[f] === undefined || x[f] === null || x[f] === '') x[f] = value
      return x
    })
  },
  fieldsummary(rows, args) {
    const { o } = opts(args)
    const maxvals = Number(o.maxvals || 10)
    const names = fieldOrder(rows)
    return names.map((field) => {
      const vals = rows.map((r) => r[field]).filter((v) => v !== undefined && v !== null)
      const counts = new Map()
      for (const v of vals) counts.set(String(v), (counts.get(String(v)) || 0) + 1)
      const nums = vals.filter(isNum).map(Number)
      const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, maxvals).map(([value, count]) => ({ value, count }))
      const row = { field, count: vals.length, distinct_count: counts.size, is_exact: 1, numeric_count: nums.length, values: JSON.stringify(top) }
      if (nums.length) {
        const mean = nums.reduce((a, b) => a + b, 0) / nums.length
        Object.assign(row, { min: Math.min(...nums), max: Math.max(...nums), mean, stdev: Math.sqrt(nums.reduce((s, n) => s + (n - mean) ** 2, 0) / nums.length) })
      }
      return row
    })
  },
}

/**
 * Run a guardrail-validated query over events.
 * @param {object[]} events from loadEvents()
 * @param {string} spl the validated query (validateSpl().spl)
 * @param {{ earliest: number, latest: number, maxResults: number }} range seconds
 * @returns {{ results: object[], resultCount: number, truncated: boolean, messages: string[] }}
 */
export function runSearch(events, spl, { earliest = -Infinity, latest = Infinity, maxResults = 100 } = {}) {
  const segs = splitPipes(spl)
  let rows
  let i = 0
  const inWindow = (e) => e._time >= earliest && e._time < latest
  if (segs[0] === '') {
    // a generating command: | tstats ..., | makeresults
    const [cmd, ...restWords] = segs[1].split(/\s+/)
    const args = restWords.join(' ')
    const name = cmd.toLowerCase()
    if (name === 'tstats') {
      const m = /^(.*?)\s+where\s+(.*?)(?:\s+by\s+(.*))?$/i.exec(args)
      if (!m) fail('parse_error', 'Use: | tstats count where index=cyberlab by sourcetype')
      const filtered = events.filter(inWindow).filter(compileSearch(m[2]))
      rows = aggregate(filtered, parseAggs(m[1]), m[3] ? splitList(m[3]) : [])
    } else if (name === 'makeresults') {
      rows = [{ _time: Math.floor(Date.now() / 1000) }]
    } else if (name === 'search') {
      rows = events.filter(inWindow).filter(compileSearch(args))
    } else fail('not_supported_in_browser', `'| ${name}' is not available in the browser lab. Available: ${SUPPORTED_COMMANDS.join(', ')}.`)
    i = 2
  } else {
    const first = segs[0].replace(/^search\s+/i, '')
    rows = events.filter(inWindow).filter(compileSearch(first))
    rows.sort((a, b) => b._time - a._time) // newest first, like Splunk
    i = 1
  }
  for (; i < segs.length; i++) {
    const [cmd] = segs[i].split(/\s+/, 1)
    const name = cmd.toLowerCase()
    const args = segs[i].slice(cmd.length).trim()
    const fn = COMMANDS[name]
    if (!fn) fail('not_supported_in_browser', `The browser lab cannot run '${name}' yet. Available commands: ${SUPPORTED_COMMANDS.join(', ')}.`)
    rows = fn(rows, args)
  }
  const truncated = rows.length > maxResults
  return { results: rows.slice(0, maxResults), resultCount: rows.length, truncated, messages: [] }
}
