// The lab manifest (version 1, a list; draft 0 still read) and the SOC
// console as the first hax-lab tool: the Kit's manifest, how the
// build serves it, its evidence over the protocol, and the old runner path.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { CATALOG } from '../src/data/catalog.js'
import { COSTS, GOALS_MAX, HAX_LAB_VERSION, LABS_MAX, MANIFEST_PATH, VERSION_MAX, isLocalOrigin, pickLab, urlsIn, validateManifest } from '../labs/shared/hax-lab-manifest.js'
import { PUBLISHER, SOC_LAB_ID, labManifest, labOrigin, socLab } from '../scripts/hax-lab-manifest.mjs'
import { legacyEvidence, protocolEvidence, socGoals } from '../labs/soc/evidence.js'
import { cleanEvidence, parseMessage } from '../labs/shared/hax-lab.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8')
const pkg = JSON.parse(read('package.json'))

test('the Kit manifest is version 1 and lists the SOC console as soc', () => {
  const origin = 'https://cyber-hax-kit.vercel.app'
  const m = labManifest({ origin, version: pkg.version })
  const r = validateManifest(m, `${origin}${MANIFEST_PATH}`)
  assert.deepEqual(r.errors, [])
  assert.deepEqual(r.warnings, [])
  assert.equal(m.haxLab, HAX_LAB_VERSION)
  assert.equal(HAX_LAB_VERSION, 1)
  assert.deepEqual(Object.keys(m), ['haxLab', 'publisher', 'labs'])
  assert.deepEqual(m.publisher, PUBLISHER)
  // the terminal and CyberChef are left out until phase 5 makes them speak the protocol
  assert.deepEqual(m.labs.map((l) => l.id), [SOC_LAB_ID])
  assert.equal(SOC_LAB_ID, 'soc')
  const soc = m.labs[0]
  assert.deepEqual(r.labs, m.labs)
  assert.deepEqual(soc.protocol, [1])
  assert.equal(soc.version, pkg.version)
  assert.equal(soc.url, `${origin}/labs/soc/`)
  // the goals are the SOC lab's own
  const labs = CATALOG.filter((l) => l.tool === 'soc')
  assert.ok(labs.length > 0)
  assert.deepEqual(soc.goals.map((g) => g.id), labs.flatMap((l) => (l.kind === 'mission' ? l.milestones : l.goals).map((g) => g.id)))
  for (const g of soc.goals) assert.ok(g.label)
  assert.deepEqual(socLab({ origin, version: pkg.version }), soc)
})

test('what the Kit manifest loads is on its own origin, for any origin and base path', () => {
  for (const [origin, base] of [['https://cyber-hax-kit.vercel.app', ''], ['https://labs.example.edu:8443', '/kit'], ['http://127.0.0.1:5173', '']]) {
    const m = labManifest({ origin, base, version: '1.0.0' })
    // url, versions and icon are what gets loaded; the rest are reference links
    const urls = urlsIn(m).filter(([at]) => /^labs\[\d+\]\.(url|versions|icon)$/.test(at))
    assert.ok(urls.length >= 1, 'url')
    for (const [at, u] of urls) assert.equal(new URL(u).origin, origin, `${at} is ${u}`)
    assert.deepEqual(validateManifest(m, `${origin}${MANIFEST_PATH}`).errors, [])
  }
})

test('the validator refuses a lab address on another origin, and bad fields', () => {
  const origin = 'https://labs.example.edu'
  const at = `${origin}${MANIFEST_PATH}`
  const lab = socLab({ origin, version: '1.2.0' })
  const errs = (patch) => validateManifest({ haxLab: 1, publisher: PUBLISHER, labs: [{ ...lab, ...patch }] }, at).errors.join('; ')
  assert.match(errs({ url: 'https://evil.example/labs/soc/' }), /labs\[0\]\.url must be on the manifest's own origin/)
  assert.match(errs({ icon: 'https://cdn.example/icon.svg' }), /labs\[0\]\.icon must be on/)
  assert.match(errs({ versions: 'https://evil.example/{version}/soc/' }), /labs\[0\]\.versions must be on/)
  assert.match(errs({ versions: `${origin}/v1/soc/` }), /\{version\}/)
  assert.equal(errs({ versions: `${origin}/{version}/soc/`, icon: `${origin}/icon.svg` }), '')
  assert.match(errs({ url: 'javascript:alert(1)' }), /url must be on/)
  assert.match(errs({ protocol: [] }), /protocol/)
  assert.match(errs({ version: 'latest' }), /version/)
  assert.match(errs({ goals: [{ id: 'a', label: 'A' }, { id: 'a', label: 'B' }] }), /twice/)
  assert.match(errs({ license: { id: 'MIT', url: 'http://x.example' } }), /license.url/)
  assert.match(errs({ needs: { network: ['*'] } }), /needs.network/)
  assert.match(validateManifest(labManifest({ origin, version: '1.2.0' }), 'http://labs.example.edu/.well-known/hax-lab.json').errors.join(), /manifestUrl/)
  assert.deepEqual(validateManifest({ ...labManifest({ origin, version: '1.2.0' }), extra: 1 }, at).warnings, ['unknown field: extra'])
  assert.deepEqual(validateManifest({ haxLab: 1, publisher: PUBLISHER, labs: [{ ...lab, extra: 1 }] }, at).warnings, ['unknown field: labs[0].extra'])
  assert.equal(validateManifest(null, at).ok, false)
})

// ------------------------------------------------------ list manifests

const O = 'https://labs.example.edu'
const AT = `${O}${MANIFEST_PATH}`
const entry = (id, over = {}) => ({ id, name: `Lab ${id}`, version: '1.0.0', url: `${O}/${id}/`, protocol: [1], ...over })
const list = (labs, over = {}) => ({ haxLab: 1, publisher: { name: 'Example labs', url: 'https://example.edu/' }, labs, ...over })

test('a list manifest: several labs, each checked, ids unique', () => {
  const ok = validateManifest(list([entry('a'), entry('b')]), AT)
  assert.deepEqual(ok.errors, [])
  assert.deepEqual(ok.labs.map((l) => l.id), ['a', 'b'])
  const dup = validateManifest(list([entry('a'), entry('b'), entry('a')]), AT)
  assert.equal(dup.ok, false)
  assert.match(dup.errors.join(), /labs\[2\]\.id a is listed twice/)
  assert.deepEqual(dup.labs, [], 'nothing is offered from a manifest that fails')
  // a bad entry fails the whole manifest, with its place named
  assert.match(validateManifest(list([entry('a'), entry('b', { url: 'https://evil.example/' })]), AT).errors.join(), /labs\[1\]\.url must be on/)
  assert.match(validateManifest(list([entry('a'), null]), AT).errors.join(), /labs\[1\] must be an object/)
  assert.match(validateManifest(list([]), AT).errors.join(), /at least one lab/)
  assert.match(validateManifest(list('x'), AT).errors.join(), /at least one lab/)
  assert.match(validateManifest(list([entry('a')], { haxLab: 2 }), AT).errors.join(), /haxLab must be 1/)
})

test('a list manifest names its publisher; publisher.url may be anywhere https', () => {
  assert.match(validateManifest(list([entry('a')], { publisher: undefined }), AT).errors.join(), /publisher/)
  assert.match(validateManifest(list([entry('a')], { publisher: { url: 'https://x.example/' } }), AT).errors.join(), /publisher/)
  assert.deepEqual(validateManifest(list([entry('a')], { publisher: { name: 'Example' } }), AT).errors, [])
  assert.deepEqual(validateManifest(list([entry('a')], { publisher: { name: 'Example', url: 'https://elsewhere.example/' } }), AT).errors, [])
  assert.match(validateManifest(list([entry('a')], { publisher: { name: 'Example', url: 'http://elsewhere.example/' } }), AT).errors.join(), /publisher\.url must be an https URL/)
  assert.match(validateManifest(list([entry('a')], { publisher: { name: 'Example', url: 'javascript:alert(1)' } }), AT).errors.join(), /publisher\.url/)
})

test(`a list manifest lists at most ${LABS_MAX} labs`, () => {
  assert.equal(LABS_MAX, 100)
  const many = (n) => Array.from({ length: n }, (_, i) => entry(`lab-${i}`))
  assert.deepEqual(validateManifest(list(many(LABS_MAX)), AT).errors, [])
  const over = validateManifest(list(many(LABS_MAX + 1)), AT)
  assert.equal(over.ok, false)
  assert.match(over.errors.join(), /at most 100 labs/)
})

test('the same-origin rule covers url, versions and icon only; reference links may be anywhere https', () => {
  const errs = (over) => validateManifest(list([entry('a', over)]), AT).errors.join('; ')
  for (const [field, value] of [['url', 'https://cdn.example/a/'], ['icon', 'https://cdn.example/a.svg'], ['versions', 'https://cdn.example/{version}/a/']]) {
    assert.match(errs({ [field]: value }), new RegExp(`labs\\[0\\]\\.${field} must be on the manifest's own origin`), field)
  }
  // license.url and author.url are links people read, not what gets loaded
  assert.equal(errs({ license: { id: 'CC-BY-4.0', url: 'https://creativecommons.org/licenses/by/4.0/' }, author: { name: 'Jane Doe', url: 'https://jane.example/' } }), '')
  assert.match(errs({ license: { id: 'MIT', url: 'data:text/html,x' } }), /license\.url must be an https URL/)
  assert.match(errs({ author: { name: 'Jane', url: 'ftp://jane.example/' } }), /author\.url must be an https URL/)
  // the Kit's own manifest: its publisher is off the lab origin
  const kit = labManifest({ origin: O, version: '1.0.0' })
  assert.notEqual(new URL(kit.publisher.url).origin, O)
  assert.deepEqual(validateManifest(kit, AT).errors, [])
})

test('the spec\'s field rules: cost, version, plain text, license id, aspect, repeats, goals', () => {
  const errs = (over) => validateManifest(list([entry('a', over)]), AT).errors.join('; ')
  for (const cost of COSTS) assert.equal(errs({ cost }), '', cost)
  assert.deepEqual(COSTS, ['free', 'free-with-upgrades', 'paid'])
  // a host shows a cost it doesn't know as not stated: ignored at runtime, refused for our own manifest
  for (const cost of ['Free', '$5', 'cheap', '', 3]) {
    const r = validateManifest(list([entry('a', { cost })]), AT)
    assert.equal(r.ok, true, String(cost))
    assert.match(r.warnings.join(), /cost must be one of free, free-with-upgrades, paid/, String(cost))
    assert.match(validateManifest(list([entry('a', { cost })]), AT, { strict: true }).errors.join(), /cost must be one of/, String(cost))
  }
  assert.equal(errs({ version: '2.0.0-beta.1' }), '')
  assert.equal(errs({ version: `1.0.0-${'a'.repeat(34)}` }), '', '40 characters')
  for (const version of [`1.0.0-${'a'.repeat(35)}`, 'v1', 'latest', '1.0.0+build', '1.0']) assert.match(errs({ version }), /version must look like 1\.2\.0/, version)
  assert.equal(VERSION_MAX, 40)
  for (const bad of ['lone\ud800', 'lone\udc00x', 'a\u0000b', 'tab\there', 'new\nline', 'del\u007f', '\u0085c1', '‮evil', 'a⁦b', 'zero​width', 'bom﻿', 'line sep', '   ']) {
    assert.match(errs({ name: bad }), /name is required: one line of plain text/, JSON.stringify(bad))
    assert.match(errs({ description: bad }), /description must be one line/, JSON.stringify(bad))
    assert.match(errs({ goals: [{ id: 'g', label: bad }] }), /goals\[0\]\.label/, JSON.stringify(bad))
    assert.match(errs({ author: { name: bad } }), /author must be/, JSON.stringify(bad))
    assert.match(validateManifest(list([entry('a')], { publisher: { name: bad } }), AT).errors.join(), /publisher/, JSON.stringify(bad))
  }
  assert.equal(errs({ name: 'Ünïcode lab 😀', description: 'Fine — with “quotes”.' }), '')
  for (const id of ['Apache-2.0', 'CC-BY-4.0', 'GPL-2.0+', 'LicenseRef-x.1']) assert.equal(errs({ license: { id } }), '', id)
  for (const id of ['Apache 2.0', '-MIT', 'MIT OR Apache-2.0', '(MIT)', 'x'.repeat(101), '']) assert.match(errs({ license: { id } }), /SPDX/, id)
  assert.equal(errs({ size: { aspect: '16:9' } }), '')
  for (const aspect of ['0:9', '16:0', '016:9', '1000:1']) assert.match(errs({ size: { aspect } }), /size\.aspect/, aspect)
  assert.match(errs({ needs: { network: ['self', 'self'] } }), /needs\.network lists an entry twice/)
  assert.match(errs({ needs: { network: ['https://a.example', 'https://a.example'] } }), /twice/)
  assert.match(errs({ protocol: [1, 1] }), /protocol lists a version twice/)
  const goals = (n) => Array.from({ length: n }, (_, i) => ({ id: `g${i}`, label: `G ${i}` }))
  assert.equal(errs({ goals: goals(GOALS_MAX) }), '')
  assert.match(errs({ goals: goals(GOALS_MAX + 1) }), /goals lists at most 50 goals/)
  assert.equal(GOALS_MAX, 50)
})

test('http on this computer only in a manifest that is itself on this computer', () => {
  const L = 'http://127.0.0.1:5173'
  const LM = `${L}${MANIFEST_PATH}`
  const local = (over) => list([entry('a', { url: `${L}/a/`, ...over })])
  const links = { author: { name: 'A', url: 'http://localhost:8000/' }, license: { id: 'MIT', url: 'http://[::1]:9000/MIT' } }
  assert.deepEqual(validateManifest(local(links), LM).errors, [])
  assert.deepEqual(validateManifest(list([entry('a', { url: `${L}/a/` })], { publisher: { name: 'P', url: 'http://localhost:1/' } }), LM).errors, [])
  // the same links from a published manifest are refused
  const remote = validateManifest(list([entry('a', links)]), AT).errors.join('; ')
  assert.match(remote, /labs\[0\]\.author\.url must be an https URL/)
  assert.match(remote, /labs\[0\]\.license\.url must be an https URL/)
  assert.match(validateManifest(list([entry('a')], { publisher: { name: 'P', url: 'http://localhost:1/' } }), AT).errors.join(), /publisher\.url must be an https URL/)
  // http elsewhere never, even from a local manifest; no user name or password anywhere
  assert.match(validateManifest(local({ author: { name: 'A', url: 'http://example.org/' } }), LM).errors.join(), /author\.url/)
  assert.match(validateManifest(local({ license: { id: 'MIT', url: 'https://u:p@example.org/' } }), LM).errors.join(), /license\.url/)
  assert.match(validateManifest(list([entry('a', { url: 'https://u:p@labs.example.edu/a/' })]), AT).errors.join(), /labs\[0\]\.url must be an https URL, with no user name/)
  assert.equal(validateManifest(list([entry('a')]), 'https://u:p@labs.example.edu/.well-known/hax-lab.json').ok, false)
})

test('needs.network lists internet origins only: never this computer or a private network', () => {
  const errs = (network, at = AT, url) => validateManifest(list([entry('a', { needs: { network }, ...(url ? { url } : {}) })]), at).errors.join('; ')
  assert.equal(errs(['self', 'https://openrouter.ai', 'https://api.example.com:8443', 'https://[2001:db8::1]']), '')
  const local = ['http://localhost:11434', 'https://localhost', 'https://app.localhost', 'https://printer.local', 'https://127.0.0.1', 'https://127.8.9.10:4443', 'https://10.0.0.5', 'https://172.16.0.1',
    'https://172.31.255.255', 'https://192.168.1.10', 'https://169.254.169.254', 'https://100.64.0.1', 'https://0.0.0.0', 'https://[::1]', 'https://[fd00::1]', 'https://[fe80::1]', 'https://[::ffff:c0a8:1]', 'https://[::ffff:7f00:1]',
    'https://localhost.', 'https://foo.local.', 'https://[::7f00:1]', 'https://[fec0::]', 'https://[ff02::1]', 'https://224.0.0.1', 'https://255.255.255.255', 'https://[64:ff9b::a00:1]', 'https://[2002:c0a8:101::]', 'https://[::ffff:808:808]']
  for (const o of local) {
    assert.ok(isLocalOrigin(o), o)
    assert.match(errs(['self', o]), /needs\.network must list internet origins/, o)
  }
  // even from a manifest on this computer: reaching the learner's machine is needs.localAI
  assert.match(errs(['self', 'http://localhost:11434'], 'http://127.0.0.1:5173/.well-known/hax-lab.json', 'http://127.0.0.1:5173/a/'), /internet origins/)
  for (const o of ['https://172.32.0.1', 'https://192.169.0.1', 'https://100.128.0.1', 'https://11.0.0.1', 'https://localhost.example.com', 'https://[2001:db8::1]', 'https://[64:ff9b::808:808]', 'https://[2002:808:808::]', 'https://example.com.']) assert.equal(isLocalOrigin(o), false, o)
  assert.equal(isLocalOrigin('not a url'), false)
  // an origin that is not in its serialized form is refused anyway
  assert.match(errs(['self', 'https://[::ffff:192.168.0.1]']), /needs\.network must list/)
  assert.ok(isLocalOrigin('https://[::ffff:192.168.0.1]'))
  // the Kit's SOC console says needs.localAI for Ollama, and lists only internet origins
  const soc = socLab({ origin: 'http://127.0.0.1:5173', version: '1.0.0' })
  assert.equal(soc.needs.localAI, true)
  assert.ok(soc.needs.network.every((x) => x === 'self' || !isLocalOrigin(x)))
})

test('text caps count UTF-16 code units, as hax-lab.js does', () => {
  const errs = (over) => validateManifest(list([entry('a', over)]), AT).errors.join('; ')
  assert.equal('😀'.length, 2)
  assert.equal(errs({ name: '😀'.repeat(60) }), '', '120 code units')
  assert.match(errs({ name: '😀'.repeat(61) }), /name/, '122 code units, 61 code points')
  assert.equal(errs({ goals: [{ id: 'g', label: '😀'.repeat(100) }] }), '')
  assert.match(errs({ goals: [{ id: 'g', label: '😀'.repeat(101) }] }), /label/)
})

test('unknown fields: ignored at runtime, refused when we check our own manifest (strict)', () => {
  const m = list([entry('a', { extra: 1, author: { name: 'A', x: 1 }, goals: [{ id: 'g', label: 'G', y: 2 }] })], { more: true, publisher: { name: 'P', z: 3 } })
  const r = validateManifest(m, AT)
  assert.deepEqual(r.errors, [])
  assert.deepEqual(r.warnings.sort(), ['unknown field: labs[0].author.x', 'unknown field: labs[0].extra', 'unknown field: labs[0].goals[0].y', 'unknown field: more', 'unknown field: publisher.z'])
  const s = validateManifest(m, AT, { strict: true })
  assert.equal(s.ok, false)
  assert.equal(s.errors.length, 5)
  // $schema is a known top-level field, as in the spec's examples
  assert.deepEqual(validateManifest(list([entry('a')], { $schema: 'https://example.org/s.json' }), AT, { strict: true }).errors, [])
  // the build checks our own manifest strictly
  assert.match(read('scripts/build-pages.mjs'), /validateManifest\(manifest, `\$\{origin\}\$\{MANIFEST_PATH\}`, \{ strict: true \}\)/)
})

test('pickLab: an id names one lab; it may be left out only when one is listed', () => {
  const two = [entry('a'), entry('b')]
  assert.equal(pickLab(two, 'b').lab.id, 'b')
  assert.equal(pickLab(two, ' a ').lab.id, 'a')
  assert.deepEqual(pickLab(two, ''), { ok: false, error: 'lab-needed' })
  assert.deepEqual(pickLab(two, 'c'), { ok: false, error: 'lab-unknown' })
  assert.deepEqual(pickLab(two, '__proto__'), { ok: false, error: 'lab-unknown' })
  assert.deepEqual(pickLab(two, 'constructor'), { ok: false, error: 'lab-unknown' })
  assert.deepEqual(pickLab(two, 5), { ok: false, error: 'lab-needed' })
  assert.equal(pickLab([entry('a')], '').lab.id, 'a')
  assert.equal(pickLab([entry('a')], 'a').lab.id, 'a')
  assert.deepEqual(pickLab([entry('a')], 'b'), { ok: false, error: 'lab-unknown' })
  assert.deepEqual(pickLab([], ''), { ok: false, error: 'lab-needed' })
  assert.deepEqual(pickLab(null, 'a'), { ok: false, error: 'lab-unknown' })
})

test('draft 0 (one lab at the top level) is still read, as a one-lab list', () => {
  // the shape sites made before version 1 point at
  const old = { haxLab: 0, ...entry('soc-console'), license: { id: 'Apache-2.0', url: `${O}/LICENSE.txt` } }
  const r = validateManifest(old, AT)
  assert.deepEqual(r.errors, [])
  assert.deepEqual(r.warnings, [])
  assert.equal(r.labs.length, 1)
  assert.equal(r.labs[0].id, 'soc-console')
  assert.ok(!('haxLab' in r.labs[0]))
  assert.equal(pickLab(r.labs, '').lab.id, 'soc-console', 'a page with no lab id still gets it')
  // and the same rules apply to it
  assert.match(validateManifest({ ...old, url: 'https://evil.example/' }, AT).errors.join(), /^url must be on/)
  assert.deepEqual(validateManifest({ ...old, extra: 1 }, AT).warnings, ['unknown field: extra'])
  // a draft-0 manifest never has a list
  assert.deepEqual(validateManifest({ ...old, labs: [entry('x')] }, AT).warnings, ['unknown field: labs'])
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
  assert.deepEqual(socGoals(CATALOG), socLab({ origin: 'https://x.example', version: '1.0.0' }).goals)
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
