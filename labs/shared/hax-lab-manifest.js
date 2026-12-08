// Check a Tier 1 lab manifest (/.well-known/hax-lab.json, specs/lab-embed.md).
// Plain ES module, no dependencies, for the browser and Node.
//
// validateManifest(manifest, manifestUrl) returns { ok, errors, warnings }.
// The lab's own addresses (url, versions, icon) must be on the manifest's
// origin. author.url and license.url are attribution links (kit-schema
// lineage shapes), so they only need to be https (or http on localhost).

import { isOrigin } from './hax-lab.js'

export const MANIFEST_PATH = '/.well-known/hax-lab.json'
/** The most entries needs.network may list: a lab that talks to more should say so another way. */
export const NETWORK_MAX = 20
const KNOWN = ['haxLab', 'id', 'name', 'description', 'icon', 'author', 'license', 'cost', 'version', 'url', 'versions', 'size', 'needs', 'protocol', 'goals']
const ID = /^[a-z0-9][a-z0-9-]{0,63}$/
const GOAL_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k)
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max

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

export function validateManifest(m, manifestUrl) {
  const errors = []
  const warnings = []
  const bad = (s) => errors.push(s)
  if (!isObj(m)) return { ok: false, errors: ['the manifest must be a JSON object'], warnings }
  const where = parseUrl(manifestUrl)
  const origin = where && isOrigin(where.origin) ? where.origin : ''
  if (!origin) bad('manifestUrl must be an https address (or http on localhost)')
  else if (where.pathname !== MANIFEST_PATH) warnings.push(`the manifest is usually served at ${MANIFEST_PATH}`)

  for (const k of Object.keys(m)) if (!KNOWN.includes(k)) warnings.push(`unknown field: ${k}`)
  if (m.haxLab !== 0) bad('haxLab must be 0')
  if (!(typeof m.id === 'string' && ID.test(m.id))) bad('id must be lower case letters, digits and dashes')
  if (!str(m.name, 120)) bad('name is required (up to 120 characters)')
  if (own(m, 'description') && !str(m.description, 500)) bad('description must be text (up to 500 characters)')
  if (!(typeof m.version === 'string' && SEMVER.test(m.version))) bad('version must look like 1.2.0')
  if (own(m, 'cost') && !str(m.cost, 40)) bad('cost must be short text, such as "free"')

  // the lab's own addresses: same origin as the manifest
  const sameOrigin = (field, value) => {
    const u = parseUrl(value)
    if (!u) return bad(`${field} must be an absolute URL`)
    if (origin && u.origin !== origin) bad(`${field} must be on the manifest's own origin (${origin}), got ${u.origin}`)
  }
  sameOrigin('url', m.url)
  if (own(m, 'icon')) sameOrigin('icon', m.icon)
  if (own(m, 'versions')) {
    if (typeof m.versions !== 'string' || !m.versions.includes('{version}')) bad('versions must be a URL with {version} in it')
    else sameOrigin('versions', m.versions.replaceAll('{version}', m.version || '0.0.0'))
  }

  // attribution: kit-schema lineage shapes
  const https = (field, value) => {
    const u = parseUrl(value)
    if (!u || !isOrigin(u.origin)) bad(`${field} must be an https URL (or http on localhost)`)
  }
  if (own(m, 'author')) {
    if (!isObj(m.author) || !str(m.author.name, 200)) bad('author must be { name, url }')
    else if (own(m.author, 'url')) https('author.url', m.author.url)
  }
  if (own(m, 'license')) {
    if (!isObj(m.license) || !str(m.license.id, 100)) bad('license must be { id, url }')
    else if (own(m.license, 'url')) https('license.url', m.license.url)
  }

  if (own(m, 'size')) {
    const s = m.size
    if (!isObj(s)) bad('size must be an object')
    else {
      if (own(s, 'minHeight') && !(Number.isInteger(s.minHeight) && s.minHeight > 0 && s.minHeight <= 10000)) bad('size.minHeight must be a whole number of pixels')
      if (own(s, 'aspect') && !(typeof s.aspect === 'string' && /^\d{1,3}:\d{1,3}$/.test(s.aspect))) bad('size.aspect must look like 16:9')
    }
  }
  if (own(m, 'needs')) {
    const n = m.needs
    if (!isObj(n)) bad('needs must be an object')
    else {
      if (own(n, 'network') && !(Array.isArray(n.network) && n.network.every((x) => x === 'self' || isOrigin(x)))) bad('needs.network must list "self" or origins')
      else if (own(n, 'network') && n.network.length > NETWORK_MAX) bad(`needs.network lists at most ${NETWORK_MAX} entries`)
      for (const k of ['localAI', 'camera']) if (own(n, k) && typeof n[k] !== 'boolean') bad(`needs.${k} must be true or false`)
    }
  }
  if (!(Array.isArray(m.protocol) && m.protocol.length && m.protocol.every((v) => Number.isInteger(v) && v > 0))) bad('protocol must list the protocol versions, such as [1]')
  if (own(m, 'goals')) {
    if (!Array.isArray(m.goals)) bad('goals must be a list')
    else {
      const seen = new Set()
      m.goals.forEach((g, i) => {
        if (!isObj(g) || typeof g.id !== 'string' || !GOAL_ID.test(g.id)) return bad(`goals[${i}].id is not a goal id`)
        if (!str(g.label, 200)) bad(`goals[${i}].label is required`)
        if (seen.has(g.id)) bad(`goals[${i}].id ${g.id} is listed twice`)
        seen.add(g.id)
      })
    }
  }
  return { ok: errors.length === 0, errors, warnings }
}
