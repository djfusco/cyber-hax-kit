#!/usr/bin/env node
// kit-check: the automated checks for a file Kit (a plugin of `kind: pack`).
//
// It does not re-check what HAX already checks. The `plugin-check` step runs
// hax-plugin-check from haxtheweb/haxcms-plugins (pinned in package.json):
// its manifest layer (hax-plugin-validate: plugin.yaml, the skeleton against
// json-outline-schema, `choices` against skeleton-choices.schema.json,
// README and AGENTS.md), its targets layer and, when the Kit has front-end
// code, its frontend layer (axe). The other steps are only what a Kit adds,
// as Bryan agreed on haxtheweb/issues#3463 (2026-12-13):
//
//   declarative  kind: pack; no src/, no frontend/dist, no code files; no
//                scripts, inline handlers or javascript: URLs in page content
//   hax-shipped  only plugins, elements and themes HAX ships are named
//   licence      present, and allows derivatives (ND refused); ShareAlike warns
//   lineage      lineage.json valid against kit-schema's lineage schema
//   secrets      no keys or personal details in any file
//   skeleton     at least one skeleton, validated; placeholders name a choice
//   test-site    a site laid out from each skeleton, checked by HAX's own
//                hax-site-check (structural: createSite is not run)
//   a11y         the frontend layer when it applies; content a11y is a TODO
//   docs         README.md, AGENTS.md and CHANGELOG.md
//
// Usage: node tools/kit-check/kit-check.mjs [--json] [<pack folder> ...]
// (default: every folder in packs/). Exit 1 when any step has an error.
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import Ajv2020 from 'ajv/dist/2020.js'
import yaml from 'js-yaml'
import '../../vendor/hax-site-check.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..', '..')
const require = createRequire(import.meta.url)
const SPEC = path.dirname(require.resolve('@haxtheweb/haxcms-plugin-spec/package.json'))
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))

// ---------------------------------------------------------------- reference data

/** Plugins HAX ships: the spec package's optional-plugins/ and core-plugins/. */
export function shippedPlugins() {
  const ids = new Set()
  for (const tier of ['core-plugins', 'optional-plugins']) {
    const dir = path.join(SPEC, tier)
    if (!fs.existsSync(dir)) continue
    for (const name of fs.readdirSync(dir)) if (fs.existsSync(path.join(dir, name, 'plugin.yaml'))) ids.add(name)
  }
  return ids
}
/** Elements and themes HAX ships (vendor/hax-registry, pinned). */
export const HAX_REGISTRY = readJson(path.join(root, 'vendor', 'hax-registry', 'wc-registry.json'))

const ajv = new Ajv2020({ allErrors: true, strict: false })
ajv.addFormat('uri', (s) => { try { return !!new URL(s) } catch { return false } })
ajv.addFormat('date', /^\d{4}-\d{2}-\d{2}$/)
const validateLineage = ajv.compile(readJson(path.join(root, 'vendor', 'kit-schema', 'lineage.schema.json')))

// ---------------------------------------------------------------- helpers

const SKIP_DIRS = new Set(['node_modules', '.git'])
function walk(dir, base = dir) {
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (SKIP_DIRS.has(e.name)) return []
    const p = path.join(dir, e.name)
    return e.isDirectory() ? walk(p, base) : [path.relative(base, p).split(path.sep).join('/')]
  })
}
const isBinary = (buf) => buf.subarray(0, 8000).includes(0)

/** A step's result. status: pass, warn, fail, skip or todo. */
function step(id, title) {
  const r = { id, title, status: 'pass', errors: [], warnings: [], notes: [] }
  r.error = (m) => r.errors.push(m)
  r.warn = (m) => r.warnings.push(m)
  r.note = (m) => r.notes.push(m)
  r.done = (status) => {
    r.status = status || (r.errors.length ? 'fail' : r.warnings.length ? 'warn' : 'pass')
    delete r.error; delete r.warn; delete r.note; delete r.done
    return r
  }
  return r
}

// Licences. ids are SPDX (plugin.yaml, lineage) or HAXcms codes (site.license: by, by-sa, by-nd ...).
const isNoDerivatives = (id) => /(^|[-_ ])ND([-_ .]|$)/i.test(id) || /noderiv/i.test(id)
const isShareAlike = (id) => /(^|[-_ ])SA([-_ .]|$)/i.test(id) || /sharealike/i.test(id)
const isCopyleft = (id) => /^(A|L)?GPL-/i.test(id)
const NOT_OPEN = /^(UNLICENSED|proprietary|all[- ]rights[- ]reserved|none|SEE LICENSE IN .*)$/i
// Known SPDX ids a Kit may use (they allow derivatives). Anything else warns.
const KNOWN_OPEN = /^(Apache-2\.0|MIT|MIT-0|ISC|BSD-[23]-Clause|0BSD|Unlicense|CC0-1\.0|CC-BY-[1-4]\.0|CC-BY-SA-[1-4]\.0|CC-BY-NC-[1-4]\.0|CC-BY-NC-SA-[1-4]\.0|MPL-2\.0|(A|L)?GPL-[23]\.0(-only|-or-later)?|LGPL-2\.1(-only|-or-later)?)$/i

// Keys and personal details. Each pattern names what it found; the value is never printed.
const SECRET_PATTERNS = [
  ['a private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['an AWS access key id', /\b(AKIA|ASIA)[0-9A-Z]{16}\b/],
  ['a GitHub token', /\b(gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})\b/],
  ['an OpenAI or OpenRouter key', /\bsk-(or-v1-|proj-|ant-)?[A-Za-z0-9_-]{20,}\b/],
  ['a Slack token', /\bxox[abposr]-[A-Za-z0-9-]{10,}\b/],
  ['a Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['a Stripe live key', /\b(sk|rk)_live_[0-9A-Za-z]{16,}\b/],
  ['a JSON Web Token', /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/],
  ['a key or password assigned a value', /\b(api[_-]?key|secret|access[_-]?token|auth[_-]?token|password|passwd)["']?\s*[:=]\s*["'][^"'\s<>{}]{12,}["']/i],
]
const EMAIL = /\b[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+\.)+[A-Za-z]{2,}\b/g
// RFC 2606 and 6761 names, which are never anyone's address
const RESERVED_EMAIL_DOMAIN = /(^|\.)(example\.(com|org|net)|example|test|invalid|localhost|local)$/i
const PHONE = /(?<![\w.-])(\+\d{1,3}[ .-]?)?\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}(?![\w-]|\.\d)/g

// Page content a Kit may not carry: code, or a way to run code.
const CODE_IN_CONTENT = [
  ['a <script> element', /<script\b/i],
  // tested tag by tag, so a long page can't make the pattern backtrack
  ['an inline event handler', { test: (text) => [...text.matchAll(/<[a-z][^>]*>/gi)].some((m) => /\son[a-z]+\s*=/i.test(m[0])) }],
  ['a javascript: or vbscript: URL', /(href|src|source|action|formaction|data|link|url)\s*=\s*["']?\s*(javascript|vbscript):/i],
  ['an HTML data: URL', /=\s*["']?\s*data:text\/html/i],
  ['an iframe srcdoc', /\ssrcdoc\s*=/i],
  ['an <object>, <embed> or <base> element', /<(object|embed|base)\b/i],
]
const CODE_FILE = /\.(m?js|cjs|ts|tsx|jsx|php|phtml|phar|py|rb|sh|bash|wasm|exe|dll|so|dylib)$/i
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'])

/** Custom element names (with a dash) used in some HTML. */
const customTags = (html) => [...new Set([...html.matchAll(/<([a-z][a-z0-9]*-[a-z0-9-]*)[\s>/]/g)].map((m) => m[1]))]

/** Unbalanced tags: custom elements must close; plain HTML mismatches are reported apart. */
function tagBalance(html) {
  const custom = []
  const plain = []
  const stack = []
  const text = html.replace(/<!--[\s\S]*?-->/g, '')
  for (const m of text.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9-]*)\b[^>]*?(\/?)>/g)) {
    const [, closing, rawName, selfClosing] = m
    const name = rawName.toLowerCase()
    if (VOID.has(name) || selfClosing) continue
    if (!closing) { stack.push(name); continue }
    const at = stack.lastIndexOf(name)
    if (at === -1) { (name.includes('-') ? custom : plain).push(`</${name}> closes nothing`); continue }
    for (const open of stack.splice(at).slice(1)) (open.includes('-') ? custom : plain).push(`<${open}> is not closed`)
  }
  for (const open of stack) (open.includes('-') ? custom : plain).push(`<${open}> is not closed`)
  return { custom, plain }
}

// ---------------------------------------------------------------- the checks

function readPack(dir) {
  const pack = { dir, files: walk(dir), manifest: null, manifestError: null, skeletons: [] }
  try { pack.manifest = yaml.load(fs.readFileSync(path.join(dir, 'plugin.yaml'), 'utf8')) } catch (e) { pack.manifestError = e.message }
  for (const f of pack.files.filter((n) => /^registries\/skeletons\/[^/]+\.json$/.test(n))) {
    try { pack.skeletons.push({ file: f, data: readJson(path.join(dir, f)) }) } catch (e) { pack.skeletons.push({ file: f, error: e.message }) }
  }
  return pack
}
const items = (sk) => (sk.data && sk.data.build && Array.isArray(sk.data.build.items) ? sk.data.build.items : [])

/** hax-plugin-check, the HAX tool: manifest, targets and frontend layers. */
function pluginCheck(pack) {
  const r = step('plugin-check', 'hax-plugin-check (manifest, targets, frontend)')
  const run = spawnSync(process.execPath, [path.join(SPEC, 'harness/check/run.mjs'), '--only', 'manifest,targets,frontend', '--json', pack.dir], { encoding: 'utf8', cwd: root, maxBuffer: 64 * 1024 * 1024 })
  let report
  try { report = JSON.parse(run.stdout)[0] } catch {
    r.error(`hax-plugin-check gave no report: ${String(run.stderr || run.stdout).trim().split('\n').slice(-3).join(' ')}`)
    return { result: r.done(), layers: {} }
  }
  for (const [layer, v] of Object.entries(report.layers)) {
    for (const e of v.errors) r.error(`${layer}: ${e}`)
    for (const n of v.notes) {
      if (/^warning: /.test(n)) r.warn(`${layer}: ${n.slice(9)}`)
      else r.note(`${layer}: ${n}`)
    }
    r.note(`${layer}: ${v.status}`)
  }
  return { result: r.done(), layers: report.layers }
}

function declarative(pack) {
  const r = step('declarative', 'Declarative: no code of its own')
  const m = pack.manifest || {}
  if (m.kind !== 'pack') r.error(`plugin.yaml: kind is ${JSON.stringify(m.kind)}; a Kit is kind: pack`)
  for (const key of ['runtimes', 'entry', 'openapi', 'hooks', 'schedules', 'implements', 'contracts', 'datastores', 'entities', 'egress', 'capabilities', 'assets']) {
    if (m[key] !== undefined) r.error(`plugin.yaml: ${key} is set; a Kit has no code, routes or permissions`)
  }
  if (fs.existsSync(path.join(pack.dir, 'src'))) r.error('src/ exists; a Kit carries no backend code')
  if (fs.existsSync(path.join(pack.dir, 'frontend'))) r.error('frontend/ exists; a Kit carries no front-end code (frontend/dist)')
  for (const f of pack.files.filter((n) => CODE_FILE.test(n))) r.error(`${f}: a code file; a Kit carries none`)
  for (const sk of pack.skeletons) {
    const build = (sk.data && sk.data.build) || {}
    if (build.siteFiles !== undefined) r.error(`${sk.file}: build.siteFiles writes the site's custom/ code; a Kit carries none`)
    for (const it of items(sk)) {
      for (const [what, re] of CODE_IN_CONTENT) if (typeof it.content === 'string' && re.test(it.content)) r.error(`${sk.file}: page "${it.slug}" has ${what}`)
    }
  }
  // any other markup the pack ships (docs in .md are prose and may name the rules)
  for (const f of pack.files.filter((n) => /\.(html?|svg|xml|ya?ml)$/i.test(n))) {
    const text = fs.readFileSync(path.join(pack.dir, f), 'utf8')
    for (const [what, re] of CODE_IN_CONTENT) if (re.test(text)) r.error(`${f}: has ${what}`)
  }
  return r.done()
}

function haxShipped(pack) {
  const r = step('hax-shipped', 'Only plugins, elements and themes HAX ships')
  const m = pack.manifest || {}
  const shipped = shippedPlugins()
  const named = (ref) => String(typeof ref === 'string' ? ref : (ref && ref.id) || '').split('@')[0]
  const check = (id, where) => {
    if (id && id !== m.id && !shipped.has(id)) r.error(`${where}: plugin "${id}" is not one HAX ships`)
  }
  for (const key of ['dependencies', 'suggests', 'testDependencies']) for (const ref of m[key] || []) check(named(ref), `plugin.yaml ${key}`)
  for (const sk of pack.skeletons) {
    const site = (sk.data && sk.data.site) || {}
    for (const id of Array.isArray(site.plugins) ? site.plugins : []) check(named(id), `${sk.file} site.plugins`)
    if (site.theme && !HAX_REGISTRY[site.theme]) r.error(`${sk.file}: theme "${site.theme}" is not one HAX ships; custom themes are stripped`)
    const used = new Set()
    for (const it of items(sk)) for (const tag of customTags(String(it.content || ''))) used.add(tag)
    for (const tag of [...used].sort()) if (!HAX_REGISTRY[tag]) r.error(`${sk.file}: <${tag}> is not an element HAX ships`)
    if (used.size) r.note(`${sk.file}: elements ${[...used].sort().join(', ')}`)
    // embedded pages run on their own origin, in a frame: listed for the human review
    const origins = new Set()
    for (const it of items(sk)) for (const mm of String(it.content || '').matchAll(/<iframe-loader[^>]*\ssource="(https?:\/\/[^/"]+)/g)) origins.add(mm[1])
    if (origins.size) r.note(`${sk.file}: embeds pages from ${[...origins].join(', ')}`)
  }
  r.note(`HAX ships ${shipped.size} plugins (haxcms-plugins optional-plugins/ and core-plugins/) and ${Object.keys(HAX_REGISTRY).length} elements (vendor/hax-registry)`)
  return r.done()
}

function licence(pack, lineage) {
  const r = step('licence', 'Licence allows derivatives')
  const id = pack.manifest && typeof pack.manifest.license === 'string' ? pack.manifest.license.trim() : ''
  if (!id) r.error('plugin.yaml: no license; a Kit needs one that allows derivatives')
  else if (NOT_OPEN.test(id)) r.error(`plugin.yaml: license "${id}" allows no derivatives`)
  else if (isNoDerivatives(id)) r.error(`plugin.yaml: license "${id}" is NoDerivatives; a Kit must allow derivatives`)
  else {
    if (isShareAlike(id) || isCopyleft(id)) r.warn(`plugin.yaml: license "${id}" is ShareAlike: remixes must use the same licence`)
    if (!KNOWN_OPEN.test(id)) r.warn(`plugin.yaml: license "${id}" is not a known SPDX id; check by hand that it allows derivatives`)
  }
  if (!pack.files.some((f) => /^(LICEN[CS]E|COPYING)(\.(md|txt))?$/i.test(f))) r.warn('no LICENSE file beside plugin.yaml')
  if (Array.isArray(lineage) && lineage.length && lineage.at(-1).license && id && lineage.at(-1).license.id !== id) {
    r.error(`plugin.yaml license "${id}" and the lineage's last entry ("${lineage.at(-1).license.id}") disagree`)
  }
  for (const sk of pack.skeletons) {
    const site = (sk.data && sk.data.site) || {}
    // the site's own licence is the author's choice; ND there is fine (#3463)
    if (site.license) r.note(`${sk.file}: new sites start with licence "${site.license}"${isShareAlike(site.license) ? ' (ShareAlike)' : ''}`)
  }
  return r.done()
}

function lineageStep(pack) {
  const r = step('lineage', 'Lineage present and valid (kit-schema)')
  const file = path.join(pack.dir, 'lineage.json')
  if (!fs.existsSync(file)) { r.error('lineage.json is missing'); return { result: r.done(), lineage: null } }
  let lineage
  try { lineage = readJson(file) } catch (e) { r.error(`lineage.json: ${e.message}`); return { result: r.done(), lineage: null } }
  if (!validateLineage(lineage)) {
    for (const e of validateLineage.errors) r.error(`lineage.json${e.instancePath || ''}: ${e.message}`)
    return { result: r.done(), lineage: null }
  }
  // SPEC.md, Rules a lineage keeps
  if (lineage[0].modified !== false) r.error('lineage.json: the first entry is the original, so its modified is false')
  lineage.forEach((e, i) => {
    if (isNoDerivatives(e.license.id) && i < lineage.length - 1) r.error(`lineage.json/${i}: nothing may follow a NoDerivatives entry ("${e.license.id}")`)
    if (isShareAlike(e.license.id)) r.warn(`lineage.json/${i}: "${e.license.id}" is ShareAlike: a remix must be shared alike`)
  })
  r.note(`${lineage.length} entr${lineage.length === 1 ? 'y' : 'ies'}; last: ${lineage.at(-1).title} (${lineage.at(-1).license.id})`)
  return { result: r.done(), lineage }
}

function secrets(pack) {
  const r = step('secrets', 'No keys or personal details')
  for (const f of pack.files) {
    const buf = fs.readFileSync(path.join(pack.dir, f))
    if (isBinary(buf)) { r.note(`${f}: binary, not scanned`); continue }
    const text = buf.toString('utf8')
    for (const [what, re] of SECRET_PATTERNS) if (re.test(text)) r.error(`${f}: looks like ${what}`)
    const emails = [...new Set([...text.matchAll(EMAIL)].map((m) => m[0]).filter((e) => !RESERVED_EMAIL_DOMAIN.test(e.split('@')[1])))]
    if (emails.length) r.error(`${f}: ${emails.length} email address${emails.length > 1 ? 'es' : ''} (personal details stay out of a Kit; use an example.org address)`)
    const phones = [...text.matchAll(PHONE)].length
    if (phones) r.error(`${f}: ${phones} phone number${phones > 1 ? 's' : ''}`)
  }
  return r.done()
}

function skeletonStep(pack, layers) {
  const r = step('skeleton', 'Skeleton valid; choices valid')
  if (!pack.skeletons.length) r.error('no skeleton in registries/skeletons/; a Kit builds from one')
  const manifestNotes = (layers.manifest && layers.manifest.notes) || []
  if (manifestNotes.some((n) => /json-outline-schema-spec not installed/.test(n))) r.error('the skeleton schema was not available, so hax-plugin-validate did not check the skeleton')
  for (const sk of pack.skeletons) {
    if (sk.error) { r.error(`${sk.file}: ${sk.error}`); continue }
    const list = items(sk)
    if (!list.length) r.error(`${sk.file}: build.items is empty`)
    const ids = new Set()
    const slugs = new Set()
    for (const it of list) {
      if (ids.has(it.id)) r.error(`${sk.file}: item id "${it.id}" is used twice`)
      if (slugs.has(it.slug)) r.error(`${sk.file}: slug "${it.slug}" is used twice`)
      ids.add(it.id)
      slugs.add(it.slug)
      if (typeof it.slug === 'string' && it.slug.startsWith('x/')) r.error(`${sk.file}: slug "${it.slug}": x/ is reserved by HAXcms`)
    }
    for (const it of list) if (it.parent !== null && it.parent !== undefined && !ids.has(it.parent)) r.error(`${sk.file}: page "${it.slug}" has a parent that is not in the skeleton`)
    // {{choices.<id>}} must name a choice the skeleton asks (createSite would leave it as text)
    const asked = new Set((Array.isArray(sk.data.choices) ? sk.data.choices : []).map((c) => c && c.id))
    for (const mm of JSON.stringify(sk.data).matchAll(/\{\{\s*choices\.([A-Za-z0-9]+)\s*\}\}/g)) if (!asked.has(mm[1])) r.error(`${sk.file}: {{choices.${mm[1]}}} names no choice`)
    r.note(`${sk.file}: ${list.length} pages; ${asked.size ? `${asked.size} choices` : 'no choices'}; schema and choices checked by hax-plugin-validate`)
  }
  return r.done()
}

/** The skeleton with each choice's default filled in, the way createSite fills answers. */
function withDefaults(skeleton) {
  const choices = Array.isArray(skeleton.choices) ? skeleton.choices : []
  const answer = Object.fromEntries(choices.map((c) => [c.id, c.default === undefined ? '' : c.default]))
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
  const fill = (s, html) => s.replace(/\{\{\s*choices\.([A-Za-z0-9]+)\s*\}\}/g, (m, id) => (id in answer ? (html ? esc(answer[id]) : String(answer[id])) : m))
  let list = items({ data: skeleton }).map((it) => ({ ...it, title: fill(String(it.title || ''), false), content: fill(String(it.content || ''), true) }))
  for (const c of choices.filter((x) => x.type === 'pages' && Array.isArray(x.default))) {
    const picked = new Set(c.default)
    const offered = new Set((c.options || []).map((o) => o.value))
    const dropped = new Set(list.filter((it) => offered.has(it.id) && !picked.has(it.id)).map((it) => it.id))
    let grew = true
    while (grew) { grew = false; for (const it of list) if (!dropped.has(it.id) && dropped.has(it.parent)) { dropped.add(it.id); grew = true } }
    list = list.filter((it) => !dropped.has(it.id))
  }
  return list
}

function testSite(pack) {
  const r = step('test-site', 'A test site builds from the skeleton')
  r.note('structural: no HAXcms createSite was run here. Each skeleton is laid out as a site (site.json and pages/<id>/index.html, choices at their defaults) and checked with HAX\'s own hax-site-check, what a HAXcms import accepts')
  for (const sk of pack.skeletons.filter((s) => s.data)) {
    const list = withDefaults(sk.data)
    const site = sk.data.site || {}
    const siteJson = {
      id: '00000000-0000-4000-8000-000000000000',
      title: (sk.data.meta && (sk.data.meta.useCaseTitle || sk.data.meta.name)) || 'Kit test site',
      author: '',
      description: site.description || '',
      license: site.license || 'by',
      metadata: { site: { name: 'kit-test-site', settings: site.settings || {} }, theme: { element: site.theme || '', variables: {} }, node: { fields: {} } },
      items: list.map((it) => ({ id: it.id, indent: Number(it.indent) || 0, location: `pages/${it.id}/index.html`, slug: it.slug, order: Number(it.order) || 0, parent: it.parent === undefined ? null : it.parent, title: it.title, description: '', metadata: it.metadata || {} })),
    }
    const files = ['site.json', ...siteJson.items.map((it) => it.location)]
    for (const p of globalThis.HAXSiteCheck.checkHaxSite({ siteJson: JSON.stringify(siteJson), files, zipBytes: 1 }).problems) {
      ;(p.severity === 'error' ? r.error : r.warn)(`${sk.file}: hax-site-check ${p.code}${p.path ? ` (${p.path})` : ''}: ${p.message}`)
    }
    const slugs = new Set(list.map((it) => it.slug))
    for (const it of list) {
      if (typeof it.content !== 'string' || !it.content.trim()) r.warn(`${sk.file}: page "${it.slug}" is empty`)
      const { custom, plain } = tagBalance(it.content)
      for (const m of custom) r.error(`${sk.file}: page "${it.slug}": ${m}`)
      for (const m of plain) r.warn(`${sk.file}: page "${it.slug}": ${m}`)
      for (const mm of it.content.matchAll(/\s(?:href|link)="([^"#?]+)[^"]*"/g)) {
        if (/^([a-z][a-z0-9+.-]*:|\/\/|files\/)/i.test(mm[1])) continue
        if (!slugs.has(mm[1].replace(/^\.?\//, ''))) r.warn(`${sk.file}: page "${it.slug}" links to "${mm[1]}", which is not a page in the site`)
      }
    }
    r.note(`${sk.file}: ${list.length} pages laid out and checked`)
  }
  return r.done()
}

function a11y(pack, layers) {
  const r = step('a11y', 'Accessibility')
  const fe = layers.frontend
  if (fe && fe.status !== 'skip') {
    for (const e of fe.errors) r.error(`frontend: ${e}`)
    r.note('the frontend layer of hax-plugin-check ran axe on the Kit\'s elements')
    return r.done()
  }
  r.note('no front-end code, so hax-plugin-check\'s axe layer does not apply')
  r.note('TODO: page content accessibility is checked by the hax-a11y-audit skill (haxtheweb/praw), by hand for now; this script does not check it')
  return r.done('todo')
}

function docs(pack) {
  const r = step('docs', 'README.md, AGENTS.md and CHANGELOG.md')
  const m = pack.manifest || {}
  const want = [(m.docs && m.docs.readme) || 'README.md', (m.docs && m.docs.agents) || 'AGENTS.md', 'CHANGELOG.md']
  for (const f of want) if (!pack.files.includes(f)) r.error(`${f} is missing`)
  return r.done()
}

/** Every step for one pack folder. */
export function checkKit(dir) {
  const pack = readPack(path.resolve(dir))
  const steps = []
  if (pack.manifestError || !pack.manifest) {
    const r = step('manifest', 'plugin.yaml readable')
    r.error(`plugin.yaml: ${pack.manifestError || 'missing'}`)
    steps.push(r.done())
  }
  const { result: pc, layers } = pluginCheck(pack)
  steps.push(pc)
  steps.push(declarative(pack), haxShipped(pack))
  const { result: lin, lineage } = lineageStep(pack)
  steps.push(licence(pack, lineage), lin, secrets(pack), skeletonStep(pack, layers), testSite(pack), a11y(pack, layers), docs(pack))
  return { kit: path.relative(root, pack.dir) || pack.dir, ok: steps.every((s) => s.status !== 'fail'), steps }
}

function printText(reports) {
  for (const rep of reports) {
    console.log(`${rep.ok ? 'ok  ' : 'FAIL'} ${rep.kit}`)
    for (const s of rep.steps) {
      console.log(`  ${s.status.padEnd(4)}  ${s.id}: ${s.title}`)
      for (const e of s.errors) console.log(`          error    ${e}`)
      for (const w of s.warnings) console.log(`          warning  ${w}`)
      for (const n of s.notes) console.log(`          note     ${n}`)
    }
  }
  const failed = reports.filter((x) => !x.ok).length
  console.log(`\n${reports.length - failed}/${reports.length} Kits pass${failed ? `; ${failed} fail` : ''}`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const asJson = args.includes('--json')
  let dirs = args.filter((a) => !a.startsWith('--'))
  if (!dirs.length) {
    const packs = path.join(root, 'packs')
    dirs = fs.existsSync(packs) ? fs.readdirSync(packs).map((n) => path.join(packs, n)).filter((d) => fs.existsSync(path.join(d, 'plugin.yaml'))) : []
  }
  if (!dirs.length) { console.error('usage: kit-check [--json] <pack folder> ...'); process.exit(2) }
  const reports = dirs.map(checkKit)
  if (asJson) console.log(JSON.stringify(reports, null, 2))
  else printText(reports)
  process.stdout.write('', () => process.exit(reports.every((x) => x.ok) ? 0 : 1))
}
