// Validate catalog labs (docs/learning-model.md). Pure: takes parsed lab
// objects, returns problems. Used by scripts/build-catalog.mjs and the tests.

import { answerForms, matchedHashes, normalizeAnswer, sha256hex, tokens } from './hash.js'
import { decideDeterministic, goalsOf } from './assess.js'
import { isLocalHost } from '../../vendor/lab-schema/rules.mjs'
import { COMPANIONS, EXERCISE_FILE, exerciseFileProblems, exerciseStrings, exerciseTextProblems, looksLikeStartLink, startLinkProblem } from './cyberalfred.js'

// tool: the kit's own tools (terminal, soc, cyberchef), none, or web: a web
// tool on its own site, at tool_url (lab-schema Tier 0: only a web address)
export const TOOLS = ['terminal', 'soc', 'cyberchef', 'web', 'none']
export const AI_PARTS = ['terminal', 'soc']
export const LEVELS = ['beginner', 'intermediate', 'advanced']
export const EVIDENCE = ['terminal', 'soc', 'answer']
export const KITS = ['cyber-kit-generator', 'cybersecurity-lab-kit']
/** The page sets in src/content (pages: builtin:<name>). A new lab uses pages: generated. */
export const BUILTIN_PAGES = Object.freeze(['linux-files', 'log-reading', 'crypto-basics', 'soc-ai', 'phishing', 'passwords', 'tabletop', 'tcp-handshake', 'real-splunk'])
const HEX = /^[0-9a-f]{64}$/

// The library entry (docs/adding-a-lab.md, "The library entry"): how a lab
// connects, what a student needs, its version, author and licence. Every lab
// connects in one of three ways:
//   page     no tool: everything is native HAX
//   window   a web tool shown in the page, in a frame (tool: terminal, soc, cyberchef)
//   program  something on the student's computer: the page links to it, never frames it
export const CONNECTIONS = ['page', 'window', 'program']
const CONNECTIONS_FOR_TOOL = { terminal: ['window'], soc: ['window'], cyberchef: ['window'], web: ['window'], none: ['page', 'program'] }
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
  // companion: an optional app on the student's computer that can report
  // results (docs/result-file.md). Only cyberalfred, only on a program lab.
  if (Object.hasOwn(lab, 'companion')) {
    if (!COMPANIONS.includes(lab.companion)) out.push(`companion ${shown(lab.companion)} is not one the kit knows. The only one is cyberalfred.`)
    else if (lab.connection !== 'program') out.push('companion is only for a program lab (connection: program): a companion app runs on the student\'s computer.')
  }
  return out
}

// ---------------------------------------------------------------- the least a lab must do
// docs/add-your-lab.md, "The least a tool must do". These are the rules that
// can be checked offline, from lab.yaml alone. scripts/check-lab.mjs runs
// them with the rest of validateCatalog, and with --online also reads a web
// tool's headers (tools/lab-tools/tool-headers.js).

/** A lab id: lower case letters, digits and single dashes. Inside lab-schema's id rule (up to 64 characters). */
export const LAB_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
export const LAB_ID_MAX = 64

/** Why a lab id is not one, or '' when it is. */
export function labIdProblem(id) {
  if (typeof id !== 'string' || !id) return 'is empty. Use lower case letters, digits and dashes, such as count-failed-sign-ins.'
  if (id.length > LAB_ID_MAX) return `is too long (${id.length} characters; keep it to ${LAB_ID_MAX}).`
  if (!LAB_ID.test(id)) return `must be lower case letters, digits and single dashes, starting and ending with a letter or digit, such as count-failed-sign-ins (found ${shown(id)}).`
  return ''
}

export const URL_MAX = 2000

/** Why a value is not a public https address, or '' when it is. */
export function httpsProblem(value) {
  if (typeof value !== 'string' || !value.trim()) return 'is empty'
  if (value.length > URL_MAX) return `is too long (${value.length} characters; keep it to ${URL_MAX})`
  if (/\s/.test(value)) return 'holds a space or a new line'
  let u
  try {
    u = new URL(value)
  } catch {
    return `${shown(value)} is not a web address. Write the whole address, starting with https://`
  }
  if (u.protocol !== 'https:') return `must start with https:// (found ${u.protocol}//). HAX sites are served over https, and browsers block plain http inside them`
  if (u.username || u.password) return 'carries a user name or password. Never put sign-in details in an address'
  if (isLocalHost(u.hostname)) return 'points at this computer or a local network. Students reach it from their own computers, so it must be on the public internet'
  return ''
}

/**
 * A lab's data files (a capture, a log): in the lab's files/ folder, listed
 * under files: in lab.yaml, and linked from page.html as files/<name>. The
 * Kit serves them from labs/files/<id>/ as downloads (application/octet-stream,
 * Content-Disposition: attachment, nosniff), never as pages.
 */
export const FILE_NAME = /^[a-z0-9][a-z0-9_-]*(?:\.[a-z0-9]+)+$/
export const FILE_MAX_BYTES = 5 * 1024 * 1024
export const FILES_MAX = 5
/** Kinds of file a browser would run or show as a page; a lab's files are data. */
export const FILE_REFUSED = Object.freeze(['html', 'htm', 'xhtml', 'xml', 'svg', 'js', 'mjs', 'cjs', 'css', 'wasm', 'php', 'sh', 'exe', 'bat', 'ps1', 'jar'])
/** Why a lab's data file name is not allowed, or ''. */
export function fileNameProblem(name) {
  if (typeof name !== 'string' || !FILE_NAME.test(name) || name.length > 80) return `${shown(name)} must be a plain file name: lower-case letters, digits, - and _, then an extension, such as capture.pcap`
  const ext = name.split('.').pop()
  if (FILE_REFUSED.includes(ext)) return `${name} is a .${ext} file, which a browser could run or show as a page. A lab's files are data: a capture, a log, a text file`
  return ''
}

/** Where the kit's own tools are, by default (src/data/facts.js KIT.defaultUrl). */
export const DEFAULT_KIT_ORIGIN = 'https://cyber-hax-kit.vercel.app'
/**
 * Hosting suffixes where every customer gets their own site (from the Public
 * Suffix List, the ones HAX sites and labs use). Under these the registrable
 * domain is one more label, so two customers are never the same site.
 */
export const SHARED_SUFFIXES = Object.freeze(['vercel.app', 'github.io', 'netlify.app', 'pages.dev', 'surge.sh', 'herokuapp.com', 'web.app', 'firebaseapp.com', 'onrender.com', 'glitch.me'])
/** Domains HAX sites live on. A tool on one of them would be the same site as the course (lab-schema, Security rules). */
export const HAX_SITE_DOMAINS = Object.freeze(['hax.cloud', 'haxtheweb.org', 'hax.psu.edu', 'psu.edu'])
/** The registrable domain ("site") of a host name: one label under a shared hosting suffix, else the last two labels. */
export function registrableDomain(host) {
  const h = String(host).toLowerCase().replace(/\.+$/, '')
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h) || h.startsWith('[')) return h
  const labels = h.split('.')
  const shared = SHARED_SUFFIXES.find((x) => h === x || h.endsWith(`.${x}`))
  const n = shared ? shared.split('.').length + 1 : 2
  return labels.slice(-n).join('.')
}
const under = (host, domain) => host === domain || host.endsWith(`.${domain}`)

/**
 * Why a web tool's address (tool_url) breaks the rules, or '' when it keeps them.
 * A tool lives on its own registrable domain: never the kit's own site, nor a
 * domain HAX sites live on.
 * @param {string} value
 * @param {{ kitOrigin?: string }} [opts] where the kit's tools are (LAB_ORIGIN); default cyber-hax-kit.vercel.app
 */
export function toolUrlProblem(value, opts = {}) {
  const why = httpsProblem(value)
  if (why) return why
  const u = new URL(value)
  if (u.pathname.startsWith('/.well-known/')) return 'is a .well-known file, not the tool. Give the address of the page the student works in'
  const host = u.hostname.toLowerCase().replace(/\.+$/, '')
  let kitHost = ''
  try {
    kitHost = new URL(opts.kitOrigin || DEFAULT_KIT_ORIGIN).hostname.toLowerCase()
  } catch { kitHost = new URL(DEFAULT_KIT_ORIGIN).hostname }
  if (registrableDomain(host) === registrableDomain(kitHost)) return `is on the kit's own site (${registrableDomain(kitHost)}). A tool from outside lives on its own registrable domain; the kit's own tools use tool: terminal, soc or cyberchef`
  const hax = HAX_SITE_DOMAINS.find((d) => under(host, d))
  if (hax) return `is on ${hax}, where HAX sites live. A tool must be on its own registrable domain, so its pages can't set cookies for the course sites (lab-schema, Security rules)`
  return ''
}

// Pages are made from lab.yaml's text as plain text (src/content/catalog-pages.js
// escapes it), so a tag would show as text. Everything around the tool is
// native HAX from the pinned registry; lab.yaml can't add elements.
const MARKUP = /<\s*[a-zA-Z!/?]/
/** The text fields of a lab that end up on its page, as [where, text]. */
export function pageTexts(lab) {
  if (!isObj(lab)) return []
  const goals = list(goalsOf(lab)).filter(isObj)
  return [
    ['title', lab.title], ['summary', lab.summary], ['instructions', lab.instructions], ['briefing', lab.briefing],
    ...list(lab.needs).map((x, i) => [`needs line ${i + 1}`, x]),
    ...goals.flatMap((g) => [[`goal ${g.id} title`, g.title], [`goal ${g.id} prompt`, g.prompt]]),
    ...list(lab.hints).filter(isObj).map((x) => [`hint for ${x.goal}`, x.text]),
    ...list(lab.final_questions).filter(isObj).map((q) => [`final question ${q.id}`, q.prompt]),
  ].filter(([, t]) => typeof t === 'string')
}
/** Text that holds HTML: the page shows it as text, so say so. */
export function markupProblems(lab) {
  return pageTexts(lab).filter(([, t]) => MARKUP.test(t)).map(([where]) => `${where} holds HTML (a < followed by a letter). The page is made from this text as plain text, so a tag would show as text. Write plain words; \`code\` and **bold** work.`)
}

/** Text new:lab writes for the author to replace. */
export const STARTER_MARK = 'Replace with'
/** Starter text from npm run new:lab that is still there. */
export function starterProblems(lab) {
  return pageTexts(lab).filter(([, t]) => t.includes(STARTER_MARK)).map(([where]) => `${where} is still the starter text from new:lab. Write your own.`)
}

// What an exercise (catalog/**/exercise.html, a <cyber-lab>) may be made of:
// the Kit's lab elements and plain HTML. The page around it is built by the kit.
export const EXERCISE_TAGS = Object.freeze(new Set(['cyber-lab', 'cyber-lab-goal', 'details', 'summary', 'p', 'h3', 'a', 'code', 'em', 'strong', 'ul', 'ol', 'li', 'br']))
/** Elements in an exercise that are not allowed there. */
export function exerciseTagProblems(html) {
  const tags = [...String(html || '').matchAll(/<([a-zA-Z][a-zA-Z0-9-]*)[\s>/]/g)].map((m) => m[1].toLowerCase())
  return [...new Set(tags.filter((t) => !EXERCISE_TAGS.has(t)))].map((t) => `holds <${t}>, which an exercise may not use. Use only ${[...EXERCISE_TAGS].map((x) => `<${x}>`).join(' ')}.`)
}


// ---------------------------------------------------------------- page.html
// A library lab's page (pages: html): the shared lab layout
// (catalog/templates/cyber-lab-page.html) filled in, written in HAX and saved
// beside lab.yaml. The kit puts the lab itself (the runner, or the exercise,
// and a web tool) in it, just before "Briefing and steps", so the page holds
// no frame of its own. Native HAX only: elements from the pinned registry
// (vendor/hax-registry) that the kit itself writes, and plain HTML.

/** HAX elements a lab page may use. Each is in the pinned registry (a test checks). No iframe-loader: the kit adds the only frames. */
export const PAGE_HAX_ELEMENTS = Object.freeze(new Set(['a11y-collapse', 'code-sample', 'ddd-steps-list', 'ddd-steps-list-item', 'lrndesign-sidenote', 'mark-the-words', 'media-image', 'multiple-choice', 'self-check', 'short-answer-question', 'simple-cta', 'sorting-question', 'stop-note']))
/** Plain HTML a lab page may use. */
export const PAGE_HTML_ELEMENTS = Object.freeze(new Set(['a', 'br', 'caption', 'code', 'details', 'div', 'em', 'h3', 'h2', 'input', 'li', 'ol', 'p', 'strong', 'summary', 'table', 'tbody', 'td', 'template', 'th', 'thead', 'tr', 'ul']))
/** The sections every lab page has, in this order (src/content/catalog-pages.js labPage). */
export const PAGE_SECTIONS = Object.freeze(['What you need', 'The lab', 'Briefing and steps', 'Hints', 'Look back'])
/** Where the kit puts the lab itself: just before this section. */
export const LAB_GOES_BEFORE = 'Briefing and steps'
export const PAGE_MAX = 100000
/** What the "What you need" line says for each connection (src/kit.js CONNECTIONS labels). */
export const CONNECTION_LABELS = Object.freeze({ page: 'In the page.', window: 'A web tool in the page.', program: 'A program on your computer.' })
/**
 * The attributes each allowed element may carry: 'text', 'flag' (no value
 * needed), 'url', or a list of the values allowed. Any other attribute is
 * refused. slot is allowed everywhere (HAX's own slots).
 */
export const PAGE_ATTRS = Object.freeze({
  a: { href: 'url', target: ['_blank'], rel: ['noopener noreferrer', 'noreferrer', 'noopener'] },
  'a11y-collapse': { heading: 'text', 'heading-button': 'flag', expanded: 'flag' },
  'code-sample': { 'copy-clipboard-button': 'flag', type: 'text' },
  template: { 'preserve-content': 'text' },
  'ddd-steps-list': {},
  'ddd-steps-list-item': { step: 'text', title: 'text' },
  'lrndesign-sidenote': { label: 'text', icon: 'text' },
  'mark-the-words': { question: 'text', statement: 'text' },
  'media-image': { source: 'image', alt: 'text', caption: 'text' },
  'multiple-choice': { question: 'text', 'single-option': 'flag', randomize: 'flag' },
  input: { type: ['checkbox'], value: 'text', 'data-correct': ['true'] },
  'self-check': { title: 'text' },
  'short-answer-question': { question: 'text' },
  'simple-cta': { link: 'url', label: 'text' },
  'sorting-question': { question: 'text' },
  'stop-note': { status: ['info', 'tip', 'warning', 'success', 'new', 'stop'], title: 'text', url: 'url' },
  th: { scope: ['col', 'row'] },
})
const GLOBAL_ATTRS = Object.freeze({ slot: 'text' })
const TAG = /<([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^\s"'=<>`/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*\/?>/y
const CLOSE = /<\/([a-zA-Z][a-zA-Z0-9-]*)\s*>/y
const ATTR = /([^\s"'=<>`/]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s"'=<>`]+))?/g
const unq = (v) => (v && (v[0] === '"' || v[0] === "'") ? v.slice(1, -1) : v || '')
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", nbsp: ' ' }
/** Decode the entities HAX writes (named few, and numeric). */
export const decodeEntities = (t) => String(t).replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z0-9]{2,8});/gi, (all, e) => {
  const k = e.toLowerCase()
  if (Object.hasOwn(ENT, k)) return ENT[k]
  const n = k.startsWith('#x') ? parseInt(k.slice(2), 16) : k.startsWith('#') ? parseInt(k.slice(1), 10) : NaN
  return Number.isInteger(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : all
})

/**
 * Why a link or source in a page is not allowed, or ''. Allowed: an https
 * address on the public internet, a page of the same site (such as
 * my-notebook or files/capture.pcap) and a #part. Fail closed: no space or
 * hidden character anywhere, no backslash, and no character reference but
 * &amp; (and that only after the address has started), so nothing can spell
 * a scheme the check doesn't see.
 */
export function pageUrlProblem(value) {
  const raw = String(value == null ? '' : value)
  if (/[\u0000-\u0020\u007f-\u00a0\u1680\u2000-\u200f\u2028-\u202f\u205f-\u206f\u3000\ufeff]/.test(raw)) return 'holds a space, tab or hidden character. Write the address with none'
  if (raw.includes('\\')) return 'holds a backslash. Use / in addresses'
  if (/&(?!amp;)/i.test(raw)) return 'holds an HTML character reference (&...). Write the address plainly; only &amp; is allowed, between query parts'
  const head = raw.split(/[/?#]/)[0]
  if (head.includes('&')) return 'has &amp; before the address starts. Write the address plainly'
  const v = raw.replace(/&amp;/gi, '&')
  if (!v || v.startsWith('#')) return ''
  if (v.startsWith('//')) return 'starts with //. Write the whole address, starting with https://'
  const colon = v.indexOf(':')
  const stop = v.search(/[/?#]/)
  if (colon === -1 || (stop !== -1 && stop < colon)) return '' // a page in the same site
  const scheme = v.slice(0, colon).toLowerCase()
  if (scheme !== 'https') return `uses ${scheme ? `${scheme}:` : 'a scheme'}, which a lab page may not. Use an https:// address, or a page of the site`
  const why = httpsProblem(v)
  return why ? `${why}` : ''
}

/** Image kinds a lab's files/ may hold for a page to show (never svg, which can carry code). */
export const IMAGE_TYPES = Object.freeze(['png', 'jpg', 'jpeg', 'webp', 'gif'])
/**
 * Why an image source is not allowed, or ''. A page shows only the lab's own
 * image files (files/<name>.png) or a page of the site: an image from another
 * host would load as the page opens, and could track who reads it.
 */
export function imageSourceProblem(value) {
  const why = pageUrlProblem(value)
  if (why) return why
  const v = String(value)
  if (!v || v.startsWith('#') || /^https:/i.test(v)) return 'is an image from another site, which would load as the page opens. Put the image in the lab\'s files/ folder and use files/<name>'
  if (/^files\//.test(v) && !IMAGE_TYPES.includes(v.split('.').pop().toLowerCase())) return `is not an image the page may show. Use a ${IMAGE_TYPES.join(', ')} file in files/`
  return ''
}

/**
 * Read a page's tags, fail closed: anything that looks like a tag but can't
 * be read is a problem, and so is a comment.
 * Reading goes on after each tag's end, so nothing in an attribute value is
 * read as a tag; a < or > in a value is a problem.
 * @returns {{ tags: {name: string, attrs: [string, string][], close: boolean, selfClose: boolean, at: number, end: number}[], problems: string[] }}
 */
export function readTags(html) {
  const tags = []
  const problems = []
  const text = String(html)
  for (let i = text.indexOf('<'); i !== -1; i = text.indexOf('<', i + 1)) {
    const next = text[i + 1] || ''
    if (text.startsWith('<!--', i)) {
      problems.push('holds an HTML comment (<!-- -->). Remove it: comments are kept out of lab pages.')
      continue
    }
    if (next === '!' || next === '?') {
      problems.push(`holds ${JSON.stringify(text.slice(i, i + 12))}, which a lab page may not. Remove it.`)
      continue
    }
    if (next === '/') {
      CLOSE.lastIndex = i
      const m = CLOSE.exec(text)
      if (m) {
        tags.push({ name: m[1].toLowerCase(), attrs: [], close: true, selfClose: false, at: i, end: i + m[0].length })
        i += m[0].length - 1
      } else problems.push(`has a closing tag that can't be read near ${JSON.stringify(text.slice(i, i + 30))}.`)
      continue
    }
    if (!/[a-zA-Z]/.test(next)) continue // a < in text, such as 3 < 4
    TAG.lastIndex = i
    const m = TAG.exec(text)
    if (!m) {
      problems.push(`has a tag that can't be read near ${JSON.stringify(text.slice(i, i + 30))}. Check its quotes.`)
      continue
    }
    const attrs = [...m[2].matchAll(ATTR)].map((a) => [a[1].toLowerCase(), unq(a[2])])
    const name = m[1].toLowerCase()
    for (const [an, av] of attrs) if (/[<>]/.test(av)) problems.push(`<${name}> ${an}= holds < or >. Write them as &lt; and &gt;, or leave them out.`)
    tags.push({ name, attrs, close: false, selfClose: m[0].endsWith('/>'), at: i, end: i + m[0].length })
    i += m[0].length - 1
  }
  return { tags, problems }
}

/** The page's words as a person reads them: tags out, entities decoded, spaces collapsed. */
export function pageText(html) {
  return decodeEntities(String(html).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim()
}

/** Elements with no closing tag. */
export const VOID_ELEMENTS = Object.freeze(new Set(['br', 'input']))

/**
 * Walk a page's tags as a tree: every opened tag closed, properly nested, and
 * no /> on an element that needs a closing tag. Returns the problems, and the
 * level 2 headings, with where each starts and whether it is at the top level
 * (not inside another element), which is where a section heading must be.
 * @returns {{ problems: string[], headings: { text: string, at: number, top: boolean }[] }}
 */
export function pageTree(html) {
  const { tags } = readTags(html)
  const problems = []
  const headings = []
  const stack = []
  for (const t of tags) {
    if (!t.close) {
      if (VOID_ELEMENTS.has(t.name)) continue
      if (t.selfClose) {
        problems.push(`writes <${t.name} ... />. Only ${[...VOID_ELEMENTS].join(' and ')} may end in />; write <${t.name}>...</${t.name}>.`)
        continue
      }
      stack.push(t)
      continue
    }
    if (VOID_ELEMENTS.has(t.name)) {
      problems.push(`has </${t.name}>, but <${t.name}> has no closing tag. Remove it.`)
      continue
    }
    const top = stack.at(-1)
    if (top && top.name === t.name) {
      stack.pop()
      if (t.name === 'h2') headings.push({ text: pageText(String(html).slice(top.end, t.at)), at: top.at, top: stack.length === 0 })
      continue
    }
    const open = stack.map((x) => x.name).lastIndexOf(t.name)
    if (open === -1) problems.push(`has </${t.name}> with no <${t.name}> open. Remove it, or open the tag.`)
    else {
      problems.push(`closes </${t.name}> while <${top.name}> is still open. Close <${top.name}> first.`)
      stack.length = open
    }
  }
  for (const t of stack) problems.push(`never closes <${t.name}>. Add </${t.name}>.`)
  return { problems, headings }
}

/** Where a section's heading starts: a top-level <h2> with just that text, or -1. */
export function sectionAt(html, name) {
  const h = pageTree(html).headings.find((x) => x.top && x.text === name)
  return h ? h.at : -1
}

/**
 * Check a lab's page.html. Pure and synchronous; pageLeakProblems checks answers.
 * @param {string} html
 * @param {object} lab its lab.yaml
 * @returns {string[]} plain-language problems, each about page.html
 */
export function pageHtmlProblems(html, lab, opts = {}) {
  if (typeof html !== 'string' || !html.trim()) return ['is empty. Start from the shared layout: npm run new:lab writes one.']
  if (html.length > PAGE_MAX) return [`is too long (${html.length} characters; keep it under ${PAGE_MAX}).`]
  const out = []
  const { tags, problems } = readTags(html)
  out.push(...problems)
  const badTags = new Set()
  for (const t of tags) {
    if (!PAGE_HAX_ELEMENTS.has(t.name) && !PAGE_HTML_ELEMENTS.has(t.name)) badTags.add(t.name)
    if (t.close) continue
    const allowed = { ...GLOBAL_ATTRS, ...(PAGE_ATTRS[t.name] || {}) }
    const seen = new Set()
    for (const [name, value] of t.attrs) {
      if (seen.has(name)) out.push(`<${t.name}> has ${name}= twice. Keep one.`)
      seen.add(name)
      const kind = Object.hasOwn(allowed, name) ? allowed[name] : null
      if (!kind) {
        if (/^on/.test(name)) out.push(`<${t.name}> has ${name}=, an event handler. Lab pages carry no code: remove it.`)
        else if (name === 'style') out.push(`<${t.name}> has style=. Remove it: DDD styles the page.`)
        else out.push(`<${t.name}> has ${name}=, which a lab page may not use. ${Object.keys(allowed).length > 1 ? `<${t.name}> may have ${Object.keys(allowed).join(', ')}.` : `<${t.name}> takes no attributes but slot.`}`)
      } else if (kind === 'url' && t.name === 'a' && name === 'href' && looksLikeStartLink(value)) {
        // the one plain http address a page may hold: a cyberAlfred start link, checked exactly
        const why = startLinkProblem(value, lab, opts.kitOrigin)
        if (why) out.push(`<a> href=${JSON.stringify(value.slice(0, 60))} ${why}.`)
      } else if (kind === 'url') {
        const why = pageUrlProblem(value)
        if (why) out.push(`<${t.name}> ${name}=${JSON.stringify(value.slice(0, 60))} ${why}.`)
        else if (/^files\//.test(value) && isObj(lab) && !list(lab.files).includes(value.slice(6))) out.push(`<${t.name}> ${name}="${value}" links a file lab.yaml doesn't list. Put the file in the lab's files/ folder and list it under files: in lab.yaml.`)
      } else if (kind === 'image') {
        const why = imageSourceProblem(value)
        if (why) out.push(`<${t.name}> ${name}=${JSON.stringify(value.slice(0, 60))} ${why}.`)
        else if (/^files\//.test(value) && isObj(lab) && !list(lab.files).includes(value.slice(6))) out.push(`<${t.name}> ${name}="${value}" links a file lab.yaml doesn't list. Put the file in the lab's files/ folder and list it under files: in lab.yaml.`)
      } else if (Array.isArray(kind) && !kind.includes(value)) out.push(`<${t.name}> ${name}=${JSON.stringify(value.slice(0, 40))} must be one of ${kind.join(', ')}.`)
    }
  }
  for (const name of badTags) {
    out.push(name === 'iframe-loader' || name === 'iframe'
      ? `holds <${name}>. A lab page has no frame of its own: the kit adds the lab (and a web tool, from tool_url) when it builds a site. Remove it.`
      : `holds <${name}>, which a lab page may not use. Use the HAX blocks ${[...PAGE_HAX_ELEMENTS].join(', ')}, and plain text, lists, links, tables and headings. Ask in your pull request if you need another block from the HAX registry.`)
  }
  // every tag closed and nested, then the shared layout's sections: top-level
  // level 2 headings, once each, in order (the kit puts the lab before one)
  const tree = pageTree(html)
  out.push(...tree.problems)
  const at = []
  for (const name of PAGE_SECTIONS) {
    const found = tree.headings.filter((x) => x.text === name)
    const top = found.filter((x) => x.top)
    if (found.length > top.length) out.push(`has the "${name}" heading inside another element. Section headings sit at the top of the page, not in a block.`)
    if (!top.length) out.push(`has no "${name}" section. Every lab page has ${PAGE_SECTIONS.join(', ')}, as level 2 headings, in that order.`)
    else if (top.length > 1) out.push(`has the "${name}" heading ${top.length} times. Keep one.`)
    at.push(top.length ? top[0].at : -1)
  }
  if (at.every((x) => x >= 0) && at.some((x, i) => i > 0 && x < at[i - 1])) out.push(`has its sections out of order. Keep them as ${PAGE_SECTIONS.join(', ')}.`)
  // What you need: honest, and the same as lab.yaml
  if (isObj(lab) && at[0] >= 0 && at[1] > at[0]) {
    const need = pageText(html.slice(at[0], at[1]))
    const mine = CONNECTION_LABELS[lab.connection]
    if (mine && !need.includes(mine)) out.push(`"What you need" must say "${mine}" (the lab's connection is ${lab.connection}).`)
    for (const [c, label] of Object.entries(CONNECTION_LABELS)) if (c !== lab.connection && need.includes(label)) out.push(`"What you need" says "${label}", but the lab's connection is ${lab.connection}. Keep only "${mine}".`)
    for (const n of list(lab.needs)) if (typeof n === 'string' && !need.includes(pageText(n))) out.push(`"What you need" must list "${n}", as lab.yaml's needs does, so the page and the pickers say the same.`)
  }
  // a program lab: how to set it up and open it, in The lab, as steps
  if (isObj(lab) && lab.connection === 'program' && at[1] >= 0 && at[2] > at[1]) {
    const part = html.slice(at[1], at[2])
    if (!/<ol\b/i.test(part)) out.push('"The lab" must say, as numbered steps, how to get the program and open the lab in it (a program lab).')
  }
  return out
}

/**
 * Check a lab's public cyberAlfred exercise file (cyberalfred.yaml, beside
 * lab.yaml): its text, its fields, and no answer in any of its values.
 * @param {string} text the file
 * @param {object} lab its lab.yaml
 * @param {{ load: Function, JSON_SCHEMA: object }} yaml js-yaml
 * @returns {Promise<string[]>} problems, each about cyberalfred.yaml
 */
export async function exerciseFileCheck(text, lab, yaml) {
  if (typeof text !== 'string' || !text.trim()) return ['is empty.']
  const out = exerciseTextProblems(text)
  let file
  try {
    file = yaml.load(text, { schema: yaml.JSON_SCHEMA, json: false })
  } catch (e) {
    return [...out, `is not valid YAML${e && e.mark ? ` near line ${e.mark.line + 1}` : ''}.`]
  }
  out.push(...exerciseFileProblems(file, lab))
  const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const html = exerciseStrings(file).map((t) => `<p>${esc(t)}</p>`).join('\n')
  for (const why of await pageLeakProblems(html, lab)) out.push(why.replace(/^holds/, 'holds').replace('the page shows, not even in its own data, a practice question or a hint', 'the exercise file says, since it is public'))
  return out
}

/** Every reading of a page's words an answer could hide in: tokens, runs of up to 4 words, and their answer forms. */
function pageCandidates(html) {
  const { tags } = readTags(html)
  const values = tags.flatMap((t) => t.attrs.map(([, v]) => decodeEntities(v)))
  const text = `${pageText(html)} ${values.join(' ')}`
  const out = new Set(tokens(text))
  const words = text.split(/\s+/).filter(Boolean)
  for (let n = 1; n <= 4; n++) for (let i = 0; i + n <= words.length; i++) out.add(normalizeAnswer(words.slice(i, i + n).join(' ')))
  for (const t of [...out]) for (const f of answerForms(t)) out.add(f)
  return out
}

/**
 * A goal's answer in its own page is a leak: answers never go in pages. Every
 * hash of the lab (answers and indicators) is checked against every word,
 * attribute and run of words of the page.
 * @returns {Promise<string[]>}
 */
export async function pageLeakProblems(html, lab) {
  if (!isObj(lab) || typeof html !== 'string') return []
  const byHash = new Map()
  for (const g of list(goalsOf(lab)).filter(isObj)) for (const h of [].concat(g.answer_sha256 || [], (g.indicators && g.indicators.sha256) || [])) byHash.set(h, g.id)
  if (!byHash.size) return []
  const hit = new Set()
  for (const t of pageCandidates(html)) {
    const g = byHash.get(await sha256hex(`${lab.id}:${t}`))
    if (g) hit.add(g)
  }
  return [...hit].map((g) => `holds the answer to goal ${g}. An answer can't be anything the page shows, not even in its own data, a practice question or a hint. Ask for something the student works out (a count, a conclusion) or finds in the tool or program, not a value they can copy from the page.`)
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
 * @param {{ builtinPages: string[], datasets: string[], pages?: Record<string, string> }} known
 *   pages: each pages: html lab's page.html, by id; without it page.html is not checked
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
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(lab.id || '')) bad(lab, `id ${labIdProblem(lab.id)}`)
    if (ids.has(lab.id)) bad(lab, 'duplicate id')
    ids.add(lab.id)
    if (!['skill', 'mission'].includes(lab.kind)) bad(lab, 'kind must be skill or mission. A skill teaches one thing step by step; a mission is a problem to solve (it also needs a briefing and final questions).')
    for (const problem of libraryProblems(lab)) bad(lab, problem)
    // the least a lab must do: a web tool's address, a program's steps, plain page text
    if (lab.tool === 'web') {
      if (lab.tool_url === undefined || lab.tool_url === null) bad(lab, 'tool_url is missing. A web tool (tool: web) needs the https address of the page the student works in.')
      else {
        const why = toolUrlProblem(lab.tool_url, { kitOrigin: known.kitOrigin })
        if (why) bad(lab, `tool_url ${why}.`)
      }
    } else if (lab.tool_url !== undefined) bad(lab, `tool_url is only for a web tool on its own site (tool: web). Remove it, or set tool: web.`)
    // page.html is checked when the caller read the files (known.pages: build-catalog, check:lab)
    if (lab.pages === 'html' && known.pages) {
      const html = Object.hasOwn(known.pages, lab.id) ? known.pages[lab.id] : undefined
      if (html === undefined) bad(lab, 'page.html is missing, and lab.yaml says pages: html. Put the page beside lab.yaml; npm run new:lab writes a starter one, from the shared layout.')
      else {
        for (const problem of pageHtmlProblems(html, lab, { kitOrigin: known.kitOrigin })) bad(lab, `page.html ${problem}`)
        for (const problem of await pageLeakProblems(html, lab)) bad(lab, `page.html ${problem}`)
      }
    }
    // a companion's public exercise file, checked when the caller read the files (known.exerciseFiles)
    if (lab.companion !== undefined && known.exerciseFiles) {
      const text = Object.hasOwn(known.exerciseFiles, lab.id) ? known.exerciseFiles[lab.id] : undefined
      if (text === undefined) bad(lab, `${EXERCISE_FILE} is missing, and lab.yaml says companion: ${lab.companion}. Put the public exercise file beside lab.yaml (docs/result-file.md).`)
      else for (const problem of await exerciseFileCheck(text, lab, known.yaml)) bad(lab, `${EXERCISE_FILE} ${problem}`)
    }
    if (lab.files !== undefined) {
      if (!Array.isArray(lab.files) || !lab.files.length || lab.files.length > FILES_MAX) bad(lab, `files must be a list of 1 to ${FILES_MAX} file names in the lab's files/ folder, such as files: [capture.pcap].`)
      else {
        for (const f of lab.files) { const why = fileNameProblem(f); if (why) bad(lab, `files: ${why}.`) }
        if (new Set(lab.files).size !== lab.files.length) bad(lab, 'files lists a file twice.')
      }
    }
    if (lab.connection === 'program' && lab.pages === 'generated') bad(lab, 'a program lab\'s page must say how to get the program and open the lab, and a generated page can\'t. Use pages: html, with a page.html beside lab.yaml (docs/add-your-lab.md).')
    for (const problem of markupProblems(lab)) bad(lab, problem)
    for (const f of ['title', 'summary', 'instructions']) if (!isStr(lab[f])) bad(lab, `${f} is required. Write it as plain text in lab.yaml.`)
    if (!LEVELS.includes(lab.level)) bad(lab, `level must be one of ${LEVELS.join(', ')} (found ${shown(lab.level)}).`)
    if (!Number.isInteger(lab.minutes) || lab.minutes < 1) bad(lab, `minutes must be a whole number of minutes, such as minutes: 20 (found ${shown(lab.minutes)}).`)
    if (!TOOLS.includes(lab.tool)) bad(lab, `tool must be one of ${TOOLS.join(', ')} (found ${shown(lab.tool)}). Use none for a page or program lab, and web with tool_url for a web tool on its own site.`)
    if (!(lab.pages === 'generated' || lab.pages === 'html' || (typeof lab.pages === 'string' && lab.pages.startsWith('builtin:') && known.builtinPages.includes(lab.pages.slice(8))))) bad(lab, `pages must be html, generated or builtin:<known page set> (found ${shown(lab.pages)}). A new lab uses pages: html: its page is page.html, beside lab.yaml.`)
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
        if (!hashes.length || !hashes.every((h) => HEX.test(h))) bad(lab, `${where}: answer_sha256 must be sha256 hex. Make one per accepted answer: node scripts/hash-answer.mjs ${lab.id} "<answer>"`)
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
    // a program lab runs on the student's computer, so nothing reports from it: it takes back typed answers
    if (lab.connection === 'program') {
      for (const g of goals) if (g.evidence !== 'answer') bad(lab, `goal ${g.id}: a program lab takes back typed answers, so every goal needs evidence: answer, a prompt and answer_sha256. A companion app's result file (docs/result-file.md) is shown beside the typed answers, never instead of them.`)
    }
    if (needsAi && !AI_PARTS.includes(lab.ai_part)) bad(lab, `some goals need AI to assess, so ai_part must be one of ${AI_PARTS.join(', ')}`)
    if (lab.kind === 'skill' && !(Number.isFinite(lab.pass_score) && lab.pass_score > 0 && lab.pass_score <= 100)) bad(lab, 'pass_score must be between 1 and 100')
    if (lab.kind === 'mission') {
      if (!isStr(lab.briefing)) bad(lab, 'a mission needs a briefing')
      if (lab.tool === 'soc' && !known.datasets.includes(lab.dataset)) bad(lab, `dataset must be one of ${known.datasets.join(', ')}`)
      if (!Array.isArray(lab.final_questions) || !lab.final_questions.length || !lab.final_questions.every((q) => isObj(q) && GOAL_ID.test(q.id || '') && isStr(q.prompt))) bad(lab, 'a mission needs final_questions, each with an id (lower case letters, digits, - and _) and a prompt. Give each milestone the student answers a question with the same id.')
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
