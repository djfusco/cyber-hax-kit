// Property tests for <lab-embed>'s untrusted input (PRAW 4e5b2533): hostile
// manifests (whatever a lab origin serves) and hostile attributes (whatever
// an author or an import puts in manifest, version and src). What must
// always hold:
// - nothing throws;
// - a lab that resolves is on an https origin (or http on localhost), never
//   the page's own, and for a manifest always on the manifest's origin, even
//   after the version goes into `versions`;
// - Tier 0 never gets hax-lab-host or local network access;
// - the sandbox is always the iframe-loader one, and `allow` widens only for
//   a manifest that says needs.localAI;
// - "start without asking" applies only to a manifest that needs only itself,
//   at its current version;
// - names and sizes stay within their caps, and Object.prototype is untouched.
// Fixed seeds so CI is repeatable; set FUZZ_SEED / FUZZ_RUNS to hunt.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fc from 'fast-check'
import { isOrigin } from '../labs/shared/hax-lab.js'
import { ALLOW, ALLOW_LOCAL_AI, HEIGHT, SANDBOX, frameAttributes, mayStartWithoutAsking, needsOf, resolveLab } from '../elements/lab-embed/lib/resolve.js'
import { needsPanel } from '../elements/lab-embed/lib/panel.js'
import { EMBED_STRINGS } from '../elements/lab-embed/lib/strings.js'

const fuzzConfig = (seed) => ({ seed: Number(process.env.FUZZ_SEED || seed), numRuns: Number(process.env.FUZZ_RUNS || 100) })
const SITE = 'https://site.example.edu'
const LABS = 'https://labs.example.edu'
const M = `${LABS}/.well-known/hax-lab.json`

const nasty = fc.constantFrom('__proto__', 'constructor', 'prototype', 'toString', 'hasOwnProperty')
const bigString = fc.oneof(fc.string({ maxLength: 40 }), fc.string({ unit: 'binary', maxLength: 40 }), fc.nat(5000).map((n) => 'A'.repeat(n)),
  fc.constantFrom('\u0000\u001b[31m', '‮evil', '<img src=x onerror=alert(1)>', '\r\n', '\ud800', '😀'.repeat(300)))
// addresses an attacker or a careless paste could give
const hostileUrl = fc.oneof(
  fc.constantFrom(
    M, `${LABS}/soc/`, `${SITE}/.well-known/hax-lab.json`, `${SITE}/labs/`, `blob:${LABS}/abc`, `blob:${SITE}/abc`, 'data:text/html,<script>1</script>',
    'javascript:alert(1)', 'file:///etc/passwd', 'http://labs.example.edu/', 'http://localhost:5173/.well-known/hax-lab.json', 'http://127.0.0.1:5173/labs/soc/',
    'https://user:pw@labs.example.edu/.well-known/hax-lab.json', 'https://evil.example/.well-known/hax-lab.json', 'https://labs.example.edu/.well-known/hax-lab.json?x=1',
    'https://labs.example.edu/.well-known/hax-lab.json#frag', 'HTTPS://LABS.EXAMPLE.EDU/.well-known/hax-lab.json', 'https://xn--80ak6aa92e.com/', 'https://[::1]/', '\u0000https://labs.example.edu/',
    '   https://labs.example.edu/soc/  ', 'https://labs.example.edu:443/soc/', 'https://site.example.edu:443/x', '', ' ',
  ),
  fc.webUrl(),
  bigString,
)
const hostileVersion = fc.oneof(fc.constantFrom('', '1.2.0', '1.0.0', '../../x', '%2e%2e', 'a@b', 'x.evil.example', '1.0.0#', ' 2.0.0 ', 'latest', '9'.repeat(50)), bigString)

// hostile manifests: mostly valid ones with something odd, plus anything at all
const goodManifest = {
  haxLab: 0, id: 'lab', name: 'Lab', version: '1.2.0', url: `${LABS}/v/`, versions: `${LABS}/{version}/`,
  size: { minHeight: 600, aspect: '16:9' }, needs: { network: ['self'], localAI: false, camera: false }, protocol: [1], goals: [{ id: 'g', label: 'G' }],
}
const value = fc.oneof(bigString, fc.anything({ maxDepth: 2 }), hostileUrl, fc.constantFrom(NaN, Infinity, -1, 0, 1e12, null, true, [], {}, ['self'], ['*'], ['null']))
const fieldName = fc.oneof(fc.constantFrom(...Object.keys(goodManifest)), nasty, fc.string({ maxLength: 8 }))
const hostileManifest = fc.oneof(
  fc.tuple(fieldName, value).map(([k, v]) => JSON.stringify({ ...goodManifest, [k]: v })),
  fc.tuple(fc.dictionary(fieldName, value, { maxKeys: 5 })).map(([d]) => JSON.stringify({ ...goodManifest, ...d })),
  fc.record({ needs: fc.record({ network: fc.oneof(fc.array(fc.oneof(fc.constant('self'), hostileUrl), { maxLength: 5 }), value), localAI: value, camera: value }, { requiredKeys: [] }) }, { requiredKeys: [] }).map((o) => JSON.stringify({ ...goodManifest, ...o })),
  fc.record({ versions: fc.oneof(hostileUrl, fc.constantFrom('https://{version}.example.edu/', `${LABS}{version}`, `${LABS}/{version}/../../x`, 'https://evil.example/{version}', `${LABS}/{version}@evil.example/`)) }).map((o) => JSON.stringify({ ...goodManifest, ...o })),
  // a "__proto__" key arrives as an own key, the way JSON.parse keeps it
  fc.constant(JSON.stringify(goodManifest).replace(/^\{/, '{"__proto__":{"polluted":true},')),
  fc.anything().map((v) => { try { return JSON.stringify(v) ?? 'null' } catch { return 'null' } }),
  bigString,
)
const fetchBody = (body) => async () => ({ ok: true, status: 200, headers: new Map(), text: async () => body })

function assertSafe(r, { manifest, pageOrigin = SITE }) {
  assert.equal(typeof r, 'object')
  assert.equal(({}).polluted, undefined, 'Object.prototype untouched')
  if (!r.ok) {
    assert.equal(typeof r.error, 'string')
    return
  }
  const u = new URL(r.labUrl)
  assert.ok(u.protocol === 'https:' || u.protocol === 'http:', r.labUrl)
  assert.ok(isOrigin(r.labOrigin) && u.origin === r.labOrigin, r.labUrl)
  assert.notEqual(r.labOrigin, pageOrigin, 'never the page origin')
  assert.ok(!u.username && !u.password)
  if (u.protocol === 'http:') assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(pageOrigin).hostname), 'http on this computer only from a page on this computer')
  if (r.mode === 'manifest') assert.equal(r.labOrigin, new URL(manifest).origin, 'a manifest lab stays on the manifest origin')
  else {
    assert.equal(r.mode, 'plain')
    assert.equal(r.protocol, false)
    assert.equal(r.localAI, false)
  }
  assert.ok(typeof r.name === 'string' && r.name.length <= 120)
  assert.ok(Number.isInteger(r.minHeight) && r.minHeight >= 0 && r.minHeight <= HEIGHT.max)
  assert.ok(r.aspect === null || (r.aspect.length === 2 && r.aspect.every((n) => Number.isInteger(n) && n > 0)))
  const a = frameAttributes({ labUrl: r.labUrl, hostOrigin: pageOrigin, title: r.name, localAI: r.localAI, protocol: r.mode === 'manifest' && r.protocol })
  assert.equal(a.sandbox, SANDBOX)
  assert.equal(a.allow, r.mode === 'manifest' && r.protocol && r.localAI === true ? ALLOW_LOCAL_AI : ALLOW)
  const host = new URL(a.src).searchParams.getAll('hax-lab-host')
  assert.deepEqual(host, r.mode === 'manifest' && r.protocol ? [pageOrigin] : [])
  assert.equal(new URL(a.src).origin, r.labOrigin)
  const n = needsOf(r)
  assert.equal(mayStartWithoutAsking(r, true), r.mode === 'manifest' && n.onlySelf && r.version === r.currentVersion)
  assert.equal(mayStartWithoutAsking(r, false), false)
  if (n.onlySelf) assert.ok(!n.localAI && !n.camera && n.others.length === 0)
  const p = needsPanel(r, { name: r.name || 'Lab', t: EMBED_STRINGS })
  assert.ok(typeof p.intro === 'string' && p.intro.length > 0 && Array.isArray(p.items))
}

test('hostile manifests: resolution never throws and never leaves the manifest origin', async () => {
  await fc.assert(fc.asyncProperty(hostileManifest, hostileVersion, async (body, version) => {
    const r = await resolveLab({ manifest: M, version }, { pageOrigin: SITE, fetchImpl: fetchBody(body) })
    assertSafe(r, { manifest: M })
  }), fuzzConfig(3101))
})

test('hostile manifests with a Tier 0 src: a fallback is still safe', async () => {
  await fc.assert(fc.asyncProperty(hostileManifest, hostileUrl, async (body, src) => {
    const r = await resolveLab({ manifest: M, src }, { pageOrigin: SITE, fetchImpl: fetchBody(body) })
    assertSafe(r, { manifest: M })
    if (r.ok && r.mode === 'plain') assert.equal(typeof r.fallbackFrom, 'string')
  }), fuzzConfig(3102))
})

test('hostile attributes: any manifest, version and src, on any page origin', async () => {
  const pageOrigin = fc.constantFrom(SITE, LABS, 'http://localhost:8130', 'https://localhost:8443', 'null', '')
  await fc.assert(fc.asyncProperty(hostileUrl, hostileVersion, hostileUrl, pageOrigin, async (manifest, version, src, page) => {
    // whatever the address, the lab origin answers with a good manifest
    const body = (() => { try { const o = new URL(manifest).origin; return JSON.stringify({ ...goodManifest, url: `${o}/v/`, versions: `${o}/{version}/` }) } catch { return '{}' } })()
    const r = await resolveLab({ manifest, version, src }, { pageOrigin: page, fetchImpl: fetchBody(body) })
    assertSafe(r, { manifest, pageOrigin: page })
    if (r.ok && r.mode === 'manifest' && version && version.trim() && version.trim() !== '1.2.0') {
      assert.ok(r.labUrl.includes(encodeURIComponent(version.trim())), 'the pinned version is the one used')
    }
  }), fuzzConfig(3103))
})

// list manifests (version 1): good, hostile and duplicate entries, any lab id asked for
const listEntry = (id) => fc.oneof(
  fc.constant({ ...goodManifest, haxLab: undefined, id }),
  fc.tuple(fieldName, value).map(([k, v]) => ({ ...goodManifest, haxLab: undefined, id, [k]: v })),
  fc.constantFrom(
    { ...goodManifest, haxLab: undefined, id, url: 'https://evil.example/v/' },
    { ...goodManifest, haxLab: undefined, id, icon: 'https://cdn.example/i.svg' },
    { ...goodManifest, haxLab: undefined, id, versions: 'https://evil.example/{version}/' },
    { ...goodManifest, haxLab: undefined, id, needs: { network: ['self', 'https://ai.example'], localAI: true } },
    { ...goodManifest, haxLab: undefined, id, license: { id: 'MIT', url: 'https://opensource.org/license/mit' } },
  ),
)
const labIds = fc.constantFrom('a', 'b', 'c', 'lab')
const hostileList = fc.oneof(
  fc.array(fc.tuple(labIds, fc.nat()), { maxLength: 6 }).chain((ids) => fc.tuple(...ids.map(([id]) => listEntry(id)))),
  fc.nat(60).map((n) => Array.from({ length: n }, (_, i) => ({ ...goodManifest, haxLab: undefined, id: `l-${i}` }))),
).chain((labs) => fc.oneof(
  fc.constant({ haxLab: 1, publisher: { name: 'P', url: 'https://anywhere.example/' }, labs }),
  fc.tuple(fc.constantFrom('haxLab', 'publisher', 'labs', '__proto__'), value).map(([k, v]) => ({ haxLab: 1, publisher: { name: 'P' }, labs, [k]: v })),
)).map((m) => JSON.stringify(m))
const hostileLab = fc.oneof(labIds, fc.constantFrom('', ' a ', 'l-0', 'l-55', '__proto__', 'constructor', 'A', 'a/b'), bigString)

test('hostile list manifests: the lab asked for, or none; every rule applies to its entry', async () => {
  await fc.assert(fc.asyncProperty(hostileList, hostileLab, hostileVersion, async (body, lab, version) => {
    const r = await resolveLab({ manifest: M, lab, version }, { pageOrigin: SITE, fetchImpl: fetchBody(body) })
    assertSafe(r, { manifest: M })
    if (!r.ok) return
    const m = JSON.parse(body)
    const want = typeof lab === 'string' ? lab.trim() : ''
    if (want) assert.equal(r.lab, want, 'the lab asked for, never another')
    else assert.equal(m.labs.length, 1, 'no lab id only with one lab listed')
    const ids = m.labs.map((l) => l.id)
    assert.equal(new Set(ids).size, ids.length, 'never from a list with a duplicate id')
    assert.ok(m.labs.length <= 50)
    const e = m.labs.find((l) => l.id === r.lab)
    assert.equal(r.currentVersion, e.version, 'the needs and version are that entry\'s')
  }), fuzzConfig(3105))
})

test('hostile frame inputs: the sandbox never widens and allow widens only with protocol and localAI both true', () => {
  fc.assert(fc.property(fc.anything(), fc.anything(), fc.anything(), (localAI, protocol, iso) => {
    const a = frameAttributes({ labUrl: `${LABS}/x/`, hostOrigin: SITE, title: 't', localAI, protocol, crossOriginIsolated: iso })
    assert.equal(a.sandbox, SANDBOX)
    assert.equal(a.allow, localAI === true && protocol === true ? ALLOW_LOCAL_AI : ALLOW)
    assert.equal(a.credentialless, iso === true)
    assert.equal(new URL(a.src).searchParams.has('hax-lab-host'), protocol === true)
  }), fuzzConfig(3104))
})
