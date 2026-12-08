// The SOC console as the first hax-lab tool: its Tier 1 manifest, how the
// build serves it, its evidence over the protocol, and the old runner path.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { CATALOG } from '../src/data/catalog.js'
import { MANIFEST_PATH, urlsIn, validateManifest } from '../labs/shared/hax-lab-manifest.js'
import { labOrigin, socManifest } from '../scripts/hax-lab-manifest.mjs'
import { legacyEvidence, protocolEvidence, socGoals } from '../labs/soc/evidence.js'
import { cleanEvidence, parseMessage } from '../labs/shared/hax-lab.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8')
const pkg = JSON.parse(read('package.json'))

test('the SOC manifest is valid and has the spec\'s shape', () => {
  const origin = 'https://cyber-hax-kit.vercel.app'
  const m = socManifest({ origin, version: pkg.version })
  const r = validateManifest(m, `${origin}${MANIFEST_PATH}`)
  assert.deepEqual(r.errors, [])
  assert.deepEqual(r.warnings, [])
  assert.equal(m.haxLab, 0)
  assert.deepEqual(m.protocol, [1])
  assert.equal(m.version, pkg.version)
  assert.equal(m.url, `${origin}/labs/soc/`)
  // the goals are the SOC lab's own
  const soc = CATALOG.filter((l) => l.tool === 'soc')
  assert.ok(soc.length > 0)
  assert.deepEqual(m.goals.map((g) => g.id), soc.flatMap((l) => (l.kind === 'mission' ? l.milestones : l.goals).map((g) => g.id)))
  for (const g of m.goals) assert.ok(g.label)
})

test('every URL in the SOC manifest is on its own origin, for any origin and base path', () => {
  for (const [origin, base] of [['https://cyber-hax-kit.vercel.app', ''], ['https://labs.example.edu:8443', '/kit'], ['http://127.0.0.1:5173', '']]) {
    const m = socManifest({ origin, base, version: '1.0.0' })
    // needs.network is what the lab says it contacts, not an address of the lab
    const urls = urlsIn(m).filter(([at]) => !at.startsWith('needs.network'))
    assert.ok(urls.length >= 3, 'url, author.url and license.url')
    for (const [at, u] of urls) assert.equal(new URL(u).origin, origin, `${at} is ${u}`)
    assert.deepEqual(validateManifest(m, `${origin}${MANIFEST_PATH}`).errors, [])
  }
})

test('the validator refuses a lab address on another origin, and bad fields', () => {
  const origin = 'https://labs.example.edu'
  const at = `${origin}${MANIFEST_PATH}`
  const good = socManifest({ origin, version: '1.2.0' })
  const errs = (patch) => validateManifest({ ...good, ...patch }, at).errors.join('; ')
  assert.match(errs({ url: 'https://evil.example/labs/soc/' }), /url must be on the manifest's own origin/)
  assert.match(errs({ icon: 'https://cdn.example/icon.svg' }), /icon must be on/)
  assert.match(errs({ versions: 'https://evil.example/{version}/soc/' }), /versions must be on/)
  assert.match(errs({ versions: `${origin}/v1/soc/` }), /\{version\}/)
  assert.equal(errs({ versions: `${origin}/{version}/soc/` }), '')
  assert.match(errs({ url: 'javascript:alert(1)' }), /url must be on/)
  assert.match(errs({ haxLab: 1 }), /haxLab/)
  assert.match(errs({ protocol: [] }), /protocol/)
  assert.match(errs({ version: 'latest' }), /version/)
  assert.match(errs({ goals: [{ id: 'a', label: 'A' }, { id: 'a', label: 'B' }] }), /twice/)
  assert.match(errs({ license: { id: 'MIT', url: 'http://x.example' } }), /license.url/)
  assert.match(errs({ needs: { network: ['*'] } }), /needs.network/)
  assert.match(validateManifest(good, 'http://labs.example.edu/.well-known/hax-lab.json').errors.join(), /manifestUrl/)
  assert.deepEqual(validateManifest({ ...good, extra: 1 }, at).warnings, ['unknown field: extra'])
  assert.equal(validateManifest(null, at).ok, false)
})

test('the build writes the manifest at /.well-known/hax-lab.json, checked first', () => {
  const src = read('scripts/build-pages.mjs')
  assert.match(src, /path\.join\(dist, '\.well-known\/hax-lab\.json'\)/)
  assert.match(src, /validateManifest\(manifest/)
  assert.match(src, /'evidence\.js'/, 'the console\'s evidence module is copied')
  assert.ok(fs.existsSync(path.join(root, 'LICENSE')), 'license.url points at a copy of this file')
})

test('vercel serves the manifest as JSON, readable from any origin', () => {
  const v = JSON.parse(read('vercel.json'))
  const rule = v.headers.find((h) => h.source === MANIFEST_PATH)
  assert.ok(rule, 'a header rule for the manifest')
  const h = Object.fromEntries(rule.headers.map((x) => [x.key, x.value]))
  assert.equal(h['Content-Type'], 'application/json')
  assert.equal(h['Access-Control-Allow-Origin'], '*')
  // and the local server does the same
  assert.match(read('scripts/serve.mjs'), /rel === '\.well-known\/hax-lab\.json' \|\| rel === '\.well-known\/kit-supplier\.json'\) headers\['Access-Control-Allow-Origin'\] = '\*'/)
})

test('vercel.json: every header is { key, value }, and the existing paths keep their headers', () => {
  const v = JSON.parse(read('vercel.json'))
  assert.ok(Array.isArray(v.headers))
  for (const rule of v.headers) {
    assert.deepEqual(Object.keys(rule).sort(), ['headers', 'source'])
    assert.equal(typeof rule.source, 'string')
    for (const h of rule.headers) {
      assert.deepEqual(Object.keys(h).sort(), ['key', 'value'], `${rule.source}: ${JSON.stringify(h)}`)
      assert.equal(typeof h.key, 'string')
      assert.equal(typeof h.value, 'string')
    }
  }
  const of = (source) => (v.headers.find((r) => r.source === source) || { headers: [] }).headers
  // the same as on main before the manifest rule was added
  assert.deepEqual(of('/labs/(.*)'), [
    { key: 'Cross-Origin-Embedder-Policy', value: 'credentialless' },
    { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
  ])
  assert.deepEqual(of('/(.*)'), [
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  ])
  assert.deepEqual(v.headers.map((r) => r.source), [MANIFEST_PATH, '/.well-known/kit-supplier.json', '/labs/(.*)', '/(.*)'])
  // the supplier definition: JSON, readable from any Workbench (kit-schema SPEC.md)
  assert.deepEqual(of('/.well-known/kit-supplier.json'), [{ key: 'Content-Type', value: 'application/json' }, { key: 'Access-Control-Allow-Origin', value: '*' }])
})

test('the manifest origin is a setting, never hard-coded', () => {
  assert.equal(labOrigin({ flag: 'https://labs.example.edu/some/path', env: {} }), 'https://labs.example.edu')
  assert.equal(labOrigin({ env: { LAB_ORIGIN: 'https://a.example' } }), 'https://a.example')
  assert.equal(labOrigin({ env: { VERCEL_ENV: 'production', VERCEL_PROJECT_PRODUCTION_URL: 'kit.example', VERCEL_URL: 'kit-abc.vercel.app' } }), 'https://kit.example')
  assert.equal(labOrigin({ env: { VERCEL_ENV: 'preview', VERCEL_URL: 'kit-abc.vercel.app' } }), 'https://kit-abc.vercel.app')
  assert.equal(labOrigin({ env: {} }), 'http://127.0.0.1:5173')
  assert.doesNotMatch(read('scripts/hax-lab-manifest.mjs'), /vercel\.app/)
})

const sample = {
  scenario: 'suspicious-account',
  searches: [{ query: 'index=cyberlab action=failure', at: '2026-12-08T00:00:00.000Z' }],
  audit: [{ ts: '2026-12-08T00:00:01.000Z', event: 'query_validated', tool: 'search_splunk', executed_query: 'search index=cyberlab action=failure', call_id: 'c1', commands: ['search'] }, { ts: 't', event: 'tool_error', tool: 'search_splunk', error_code: 'WRITE_COMMAND' }],
  history: [{ role: 'system', content: 'prompt' }, { role: 'user', content: 'Was there a brute force?' }, { role: 'assistant', content: 'Yes, from 203.0.113.7.' }, { role: 'tool', content: '{}' }, { role: 'assistant', content: '' }],
}

test('the runner path is unchanged: cyberKitEvidence keeps its shape', () => {
  const e = legacyEvidence(sample)
  assert.deepEqual(Object.keys(e), ['tool', 'scenario', 'searches', 'audit', 'chat'])
  assert.equal(e.tool, 'soc')
  assert.deepEqual(e.searches, sample.searches)
  assert.deepEqual(Object.keys(e.audit[0]), ['ts', 'event', 'tool', 'executed_query', 'query', 'error_code'])
  assert.deepEqual(e.chat, [{ role: 'user', content: 'Was there a brute force?' }, { role: 'assistant', content: 'Yes, from 203.0.113.7.' }])
  const app = read('labs/soc/app.js')
  assert.match(app, /globalThis\.cyberKitEvidence = evidenceNow/)
  assert.match(read('labs/runner/runner.js'), /contentWindow\.cyberKitEvidence/)
})

test('the SOC evidence over the protocol is a valid, plain-text evidence message', () => {
  const ev = protocolEvidence(legacyEvidence(sample))
  assert.deepEqual(ev.queries, ['index=cyberlab action=failure'])
  assert.match(ev.notes, /user: Was there a brute force\?/)
  assert.match(ev.notes, /query_validated search_splunk search index=cyberlab action=failure/)
  assert.match(ev.notes, /tool_error search_splunk WRITE_COMMAND/)
  const msg = parseMessage({ protocol: 'hax-lab', version: 1, type: 'evidence', request: 'abcdefgh12345678', ...ev }, 'lab')
  assert.ok(msg)
  assert.deepEqual({ commands: msg.commands, queries: msg.queries, notes: msg.notes }, ev)
  assert.equal(cleanEvidence(ev).cut, 0)
  assert.deepEqual(protocolEvidence(null), { commands: [], queries: [], notes: '' })
  assert.deepEqual(protocolEvidence({ searches: [null, 5, { query: 7 }], audit: [], chat: [] }).queries, ['7'])
})

test('the console starts the lab side only with a host origin, and goals match the manifest', () => {
  const app = read('labs/soc/app.js')
  assert.match(app, /const hostOrigin = hostOriginFromPage\(globalThis\)\nif \(hostOrigin\) \{/)
  assert.match(app, /createLab\(\{ hostOrigin, goals: socGoals\(CATALOG\), evidence: \(\) => protocolEvidence\(evidenceNow\(\)\) \}\)/)
  // when connected, a plain text notice says the page can see the learner's work
  assert.match(read('labs/soc/index.html'), /<p id="host-notice" class="note warn" hidden><\/p>/)
  const body = app.slice(app.indexOf('if (hostOrigin) {'))
  assert.match(body, /notice\.textContent = `The page this console is in \(\$\{hostOrigin\}\) can see your searches and chat here\./)
  assert.match(body, /notice\.hidden = false/)
  assert.doesNotMatch(app, /innerHTML/)
  assert.deepEqual(socGoals(CATALOG), socManifest({ origin: 'https://x.example', version: '1.0.0' }).goals)
})

test('nothing in the labs or the wizard posts to "*", and the protocol carries no AI settings', () => {
  const files = []
  const walk = (d) => {
    for (const e of fs.readdirSync(path.join(root, d), { withFileTypes: true })) {
      const p = path.join(d, e.name)
      if (e.isDirectory()) { if (!['node_modules', 'data', 'app', 'lab', 'out'].includes(e.name)) walk(p) } else if (/\.(m?js|html)$/.test(e.name)) files.push(p)
    }
  }
  for (const d of ['labs', 'src', 'wizard']) walk(d)
  assert.ok(files.includes(path.join('labs', 'shared', 'hax-lab.js')))
  for (const f of files) {
    const s = read(f)
    assert.doesNotMatch(s, /postMessage\([^)]*['"`]\*['"`]\s*\)/, `${f} posts to "*"`)
  }
  const lib = read('labs/shared/hax-lab.js')
  for (const banned of ['request-ai', 'aiSettings', 'openrouterKey', 'localStorage', 'innerHTML', 'fetch(']) assert.ok(!lib.replace(/^\s*\/\/.*$/gm, '').includes(banned), `hax-lab.js mentions ${banned}`)
  // every postMessage in the helper names a variable origin, checked at the start
  for (const m of lib.matchAll(/\.postMessage\(([^)]*)\)/g)) assert.match(m[1], /, (hostOrigin|labOrigin)$/)
})
