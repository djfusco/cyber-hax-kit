// An instructor's Kit, in a link (docs/for-instructors.md).
//
// An instructor picks labs from the library, marks some as suggested, names
// the Kit and shares a link to the Cyber Kit Generator. The Kit lives only in
// the link's fragment, `#kit=<token>`, which browsers never send to a server:
// no server, no accounts, nothing stored, nothing sent.
//
// The token is base64url (no padding) of UTF-8 JSON, one object:
//   { "v": 1, "n": "<name>", "l": ["<lab id>", ...], "s": [<index into l>, ...] }
// v   the format's version, 1
// n   the Kit's name: one line of plain text (lab-schema's plain-text rules), up to 80 characters
// l   the labs, in the Kit's order: lab ids (lab-schema's id rule), unique, 1 to 100
// s   which of them are suggested, as indexes into l: unique, in order (required; may be empty)
// Every field is required, and only the spelling encodeKit writes is read
// (JSON.stringify, fields in this order), so a Kit has one token only.
//
// This is not a kit-schema Kit. It has no supplier, signature or trust, and
// nobody checks it: the wizard says it was made by an instructor and not
// checked by HAX. Anyone can write a link, so every read treats it as
// untrusted: the size is capped before decoding, the base64url and the JSON
// are strict, unknown fields are refused, and every value is checked. A link
// that fails any check is ignored as a whole, and the wizard is what it is
// without one.
//
// Pure functions (no DOM, no network), so the pages and the tests share them.

import { LAB_ID, LAB_ID_MAX, plainTextProblem } from '../labs/shared/catalog-validate.js'
import { parseStrictJson } from '../labs/shared/cyberalfred.js'

export const KIT_LINK_VERSION = 1
export const KIT_PARAM = 'kit'
export const KIT_FIELDS = Object.freeze(['v', 'n', 'l', 's'])
export const KIT_NAME_MAX = 80
export const KIT_LABS_MAX = 100
/** The longest token read, in characters, checked before anything is decoded. 100 labs with 64-character ids fit. */
export const KIT_TOKEN_MAX = 12000

const B64URL = /^[A-Za-z0-9_-]*$/
const SEPARATORS = /[\u2028\u2029]/

// Characters that hide, overlay or fake text: format, private-use and
// unassigned characters (this covers bidi, zero-width and tag characters),
// Hangul fillers, the combining grapheme joiner and the Mongolian vowel separator.
const HIDDEN = /[\p{Cf}\p{Co}\p{Cn}\u3164\u115f\u1160\uffa0\u034f\u180e\ufff9-\ufffb]/u
const STACKED_MARKS = /\p{M}{3,}/u
const VISIBLE = /[\p{L}\p{N}]/u
/** Words and marks that would make a Kit look checked or approved. Nobody checks a Kit. */
export const TRUST_CLAIM = /\bhax\b|certif|approv|verif|official|endorse|trusted|[\u2611\u2705\u2713\u2714\u2611\u{1F6E1}\u{1F3C5}\u{1F396}\u{1F947}\u2B50\u{1F31F}\u2605\u272A\u272F\u{1F512}\u{1F510}\u{1F511}]/iu

/** Why a Kit name is not one line of plain text up to 80 characters, or ''. */
export function kitNameProblem(name) {
  if (typeof name !== 'string' || !name.trim()) return 'is empty'
  if (SEPARATORS.test(name)) return 'holds a line separator'
  if (name.length > KIT_NAME_MAX) return `is too long (keep it to ${KIT_NAME_MAX} characters)`
  const plain = plainTextProblem(name, KIT_NAME_MAX)
  if (plain) return plain
  if (HIDDEN.test(name)) return 'holds a hidden or invisible character'
  if (STACKED_MARKS.test(name)) return 'stacks too many accents on one letter'
  if (!VISIBLE.test(name)) return 'needs at least one letter or digit'
  if (TRUST_CLAIM.test(name)) return "claims to be checked or approved. A Kit name can't claim to be checked or approved: nobody checks a Kit"
  return ''
}

/** How many skipped lab ids a note names; the rest are counted. */
export const MISSING_SHOWN = 5

/**
 * The note for labs a Kit names that the library doesn't have. At most five
 * ids are named; an id that reads like a claim of approval is only counted.
 * @param {string[]} missing
 * @returns {string} '' when nothing is missing
 */
export function missingNote(missing, verb = 'skipped') {
  const n = missing.length
  if (!n) return ''
  const named = missing.filter((id) => !TRUST_CLAIM.test(id)).slice(0, MISSING_SHOWN)
  const rest = n - named.length
  const head = `${n} lab${n === 1 ? '' : 's'} in this Kit ${n === 1 ? 'is' : 'are'} not in this library, so ${n === 1 ? 'it was' : 'they were'} ${verb}`
  if (!named.length) return `${head}.`
  return `${head}: ${named.join(', ')}${rest ? `, and ${rest} more` : ''}.`
}

/** Is this a lab id by lab-schema's rule (and the library's)? */
export const isLabId = (id) => typeof id === 'string' && id.length <= LAB_ID_MAX && LAB_ID.test(id)

function toBase64url(bytes) {
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64url(token) {
  if (!B64URL.test(token) || token.length % 4 === 1) return null
  let bin
  try {
    bin = atob(token.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (token.length % 4)) % 4))
  } catch {
    return null
  }
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  // only the canonical base64url spelling (decodeKit also requires canonical JSON)
  return toBase64url(bytes) === token ? bytes : null
}

/**
 * Check a Kit (what an instructor made, or what a link held). Pure.
 * @param {{ name: string, labs: string[], suggested: string[] }} kit
 * @returns {string[]} plain-language problems; [] when it is valid
 */
export function kitProblems(kit) {
  const problems = []
  if (!kit || typeof kit !== 'object') return ['is not a Kit.']
  const nameWhy = kitNameProblem(kit.name)
  if (nameWhy) problems.push(`The Kit's name ${nameWhy}.`)
  const labs = Array.isArray(kit.labs) ? kit.labs : null
  if (!labs || !labs.length) problems.push('A Kit needs at least one lab.')
  else if (labs.length > KIT_LABS_MAX) problems.push(`A Kit holds at most ${KIT_LABS_MAX} labs (this one has ${labs.length}).`)
  else {
    const seen = new Set()
    for (const id of labs) {
      if (!isLabId(id)) { problems.push('A lab id breaks the id rules (lower case letters, digits and dashes, up to 64 characters).'); break }
      if (seen.has(id)) { problems.push(`The lab ${id} is in the Kit twice.`); break }
      seen.add(id)
    }
    const sug = Array.isArray(kit.suggested) ? kit.suggested : null
    if (!sug) problems.push('The suggested labs must be a list.')
    else {
      const s = new Set()
      for (const id of sug) {
        if (!seen.has(id)) { problems.push('A suggested lab is not in the Kit.'); break }
        if (s.has(id)) { problems.push(`The lab ${id} is suggested twice.`); break }
        s.add(id)
      }
    }
  }
  return problems
}

/**
 * The token for a Kit. Throws when the Kit is not valid or the token would be too long.
 * @param {{ name: string, labs: string[], suggested: string[] }} kit
 * @returns {string}
 */
export function encodeKit(kit) {
  const problems = kitProblems(kit)
  if (problems.length) throw new Error(problems.join(' '))
  const index = new Map(kit.labs.map((id, i) => [id, i]))
  const s = kit.suggested.map((id) => index.get(id)).sort((a, b) => a - b)
  const token = toBase64url(new TextEncoder().encode(JSON.stringify({ v: KIT_LINK_VERSION, n: kit.name, l: kit.labs, s })))
  if (token.length > KIT_TOKEN_MAX) throw new Error(`The link would be too long (${token.length} characters; at most ${KIT_TOKEN_MAX}).`)
  return token
}

/**
 * A share link: the wizard's address with the Kit in its fragment. Any
 * fragment the address had is replaced.
 * @param {string} wizardUrl the Cyber Kit Generator's address
 */
export function kitLink(wizardUrl, kit) {
  const u = new URL(wizardUrl)
  u.hash = ''
  return `${u.href}#${KIT_PARAM}=${encodeKit(kit)}`
}

/**
 * Read a Kit token as untrusted input. Never throws.
 * @param {unknown} token
 * @returns {{ kit: null | { name: string, labs: string[], suggested: string[] }, problems: string[] }}
 */
export function decodeKit(token) {
  const no = (why) => ({ kit: null, problems: [why] })
  if (typeof token !== 'string') return no('The Kit link holds no Kit.')
  if (token.length > KIT_TOKEN_MAX) return no(`The Kit link is too long (more than ${KIT_TOKEN_MAX} characters).`)
  if (!token) return no('The Kit link holds no Kit.')
  const bytes = fromBase64url(token)
  if (!bytes) return no('The Kit link is not written the way this page writes one (base64url).')
  let text
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  } catch {
    return no('The Kit link is not UTF-8 text.')
  }
  let data
  try {
    data = parseStrictJson(text, 2, { integersOnly: true })
  } catch {
    return no('The Kit link is not valid JSON (or it has a field twice).')
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return no('The Kit link must hold one JSON object.')
  for (const k of Object.keys(data)) if (!KIT_FIELDS.includes(k)) return no(`The Kit link has a field this format doesn't have (${JSON.stringify(k).slice(0, 40)}).`)
  if (data.v !== KIT_LINK_VERSION) return no(typeof data.v === 'number' && Number.isInteger(data.v) && data.v > KIT_LINK_VERSION ? 'The Kit link is from a newer version of this page.' : 'The Kit link has no version this page reads (v must be 1).')
  if (!Array.isArray(data.l)) return no('The Kit link has no list of labs.')
  if (data.l.length > KIT_LABS_MAX) return no(`A Kit holds at most ${KIT_LABS_MAX} labs.`)
  if (!Array.isArray(data.s)) return no('The Kit link has no list of suggested labs (it may be empty).')
  const s = data.s
  if (s.length > data.l.length) return no('More labs are suggested than the Kit has.')
  const suggested = []
  let last = -1
  for (const i of s) {
    if (!Number.isInteger(i) || i < 0 || i >= data.l.length) return no('A suggested lab is not in the Kit.')
    if (i <= last) return no('The suggested labs must be listed once each, in order.')
    last = i
    suggested.push(data.l[i])
  }
  const kit = { name: data.n, labs: [...data.l], suggested }
  const problems = kitProblems(kit)
  if (problems.length) return { kit: null, problems }
  // one Kit, one token: the token must be exactly what encodeKit writes
  // (JSON.stringify's spelling, fields in order), so no two links look the same and differ
  let again = ''
  try {
    again = encodeKit(kit)
  } catch {
    again = ''
  }
  if (again !== token) return no('The Kit link is not written the way this page writes one.')
  return { kit, problems: [] }
}

/**
 * Read a page's fragment (location.hash). Only `#kit=<token>` holds a Kit; any
 * other fragment (none, or `#main` from the skip link) is not a Kit link.
 * @param {unknown} hash
 * @returns {{ present: boolean, kit: null | { name: string, labs: string[], suggested: string[] }, problems: string[] }}
 */
export function readKitFragment(hash) {
  const h = typeof hash === 'string' ? hash : ''
  const prefix = `#${KIT_PARAM}=`
  if (!h.startsWith(prefix)) return { present: false, kit: null, problems: [] }
  // the cap comes first: nothing longer is decoded
  if (h.length > prefix.length + KIT_TOKEN_MAX) return { present: true, kit: null, problems: [`The Kit link is too long (more than ${KIT_TOKEN_MAX} characters).`] }
  return { present: true, ...decodeKit(h.slice(prefix.length)) }
}

/**
 * Match a Kit to the library. Labs the library doesn't have are skipped and
 * listed. Linear in the size of the Kit and the library.
 * @param {{ labs: string[], suggested: string[] }} kit a valid Kit
 * @param {string[]} libraryIds the library's lab ids, in library order
 * @returns {{ labs: string[], suggested: string[], missing: string[], more: string[] }}
 *   labs (in the Kit's order), suggested, missing, and more: the rest of the library
 */
export function resolveKit(kit, libraryIds) {
  const library = new Set(libraryIds)
  const labs = kit.labs.filter((id) => library.has(id))
  const inKit = new Set(labs)
  const sug = new Set(kit.suggested)
  return {
    labs,
    suggested: labs.filter((id) => sug.has(id)),
    missing: kit.labs.filter((id) => !library.has(id)),
    more: libraryIds.filter((id) => !inKit.has(id)),
  }
}
