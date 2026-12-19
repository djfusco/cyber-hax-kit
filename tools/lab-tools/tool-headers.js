// Can a HAX site show this web tool in a frame? Reads the two headers that
// decide it: Content-Security-Policy frame-ancestors and X-Frame-Options.
// Pure parsing, plus one opt-in fetch for `npm run check:lab -- --online`.
//
// The rules follow the browsers' specs:
// - CSP3: a header may hold several policies, comma-separated, and each is
//   enforced. In a policy, only the first frame-ancestors counts. 'none' only
//   counts when it is alone. Content-Security-Policy-Report-Only blocks nothing.
// - HTML, "check a navigation response's adherence to X-Frame-Options": a
//   frame-ancestors in any enforced policy means X-Frame-Options is ignored.
//   DENY and SAMEORIGIN block a frame on another site. Several different
//   values that include DENY, SAMEORIGIN or ALLOWALL block it too.
// HAX sites live on many addresses (Make, GitHub Pages, any HAXcms), so a
// tool for the library must let every https site frame it.

import dns from 'node:dns'
import { toolUrlProblem } from '../../labs/shared/catalog-validate.js'
import { isLocalHost } from '../../vendor/lab-schema/rules.mjs'

/** Every address a host name resolves to (node:dns, the system resolver). */
const systemLookup = (host) => dns.promises.lookup(host, { all: true, verbatim: true })

/**
 * Why a host's addresses rule it out, or ''. A public name can point at this
 * computer or a local network, so every address it resolves to is checked
 * before anything is fetched (lab-schema isLocalHost).
 */
export async function addressProblem(host, lookup = systemLookup) {
  let found
  try {
    found = await lookup(host)
  } catch {
    return `${host} could not be found (DNS). Check the address.`
  }
  const addrs = [].concat(found || []).map((x) => (typeof x === 'string' ? { address: x, family: x.includes(':') ? 6 : 4 } : x))
  if (!addrs.length) return `${host} could not be found (DNS). Check the address.`
  const local = addrs.find((x) => isLocalHost(x.family === 6 || String(x.address).includes(':') ? `[${x.address}]` : x.address))
  if (local) return `${host} resolves to ${local.address}, on this computer or a local network. A tool must be on the public internet`
  return ''
}

/** The most of one header value this reads, in characters. */
export const HEADER_MAX = 8192
/** Sources that let every https site frame the tool. */
const ANY_HTTPS = new Set(['*', 'https:', 'https://*'])

const value = (headers, name) => {
  if (!headers) return ''
  const v = typeof headers.get === 'function' ? headers.get(name) : headers[name] ?? headers[name.toLowerCase()]
  return typeof v === 'string' ? v.slice(0, HEADER_MAX) : ''
}

/**
 * The frame-ancestors lists of a Content-Security-Policy value, one per
 * policy that has one. Each list is the lower-cased source expressions.
 * @param {string} csp
 * @returns {string[][]}
 */
export function frameAncestors(csp) {
  const out = []
  for (const policy of String(csp || '').slice(0, HEADER_MAX).split(',')) {
    const seen = new Set()
    for (const directive of policy.split(';')) {
      const parts = directive.trim().split(/[\t\n\f\r ]+/).filter(Boolean)
      if (!parts.length) continue
      const name = parts[0].toLowerCase()
      if (seen.has(name)) continue // only the first of a name counts
      seen.add(name)
      if (name === 'frame-ancestors') out.push(parts.slice(1).map((s) => s.toLowerCase()))
    }
  }
  return out
}

/** Whether one frame-ancestors list lets every https site frame the tool. */
export const allowsEveryHttpsSite = (sources) => sources.some((s) => ANY_HTTPS.has(s))

/**
 * What the headers say about showing the tool in a frame on a HAX site.
 * @param {Headers|Record<string,string>} headers response headers (names lower case for a plain object)
 * @returns {{ ok: boolean, problems: string[], notes: string[] }}
 */
export function embedVerdict(headers) {
  const problems = []
  const notes = []
  const lists = frameAncestors(value(headers, 'content-security-policy'))
  for (const sources of lists) {
    if (allowsEveryHttpsSite(sources)) continue
    const only = sources.filter((s) => s !== "'none'")
    problems.push(!only.length
      ? `Content-Security-Policy says frame-ancestors ${sources.join(' ') || '(empty)'}: no site may show the tool in a frame. Use frame-ancestors https: (every https site), or leave frame-ancestors out.`
      : `Content-Security-Policy says frame-ancestors ${only.join(' ')}: only those sites may show the tool in a frame. HAX sites live on many addresses, so it would be blank on most of them. Use frame-ancestors https:, or leave it out.`)
  }
  const xfo = value(headers, 'x-frame-options')
  if (xfo.trim()) {
    if (lists.length) notes.push('X-Frame-Options is ignored, because the Content-Security-Policy has frame-ancestors (browsers follow that instead).')
    else {
      const set = new Set(xfo.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean))
      const blocking = ['deny', 'sameorigin', 'allowall'].some((v) => set.has(v))
      if (set.size > 1 && blocking) problems.push(`X-Frame-Options has values that contradict each other (${[...set].join(', ')}), and browsers then block every frame. Send no X-Frame-Options, or use Content-Security-Policy: frame-ancestors https:`)
      else if (set.size === 1 && set.has('deny')) problems.push('X-Frame-Options is DENY: no site may show the tool in a frame. Remove it, or send Content-Security-Policy: frame-ancestors https: instead (browsers then ignore X-Frame-Options).')
      else if (set.size === 1 && set.has('sameorigin')) problems.push('X-Frame-Options is SAMEORIGIN: only the tool\'s own site may frame it, and a HAX site is never that. Remove it, or send Content-Security-Policy: frame-ancestors https: instead.')
      else if ([...set].some((v) => v.startsWith('allow-from'))) notes.push('X-Frame-Options ALLOW-FROM is ignored by browsers, so it neither helps nor blocks. Use Content-Security-Policy frame-ancestors to say who may frame the tool.')
    }
  }
  if (value(headers, 'content-security-policy-report-only') && !lists.length) notes.push('Content-Security-Policy-Report-Only only reports, so it does not stop a frame.')
  return { ok: !problems.length, problems, notes }
}

/** Limits on the one fetch --online makes. */
export const FETCH_LIMITS = Object.freeze({ timeoutMs: 10000, redirects: 3 })

/**
 * Fetch a web tool's address and read its frame headers. Opt-in only
 * (check:lab --online). https only; redirects are followed only on the same
 * origin, up to FETCH_LIMITS.redirects; the body is never read; the whole
 * fetch stops after FETCH_LIMITS.timeoutMs. Sends no cookies and no keys.
 * @param {string} url the lab's tool_url
 * @param {{ fetch?: Function, timeoutMs?: number }} [opts] fetch is for tests
 * @returns {Promise<{ ok: boolean, problems: string[], notes: string[] }>}
 */
export async function checkToolOnline(url, opts = {}) {
  const doFetch = opts.fetch || globalThis.fetch
  const timeoutMs = opts.timeoutMs || FETCH_LIMITS.timeoutMs
  const first = toolUrlProblem(url, { kitOrigin: opts.kitOrigin })
  if (first) return { ok: false, problems: [`tool_url ${first}.`], notes: [] }
  const origin = new URL(url).origin
  // the redirects followed are same-origin, so one host is looked up; fetch
  // looks it up again, so a name that changes between the two is the small
  // window left (DNS rebinding), and the request carries no credentials
  const where = await addressProblem(new URL(url).hostname, opts.lookup)
  if (where) return { ok: false, problems: [where.endsWith('.') ? where : `${where}.`], notes: [] }
  const signal = AbortSignal.timeout(timeoutMs)
  let at = url
  for (let hop = 0; hop <= FETCH_LIMITS.redirects; hop++) {
    let res
    try {
      res = await doFetch(at, { method: 'GET', redirect: 'manual', credentials: 'omit', signal, headers: { accept: 'text/html' } })
    } catch (e) {
      const why = e && (e.name === 'TimeoutError' || e.name === 'AbortError') ? `did not answer within ${Math.round(timeoutMs / 1000)} seconds` : 'could not be reached'
      return { ok: false, problems: [`The tool at ${at} ${why}. Check the address, or try again later.`], notes: [] }
    }
    try {
      if (res.body && typeof res.body.cancel === 'function') await res.body.cancel()
    } catch { /* the body is never read */ }
    if (res.status >= 300 && res.status < 400) {
      const loc = value(res.headers, 'location')
      let next
      try {
        next = new URL(loc, at)
      } catch {
        return { ok: false, problems: [`The tool at ${at} redirects to an address that can't be read. Give the address it ends at in tool_url.`], notes: [] }
      }
      if (next.origin !== origin) return { ok: false, problems: [`The tool at ${at} redirects to another site (${next.origin}). Give the address it ends at in tool_url, so the reviewer and the student see the same site.`], notes: [] }
      at = next.href
      continue
    }
    if (res.status < 200 || res.status >= 300) return { ok: false, problems: [`The tool at ${at} answered HTTP ${res.status}. It must answer 200 at tool_url.`], notes: [] }
    const verdict = embedVerdict(res.headers)
    if (at !== url) verdict.notes.unshift(`tool_url redirects to ${at}, on the same site. Consider giving that address.`)
    return verdict
  }
  return { ok: false, problems: [`The tool at ${url} redirects more than ${FETCH_LIMITS.redirects} times. Give the address it ends at in tool_url.`], notes: [] }
}
