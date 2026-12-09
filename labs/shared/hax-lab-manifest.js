// Check a Tier 1 lab manifest (/.well-known/hax-lab.json, specs/lab-embed.md).
// Plain ES module, no dependencies, for the browser and Node.
//
// Version 1: one manifest per origin lists its labs (Bryan, haxtheweb/issues#3494),
// the way kit-supplier.json lists many Kits:
//   { "haxLab": 1, "publisher": { "name", "url" }, "labs": [ { "id", "name", ... } ] }
// The public spec, haxtheweb/lab-schema, has this shape; these rules
// follow it (vendor/lab-schema, PINNED.json), and
// test/lab-schema.test.js checks our own manifest against its schema and rules.
//
// validateManifest(manifest, manifestUrl, { strict }) returns
// { ok, errors, warnings, labs }. `labs` is the checked list of lab entries
// (empty unless ok). Unknown fields are warnings, ignored, as the spec says
// a host does; with strict (the build's check of our own manifest) they are
// errors.
// pickLab(labs, id) picks one: `id` may be left out only when one lab is listed.
//
// The same-origin rule covers what gets loaded: each lab's url, versions and
// icon must be on the manifest's origin. author.url, license.url and
// publisher.url are reference links, so they may be any https address.
// Every address is https; http on this computer (localhost, 127.0.0.1,
// [::1]) only in a manifest that is itself on this computer.

import { isOrigin } from './hax-lab.js'

export const MANIFEST_PATH = '/.well-known/hax-lab.json'
/** The manifest version we write. Draft 0 is still read (see validateManifest). */
export const HAX_LAB_VERSION = 1
/** The most labs one manifest may list (the spec's maxItems). */
export const LABS_MAX = 100
/** The most goals one lab may list. */
export const GOALS_MAX = 50
/** The cost levels: never a price. */
export const COSTS = Object.freeze(['free', 'free-with-upgrades', 'paid'])
/** The most entries needs.network may list: a lab that talks to more should say so another way. */
export const NETWORK_MAX = 20
const TOP = ['$schema', 'haxLab', 'publisher', 'labs']
const LAB_FIELDS = ['id', 'name', 'description', 'icon', 'author', 'license', 'cost', 'version', 'url', 'versions', 'size', 'needs', 'protocol', 'goals']
/** A lab id: lower case letters, digits and dashes. */
export const LAB_ID = /^[a-z0-9][a-z0-9-]{0,63}$/
const GOAL_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/
/** A version, as the spec's pattern: three numbers and an optional pre-release tag, at most 40 characters. */
export const VERSION_PATTERN = /^[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?$/
export const VERSION_MAX = 40
export const isVersion = (v) => typeof v === 'string' && v.length <= VERSION_MAX && VERSION_PATTERN.test(v)
const SPDX = /^[A-Za-z0-9][A-Za-z0-9.+-]*$/
// control (C0 including tab and newline, DEL, C1), bidi and zero-width characters, and the line separators
const NOT_PLAIN = /[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060\u2066-\u2069\ufeff]/
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]'])
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k)
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max
/** One line of plain text with something in it: no control, bidi or zero-width characters. */
// caps count UTF-16 code units (String length), as hax-lab.js does
const LONE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/
const line = (v, max) => str(v, max) && !NOT_PLAIN.test(v) && !LONE.test(v)
const unique = (list) => new Set(list).size === list.length

function parseUrl(s) {
  if (typeof s !== 'string' || s.length > 2000) return null
  try {
    return new URL(s)
  } catch {
    return null
  }
}

/** Every URL-looking string in a value, with its path (for tests and reports). */
export function urlsIn(v, at = '') {
  if (typeof v === 'string') return /^[a-z][a-z0-9+.-]*:/i.test(v) ? [[at, v]] : []
  if (Array.isArray(v)) return v.flatMap((x, i) => urlsIn(x, `${at}[${i}]`))
  if (isObj(v)) return Object.keys(v).flatMap((k) => urlsIn(v[k], at ? `${at}.${k}` : k))
  return []
}

const onLoopback = (u) => u.protocol === 'http:' && LOOPBACK.has(u.hostname)

/** An IPv4 address on this computer or a local network: unspecified, private, loopback, shared, link-local, multicast, reserved and broadcast. */
function localV4(a, b) {
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224
}

/** The 8 groups of an IPv6 address as the URL parser writes it (lower case hex, :: once), or null. */
function v6Groups(h) {
  if (!/^[0-9a-f:]+$/.test(h)) return null
  const [head, tail, more] = h.split('::')
  if (more !== undefined) return null
  const part = (x) => (x ? x.split(':').map((g) => parseInt(g, 16)) : [])
  const left = part(head)
  const right = tail === undefined ? [] : part(tail)
  const fill = tail === undefined ? 0 : 8 - left.length - right.length
  const groups = [...left, ...Array(Math.max(fill, 0)).fill(0), ...right]
  return groups.length === 8 && groups.every((g) => Number.isInteger(g) && g >= 0 && g <= 0xffff) ? groups : null
}

/** The IPv4 address whose first two bytes are this IPv6 group, as local or not (the range checks need only those). */
const embeddedLocal = (hi) => localV4(hi >> 8, hi & 255)

/**
 * True when a host is this computer or a local network: localhost (and
 * *.localhost, *.local, with or without a trailing dot), the local IPv4
 * ranges (localV4), and in IPv6: unspecified, loopback, unique-local,
 * link-local, site-local and multicast, any IPv4-mapped address, and the
 * IPv4-compatible, NAT64 (64:ff9b::/96) and 6to4 (2002::/16) forms of a
 * local IPv4 address. needs.network lists internet origins only: reaching
 * the learner's computer is needs.localAI. Kept in step with isLocalHost in
 * the lab spec's rules.mjs (test/lab-schema.test.js checks both).
 */
export function isLocalHost(hostname) {
  // trailing dots trimmed without a regex, so a long run of dots stays linear
  let h = String(hostname).toLowerCase()
  let end = h.length
  while (end > 0 && h[end - 1] === '.') end--
  h = h.slice(0, end)
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local')) return true
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h)
  if (m) return localV4(Number(m[1]), Number(m[2]))
  if (!(h.startsWith('[') && h.endsWith(']'))) return false
  const g = v6Groups(h.slice(1, -1))
  if (!g) return true // not an address we can read: never an internet origin
  const zero = (from, to) => g.slice(from, to).every((x) => x === 0)
  if (zero(0, 8) || (zero(0, 7) && g[7] === 1)) return true // :: and ::1
  if ((g[0] & 0xfe00) === 0xfc00) return true // unique-local fc00::/7
  if ((g[0] & 0xffc0) === 0xfe80 || (g[0] & 0xffc0) === 0xfec0) return true // link-local, site-local
  if ((g[0] & 0xff00) === 0xff00) return true // multicast
  if (zero(0, 5) && g[5] === 0xffff) return true // IPv4-mapped ::ffff:a.b.c.d
  if (zero(0, 6)) return embeddedLocal(g[6]) // IPv4-compatible ::a.b.c.d
  if (g[0] === 0x64 && g[1] === 0xff9b && zero(2, 6)) return embeddedLocal(g[6]) // NAT64
  if (g[0] === 0x2002) return embeddedLocal(g[1]) // 6to4
  return false
}

/** isLocalHost for an origin. False for anything that is not a URL. */
export function isLocalOrigin(origin) {
  try {
    return isLocalHost(new URL(origin).hostname)
  } catch {
    return false
  }
}

/**
 * An address: https, no user name or password; http on this computer only
 * when the manifest is too (`local`).
 */
function addressOk(u, local) {
  if (!u || u.username || u.password) return false
  if (u.protocol === 'https:') return isOrigin(u.origin)
  return local && onLoopback(u)
}

/** A reference link: any https address (http on this computer only from a local manifest). */
function checkLink(field, value, { bad, local }) {
  if (!addressOk(parseUrl(value), local)) bad(`${field} must be an https URL${local ? ' (or http on this computer)' : ''}`)
}

/** One lab entry. `at` prefixes field names in messages, such as "labs[0].". */
function checkLab(m, { at, origin, local, bad, warn }) {
  if (!isObj(m)) return bad(at ? `${at.slice(0, -1)} must be an object` : 'the lab must be an object')
  if (!(typeof m.id === 'string' && LAB_ID.test(m.id))) bad(`${at}id must be lower case letters, digits and dashes`)
  if (!line(m.name, 120)) bad(`${at}name is required: one line of plain text, up to 120 characters`)
  if (own(m, 'description') && !line(m.description, 500)) bad(`${at}description must be one line of plain text, up to 500 characters`)
  if (!isVersion(m.version)) bad(`${at}version must look like 1.2.0 (up to ${VERSION_MAX} characters)`)
  // a host shows a cost it doesn't know as not stated (the lab spec), so it is
  // a warning at runtime; our own manifest (strict) must use one of these
  if (own(m, 'cost') && !COSTS.includes(m.cost)) warn(`${at}cost must be one of ${COSTS.join(', ')}`)

  // what gets loaded: on the manifest's own origin
  const sameOrigin = (field, value) => {
    const u = parseUrl(value)
    if (!u) return bad(`${at}${field} must be an absolute URL`)
    if (origin && u.origin !== origin) bad(`${at}${field} must be on the manifest's own origin (${origin}), got ${u.origin}`)
    else if (!addressOk(u, local)) bad(`${at}${field} must be an https URL, with no user name or password`)
  }
  sameOrigin('url', m.url)
  if (own(m, 'icon')) sameOrigin('icon', m.icon)
  if (own(m, 'versions')) {
    if (typeof m.versions !== 'string' || !m.versions.includes('{version}')) bad(`${at}versions must be a URL with {version} in it`)
    // checked with a version in place, the way a host builds it
    else sameOrigin('versions', m.versions.replaceAll('{version}', encodeURIComponent(typeof m.version === 'string' && m.version ? m.version : '0.0.0')))
  }

  // reference links: kit-schema lineage shapes, any https address
  if (own(m, 'author')) {
    if (!isObj(m.author) || !line(m.author.name, 200)) bad(`${at}author must be { name, url }, the name one line of plain text`)
    else if (own(m.author, 'url')) checkLink(`${at}author.url`, m.author.url, { bad, local })
  }
  if (own(m, 'license')) {
    if (!isObj(m.license) || !(typeof m.license.id === 'string' && m.license.id.length <= 100 && SPDX.test(m.license.id))) bad(`${at}license must be { id, url }, the id an SPDX identifier such as Apache-2.0`)
    else if (own(m.license, 'url')) checkLink(`${at}license.url`, m.license.url, { bad, local })
  }

  if (own(m, 'size')) {
    const s = m.size
    if (!isObj(s)) bad(`${at}size must be an object`)
    else {
      if (own(s, 'minHeight') && !(Number.isInteger(s.minHeight) && s.minHeight > 0 && s.minHeight <= 10000)) bad(`${at}size.minHeight must be a whole number of pixels`)
      if (own(s, 'aspect') && !(typeof s.aspect === 'string' && /^[1-9][0-9]{0,2}:[1-9][0-9]{0,2}$/.test(s.aspect))) bad(`${at}size.aspect must look like 16:9`)
    }
  }
  if (own(m, 'needs')) {
    const n = m.needs
    if (!isObj(n)) bad(`${at}needs must be an object`)
    else {
      if (own(n, 'network') && !(Array.isArray(n.network) && n.network.every((x) => x === 'self' || isOrigin(x)))) bad(`${at}needs.network must list "self" or origins`)
      else if (own(n, 'network') && n.network.length > NETWORK_MAX) bad(`${at}needs.network lists at most ${NETWORK_MAX} entries`)
      else if (own(n, 'network') && !unique(n.network)) bad(`${at}needs.network lists an entry twice`)
      else if (own(n, 'network') && n.network.some((x) => x !== 'self' && (!x.startsWith('https:') || isLocalOrigin(x)))) bad(`${at}needs.network must list internet origins (https, not this computer or a private network; that is needs.localAI)`)
      for (const k of ['localAI', 'camera']) if (own(n, k) && typeof n[k] !== 'boolean') bad(`${at}needs.${k} must be true or false`)
    }
  }
  if (!(Array.isArray(m.protocol) && m.protocol.length && m.protocol.every((v) => Number.isInteger(v) && v > 0))) bad(`${at}protocol must list the protocol versions, such as [1]`)
  else if (!unique(m.protocol)) bad(`${at}protocol lists a version twice`)
  if (own(m, 'goals')) {
    if (!Array.isArray(m.goals)) bad(`${at}goals must be a list`)
    else if (m.goals.length > GOALS_MAX) bad(`${at}goals lists at most ${GOALS_MAX} goals`)
    else {
      const seen = new Set()
      m.goals.forEach((g, i) => {
        if (!isObj(g) || typeof g.id !== 'string' || !GOAL_ID.test(g.id)) return bad(`${at}goals[${i}].id is not a goal id`)
        if (!line(g.label, 200)) bad(`${at}goals[${i}].label is required: one line of plain text, up to 200 characters`)
        if (seen.has(g.id)) bad(`${at}goals[${i}].id ${g.id} is listed twice`)
        seen.add(g.id)
      })
    }
  }
  for (const k of Object.keys(m)) if (!LAB_FIELDS.includes(k)) warn(`unknown field: ${at}${k}`)
  const extra = (o, known, where) => { if (isObj(o)) for (const k of Object.keys(o)) if (!known.includes(k)) warn(`unknown field: ${at}${where}.${k}`) }
  extra(m.author, ['name', 'url'], 'author')
  extra(m.license, ['id', 'url'], 'license')
  extra(m.size, ['minHeight', 'aspect'], 'size')
  extra(m.needs, ['network', 'localAI', 'camera'], 'needs')
  if (Array.isArray(m.goals)) m.goals.forEach((g, i) => extra(g, ['id', 'label'], `goals[${i}]`))
}

export function validateManifest(m, manifestUrl, { strict = false } = {}) {
  const errors = []
  const warnings = []
  const bad = (s) => errors.push(s)
  // unknown fields: ignored by a host, refused when we check our own manifest
  const warn = (s) => (strict ? errors : warnings).push(s)
  const done = (labs) => ({ ok: errors.length === 0, errors, warnings, labs: errors.length === 0 ? labs : [] })
  if (!isObj(m)) return { ok: false, errors: ['the manifest must be a JSON object'], warnings, labs: [] }
  const where = parseUrl(manifestUrl)
  const origin = where && isOrigin(where.origin) && !where.username && !where.password ? where.origin : ''
  const local = !!origin && onLoopback(where)
  if (!origin) bad('manifestUrl must be an https address (or http on localhost)')
  else if (where.pathname !== MANIFEST_PATH) warn(`the manifest is usually served at ${MANIFEST_PATH}`)

  // Draft 0 (haxLab: 0) had one lab at the top level. It is still read, as
  // a one-lab list, for compatibility with the sites already made with it
  // (before version 1, December 2026). New manifests are version 1.
  if (m.haxLab === 0) {
    const { haxLab, ...lab } = m
    checkLab(lab, { at: '', origin, local, bad, warn })
    return done([lab])
  }

  if (m.haxLab !== HAX_LAB_VERSION) bad(`haxLab must be ${HAX_LAB_VERSION}`)
  for (const k of Object.keys(m)) if (!TOP.includes(k)) warn(`unknown field: ${k}`)
  if (!isObj(m.publisher) || !line(m.publisher.name, 200)) bad('publisher must be { name, url }, the name one line of plain text')
  else {
    if (own(m.publisher, 'url')) checkLink('publisher.url', m.publisher.url, { bad, local })
    for (const k of Object.keys(m.publisher)) if (!['name', 'url'].includes(k)) warn(`unknown field: publisher.${k}`)
  }
  if (!Array.isArray(m.labs) || m.labs.length === 0) {
    bad('labs must list at least one lab')
    return done([])
  }
  if (m.labs.length > LABS_MAX) {
    bad(`labs lists at most ${LABS_MAX} labs`)
    return done([])
  }
  const ids = new Set()
  m.labs.forEach((lab, i) => {
    checkLab(lab, { at: `labs[${i}].`, origin, local, bad, warn })
    if (isObj(lab) && typeof lab.id === 'string') {
      if (ids.has(lab.id)) bad(`labs[${i}].id ${lab.id} is listed twice`)
      ids.add(lab.id)
    }
  })
  return done(m.labs.slice())
}

/**
 * The lab entry a page asked for, from a checked list. An empty `id` is
 * allowed only when one lab is listed. Returns { ok: true, lab }, or
 * { ok: false, error } with 'lab-needed' or 'lab-unknown'.
 */
export function pickLab(labs, id = '') {
  const list = Array.isArray(labs) ? labs : []
  const want = typeof id === 'string' ? id.trim() : ''
  if (!want) return list.length === 1 ? { ok: true, lab: list[0] } : { ok: false, error: 'lab-needed' }
  if (!LAB_ID.test(want)) return { ok: false, error: 'lab-unknown' }
  const lab = list.find((l) => l && l.id === want)
  return lab ? { ok: true, lab } : { ok: false, error: 'lab-unknown' }
}
