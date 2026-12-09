// <lab-embed> (elements/lab-embed): manifest resolution, version pinning,
// the origin checks, the iframe's sandbox and allow, the Tier 0 path, the
// needs panel, "start without asking", and the events. The element's logic
// lives in plain modules (lib/resolve.js, lib/session.js, lib/panel.js), so
// it runs here with fake windows; the element itself is checked in real
// Chrome (elements/lab-embed/README.md, "The demo").
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  ALLOW, ALLOW_LOCAL_AI, HEIGHT, MANIFEST_MAX, SANDBOX,
  fetchManifest, frameAttributes, isManifestUrl, labUrl, mayStartWithoutAsking, needsOf, resolveLab, resolveManifest, resolvePlain, resolveTool, sizeOf,
} from '../elements/lab-embed/lib/resolve.js'
import { LabSession, mountFrame, pageContext } from '../elements/lab-embed/lib/session.js'
import { needsPanel } from '../elements/lab-embed/lib/panel.js'
import { EMBED_STRINGS as T } from '../elements/lab-embed/lib/strings.js'
import { createLab } from '../labs/shared/hax-lab.js'
import { NETWORK_MAX, validateManifest } from '../labs/shared/hax-lab-manifest.js'
import { flush, makePair } from './_hax-lab-fakes.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SITE = 'https://site.example.edu'
const LABS = 'https://labs.example.edu'
const M = `${LABS}/.well-known/hax-lab.json`
const manifest = (over = {}) => ({
  haxLab: 0, id: 'ransomware-triage', name: 'Ransomware triage', version: '1.2.0',
  url: `${LABS}/v1.2/ransomware/`, versions: `${LABS}/{version}/ransomware/`,
  size: { minHeight: 600, aspect: '16:9' }, needs: { network: ['self'], localAI: false, camera: false },
  protocol: [1], goals: [{ id: 'find-patient-zero', label: 'Find patient zero' }], ...over,
})
const fetchJson = (body, status = 200) => {
  const calls = []
  const f = async (url, init) => {
    calls.push({ url, init })
    return { ok: status === 200, status, headers: new Map(), text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) }
  }
  f.calls = calls
  return f
}
const noFetch = () => { throw new Error('no fetch expected') }
const opts = (body, extra = {}) => ({ pageOrigin: SITE, fetchImpl: fetchJson(body), ...extra })

// ------------------------------------------------------------ resolution

test('a manifest resolves to its own url, name, size and needs', async () => {
  const r = await resolveLab({ manifest: M }, opts(manifest()))
  assert.equal(r.ok, true)
  assert.deepEqual([r.mode, r.protocol, r.labUrl, r.labOrigin, r.name, r.version, r.minHeight, r.note], ['manifest', true, `${LABS}/v1.2/ransomware/`, LABS, 'Ransomware triage', '1.2.0', 600, ''])
  assert.deepEqual(r.aspect, [16, 9])
  assert.deepEqual(r.goals, [{ id: 'find-patient-zero', label: 'Find patient zero' }])
  assert.equal(r.localAI, false)
})

test('the manifest is fetched without cookies or redirects', async () => {
  const f = fetchJson(manifest())
  await resolveManifest(M, '', { pageOrigin: SITE, fetchImpl: f })
  assert.equal(f.calls.length, 1)
  assert.equal(f.calls[0].url, M)
  assert.equal(f.calls[0].init.credentials, 'omit')
  assert.equal(f.calls[0].init.redirect, 'error')
  assert.ok(f.calls[0].init.signal, 'with a time limit')
  assert.equal(f.calls[0].init.referrerPolicy, 'strict-origin-when-cross-origin', 'the lab spec\'s referrer policy')
})

test('version pinning: through versions, the same version, or a note when there is no versions', async () => {
  let r = await resolveLab({ manifest: M, version: '1.0.0' }, opts(manifest()))
  assert.deepEqual([r.labUrl, r.version, r.note], [`${LABS}/1.0.0/ransomware/`, '1.0.0', ''])
  r = await resolveLab({ manifest: M, version: '1.2.0' }, opts(manifest()))
  assert.equal(r.labUrl, `${LABS}/v1.2/ransomware/`, 'the current version uses url')
  r = await resolveLab({ manifest: M, version: ' 1.0.0 ' }, opts(manifest()))
  assert.equal(r.version, '1.0.0', 'spaces around the version are ignored')
  r = await resolveLab({ manifest: M, version: '1.0.0' }, opts(manifest({ versions: undefined })))
  assert.deepEqual([r.labUrl, r.version, r.note], [`${LABS}/v1.2/ransomware/`, '1.2.0', 'version-unavailable'])
})

test('version pinning: a bad version is refused before any fetch', async () => {
  for (const v of ['../../x', '1.0/../../', 'a b', '%2e%2e', '@evil.example', '#x', '?x', 'x'.repeat(41), '.hidden', '1.0.0:80', 'v1', 'latest', '1.0.0+build', '1.0', '1', `1.0.0-${'a'.repeat(35)}`, '1.0.0-']) {
    const r = await resolveManifest(M, v, { pageOrigin: SITE, fetchImpl: noFetch })
    assert.equal(r.error, 'version', v)
  }
})

test('version pinning: the versioned address is checked again for the manifest origin', async () => {
  // a manifest whose versions template puts the version in the host name: it
  // passes validateManifest with its own version, but a pinned version would
  // move the lab to another origin
  const at = 'https://v1.2.0.example.edu'
  const m = manifest({ url: `${at}/lab/`, versions: 'https://v{version}.example.edu/lab/' })
  const ok = await resolveManifest(`${at}/.well-known/hax-lab.json`, '1.2.0', { pageOrigin: SITE, fetchImpl: fetchJson(m) })
  assert.equal(ok.ok, true)
  const moved = await resolveManifest(`${at}/.well-known/hax-lab.json`, '1.0.0', { pageOrigin: SITE, fetchImpl: fetchJson(m) })
  assert.equal(moved.error, 'manifest-invalid')
})

test('a manifest whose addresses are on another origin is refused', async () => {
  for (const over of [{ url: 'https://evil.example/' }, { versions: 'https://evil.example/{version}/' }, { icon: 'https://evil.example/i.svg' }]) {
    assert.equal((await resolveLab({ manifest: M }, opts(manifest(over)))).error, 'manifest-invalid', JSON.stringify(over))
  }
})

test('bad manifests: not JSON, too big, not found, not valid', async () => {
  const err = async (body, status) => (await resolveLab({ manifest: M }, opts(body, { fetchImpl: fetchJson(body, status) }))).error
  assert.equal(await err('not json'), 'manifest-fetch')
  assert.equal(await err('<!doctype html><p>404</p>'), 'manifest-fetch')
  assert.equal(await err('x'.repeat(MANIFEST_MAX + 1)), 'manifest-invalid')
  assert.equal(await err({}, 404), 'manifest-fetch')
  assert.equal(await err({ haxLab: 1 }), 'manifest-invalid')
  assert.equal(await err([]), 'manifest-invalid')
  assert.equal(await err('null'), 'manifest-invalid')
  assert.equal(await err(manifest({ protocol: 'x' })), 'manifest-invalid')
  assert.equal((await resolveLab({ manifest: M }, { pageOrigin: SITE, fetchImpl: async () => { throw new TypeError('redirect') } })).error, 'manifest-fetch')
})

test('the size cap holds while reading: a big Content-Length or a long stream is cut off', async () => {
  const big = await fetchManifest(M, { fetchImpl: async () => ({ ok: true, headers: new Map([['content-length', String(10 * 1024 * 1024)]]), text: async () => { throw new Error('should not read') } }) })
  assert.equal(big.error, 'manifest-invalid')
  let reads = 0
  let cancelled = false
  const chunk = new TextEncoder().encode('x'.repeat(16 * 1024))
  const stream = { getReader: () => ({ read: async () => { reads++; return { done: false, value: chunk } }, cancel: async () => { cancelled = true } }) }
  const r = await fetchManifest(M, { fetchImpl: async () => ({ ok: true, headers: new Map(), body: stream }) })
  assert.equal(r.error, 'manifest-invalid')
  assert.ok(reads <= Math.ceil(MANIFEST_MAX / chunk.length) + 1 && cancelled, `stopped after ${reads} reads`)
})

test('a manifest that never answers times out', async () => {
  const hang = (url, init) => new Promise((resolve, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))))
  const r = await fetchManifest(M, { fetchImpl: hang, timeoutMs: 20 })
  assert.equal(r.error, 'manifest-fetch')
})

test('size: minHeight is capped and a zero or silly aspect is ignored', () => {
  assert.deepEqual(sizeOf({ size: { minHeight: 9000 } }), { minHeight: HEIGHT.max, aspect: null })
  assert.deepEqual(sizeOf({ size: { aspect: '16:0' } }).aspect, null)
  assert.deepEqual(sizeOf({ size: { aspect: '0:9' } }).aspect, null)
  assert.deepEqual(sizeOf({ size: { aspect: '4:3' } }).aspect, [4, 3])
  assert.deepEqual(sizeOf({}), { minHeight: 0, aspect: null })
  assert.deepEqual(sizeOf(null), { minHeight: 0, aspect: null })
})

// ---------------------------------------------------------- origin checks

test('a lab on the page\'s own origin is refused, as a manifest, a plain src or a fallback', async () => {
  assert.equal((await resolveLab({ manifest: `${SITE}/.well-known/hax-lab.json` }, { pageOrigin: SITE, fetchImpl: noFetch })).error, 'same-origin')
  assert.equal((await resolveLab({ src: `${SITE}/labs/soc/` }, { pageOrigin: SITE })).error, 'same-origin')
  const r = await resolveLab({ manifest: `${SITE}/.well-known/hax-lab.json`, src: `${SITE}/labs/soc/` }, { pageOrigin: SITE, fetchImpl: noFetch })
  assert.equal(r.ok, false)
  assert.equal(r.error, 'same-origin')
})

test('only https (or http on localhost) addresses: no blob:, data:, javascript:, file:, credentials', async () => {
  const bad = [
    `blob:${LABS}/0b1c2d3e-aaaa-bbbb-cccc-000000000000`, `blob:${SITE}/x`, 'data:text/html,<script>alert(1)</script>', 'javascript:alert(1)',
    'file:///etc/passwd', 'ftp://labs.example.edu/', 'http://labs.example.edu/x', 'http://192.168.1.10/', 'ws://localhost/',
    'https://user:pass@labs.example.edu/', 'https://user@labs.example.edu/', '//labs.example.edu/', '/labs/soc/', 'labs/soc', ' ', `https://labs.example.edu/${'a'.repeat(2000)}`,
  ]
  for (const u of bad) {
    assert.equal(labUrl(u), null, u)
    assert.equal((await resolveLab({ src: u }, { pageOrigin: SITE })).error, 'bad-url', u)
    assert.equal((await resolveLab({ manifest: u }, { pageOrigin: SITE, fetchImpl: noFetch })).ok, false, u)
  }
  const local = { pageOrigin: 'http://localhost:8130' }
  assert.ok(labUrl('http://localhost:5173/x', local) && labUrl('http://127.0.0.1:5173/x', local) && labUrl('http://[::1]:8080/', local))
})

test('http on this computer only from a page on this computer', async () => {
  const L = 'http://127.0.0.1:5173'
  const m = manifest({ url: `${L}/labs/soc/`, versions: undefined })
  for (const page of [SITE, 'https://localhost.example.edu', '', 'null']) {
    assert.equal(labUrl(`${L}/x`, { pageOrigin: page }), null, page)
    assert.equal((await resolveLab({ manifest: `${L}/.well-known/hax-lab.json` }, { pageOrigin: page, fetchImpl: noFetch })).error, 'bad-url', page)
    assert.equal((await resolveLab({ src: `${L}/labs/soc/` }, { pageOrigin: page })).error, 'bad-url', page)
  }
  for (const page of ['http://localhost:8130', 'https://localhost:8443', 'http://127.0.0.1:8080', 'http://[::1]:8000']) {
    const r = await resolveLab({ manifest: `${L}/.well-known/hax-lab.json` }, { pageOrigin: page, fetchImpl: fetchJson(m) })
    assert.deepEqual([r.ok, r.labOrigin], [true, L], page)
  }
  // https labs are fine from a local page too
  assert.ok(labUrl(`${LABS}/x`, { pageOrigin: 'http://localhost:8130' }))
})

test('needs.network lists at most 20 entries', async () => {
  const many = (n) => manifest({ needs: { network: ['self', ...Array.from({ length: n - 1 }, (_, i) => `https://h${i}.example.org`)] } })
  assert.equal(validateManifest(many(20), M).ok, true)
  assert.equal(NETWORK_MAX, 20)
  const v = validateManifest(many(21), M)
  assert.equal(v.ok, false)
  assert.match(v.errors.join(' '), /at most 20/)
  assert.equal((await resolveLab({ manifest: M }, opts(many(21)))).error, 'manifest-invalid')
})

test('a manifest address must end in /.well-known/hax-lab.json', async () => {
  assert.equal((await resolveLab({ manifest: `${LABS}/hax-lab.json` }, { pageOrigin: SITE, fetchImpl: noFetch })).error, 'manifest-url')
  assert.ok(isManifestUrl(M) && !isManifestUrl(`${LABS}/x`) && !isManifestUrl(`blob:${M}`))
})

// ---------------------------------------------------------------- Tier 0

test('Tier 0: a plain src never fetches, never speaks the protocol and never gets local network access', async () => {
  const r = await resolveLab({ src: `${LABS}/cyberchef/` }, { pageOrigin: SITE, fetchImpl: noFetch })
  assert.deepEqual([r.ok, r.mode, r.protocol, r.localAI, r.labOrigin], [true, 'plain', false, false, LABS])
  assert.equal(mayStartWithoutAsking(r, true), false, 'Tier 0 always asks')
  const a = frameAttributes({ labUrl: r.labUrl, hostOrigin: SITE, title: 'CyberChef', protocol: false, localAI: true })
  assert.equal(new URL(a.src).searchParams.has('hax-lab-host'), false)
  assert.equal(a.allow, ALLOW)
  assert.equal(a.sandbox, SANDBOX)
})

test('Tier 0 fallback: when the manifest fails, a plain src is used, and says why', async () => {
  const r = await resolveLab({ manifest: M, src: `${LABS}/soc/` }, opts({}, { fetchImpl: fetchJson({}, 500) }))
  assert.deepEqual([r.ok, r.mode, r.fallbackFrom, r.protocol], [true, 'plain', 'manifest-fetch', false])
  const bad = await resolveLab({ manifest: M, src: `${LABS}/soc/` }, opts(manifest({ url: 'https://evil.example/' })))
  assert.equal(bad.fallbackFrom, 'manifest-invalid')
  const none = await resolveLab({ manifest: M }, opts({}, { fetchImpl: fetchJson({}, 500) }))
  assert.equal(none.ok, false, 'no src: no fallback')
  const both = await resolveLab({ manifest: M, src: 'javascript:alert(1)' }, opts({}, { fetchImpl: fetchJson({}, 500) }))
  assert.deepEqual([both.ok, both.error, both.manifestError], [false, 'bad-url', 'manifest-fetch'])
  assert.equal((await resolveLab({}, {})).error, 'no-lab')
})

test('<cyber-lab tool>: a manifest address is Tier 1, any other address Tier 0', async () => {
  assert.equal((await resolveTool(M, '', opts(manifest()))).mode, 'manifest')
  assert.equal((await resolveTool(`${LABS}/soc/`, '', { pageOrigin: SITE, fetchImpl: noFetch })).mode, 'plain')
})

// --------------------------------------------- list manifests (version 1)

// one origin, several labs: `lab` picks one, and every rule is about that entry
const entry = (id, over = {}) => {
  const { haxLab, ...m } = manifest({ id, name: `Lab ${id}`, url: `${LABS}/v1.2/${id}/`, versions: `${LABS}/{version}/${id}/`, ...over })
  return m
}
const listOf = (labs, over = {}) => ({ haxLab: 1, publisher: { name: 'Example labs', url: 'https://example.edu/' }, labs, ...over })
const two = (a = {}, b = {}) => listOf([entry('ransomware', a), entry('phishing', b)])

test('a list manifest: lab names the entry; its own url, name, goals and needs are used', async () => {
  const body = two({}, { name: 'Phishing', needs: { network: ['self', 'https://ai.example'], localAI: true }, goals: [{ id: 'spot', label: 'Spot it' }] })
  const r = await resolveLab({ manifest: M, lab: 'phishing' }, opts(body))
  assert.deepEqual([r.ok, r.mode, r.lab, r.labUrl, r.name, r.localAI], [true, 'manifest', 'phishing', `${LABS}/v1.2/phishing/`, 'Phishing', true])
  assert.deepEqual(r.goals, [{ id: 'spot', label: 'Spot it' }])
  assert.deepEqual(needsOf(r).others, ['https://ai.example'])
  const a = await resolveLab({ manifest: M, lab: 'ransomware' }, opts(body))
  assert.deepEqual([a.lab, a.labUrl, a.localAI], ['ransomware', `${LABS}/v1.2/ransomware/`, false])
})

test('a list manifest: lab is needed when more than one is listed, and must be listed', async () => {
  const err = async (lab, body = two()) => (await resolveLab({ manifest: M, lab }, opts(body))).error
  assert.equal(await err(''), 'lab-needed')
  assert.equal(await err('   '), 'lab-needed')
  assert.equal(await err('nope'), 'lab-unknown')
  assert.equal(await err('__proto__'), 'lab-unknown')
  assert.equal(await err('Phishing'), 'lab-unknown', 'ids are exact')
  // with one lab listed, lab may be left out; a wrong one is still refused
  assert.equal((await resolveLab({ manifest: M }, opts(listOf([entry('only')])))).lab, 'only')
  assert.equal(await err('other', listOf([entry('only')])), 'lab-unknown')
  // a malformed id is refused before any fetch
  assert.equal((await resolveLab({ manifest: M, lab: '../x' }, { pageOrigin: SITE, fetchImpl: noFetch })).error, 'lab-unknown')
  // a duplicate id fails the whole manifest
  assert.equal(await err('ransomware', listOf([entry('ransomware'), entry('ransomware')])), 'manifest-invalid')
  // too many labs
  assert.equal(await err('l-0', listOf(Array.from({ length: 101 }, (_, i) => entry(`l-${i}`, { goals: [] })))), 'manifest-invalid')
  // and these errors fall back to a plain src, saying why
  const fb = await resolveLab({ manifest: M, lab: 'nope', src: `${LABS}/plain/` }, opts(two()))
  assert.deepEqual([fb.mode, fb.fallbackFrom, fb.protocol], ['plain', 'lab-unknown', false])
  assert.ok(T['error-lab-needed'] && T['error-lab-unknown'])
})

test('a list manifest: version pinning uses the chosen entry\'s versions', async () => {
  const body = two({ versions: undefined }, {})
  const p = await resolveLab({ manifest: M, lab: 'phishing', version: '1.0.0' }, opts(body))
  assert.deepEqual([p.labUrl, p.version, p.currentVersion, p.note], [`${LABS}/1.0.0/phishing/`, '1.0.0', '1.2.0', ''])
  const r = await resolveLab({ manifest: M, lab: 'ransomware', version: '1.0.0' }, opts(body))
  assert.deepEqual([r.labUrl, r.version, r.note], [`${LABS}/v1.2/ransomware/`, '1.2.0', 'version-unavailable'], 'no versions on this entry')
})

test('a list manifest: any entry off the origin fails the manifest; reference links may be anywhere', async () => {
  for (const over of [{ url: 'https://evil.example/x/' }, { icon: 'https://cdn.example/i.svg' }, { versions: 'https://evil.example/{version}/' }]) {
    // even when the page asks for the other, good, lab
    assert.equal((await resolveLab({ manifest: M, lab: 'ransomware' }, opts(two({}, over)))).error, 'manifest-invalid', JSON.stringify(over))
  }
  const refs = two({ license: { id: 'CC-BY-4.0', url: 'https://creativecommons.org/licenses/by/4.0/' }, author: { name: 'Jane', url: 'https://jane.example/' } })
  assert.equal((await resolveLab({ manifest: M, lab: 'ransomware' }, opts(refs))).ok, true)
})

test('a list manifest: start without asking and the loopback rule apply to the chosen entry', async () => {
  const body = two({}, { needs: { network: ['self'], localAI: true } })
  assert.equal(mayStartWithoutAsking(await resolveLab({ manifest: M, lab: 'ransomware' }, opts(body)), true), true)
  assert.equal(mayStartWithoutAsking(await resolveLab({ manifest: M, lab: 'phishing' }, opts(body)), true), false)
  assert.equal(mayStartWithoutAsking(await resolveLab({ manifest: M, lab: 'ransomware', version: '1.0.0' }, opts(body)), true), false, 'a pinned other version asks')
  const L = 'http://127.0.0.1:5173'
  const local = listOf([entry('soc', { url: `${L}/labs/soc/`, versions: undefined })])
  assert.equal((await resolveLab({ manifest: `${L}/.well-known/hax-lab.json`, lab: 'soc' }, { pageOrigin: SITE, fetchImpl: noFetch })).error, 'bad-url', 'a published page never reaches this computer')
  const ok = await resolveLab({ manifest: `${L}/.well-known/hax-lab.json`, lab: 'soc' }, { pageOrigin: 'http://localhost:8130', fetchImpl: fetchJson(local) })
  assert.deepEqual([ok.ok, ok.labOrigin, ok.lab], [true, L, 'soc'])
})

test('a draft-0 manifest still resolves, with or without its lab id', async () => {
  const old = manifest()
  assert.equal((await resolveLab({ manifest: M }, opts(old))).lab, 'ransomware-triage')
  assert.equal((await resolveLab({ manifest: M, lab: 'ransomware-triage' }, opts(old))).ok, true)
  assert.equal((await resolveLab({ manifest: M, lab: 'soc' }, opts(old))).error, 'lab-unknown')
})

test('the session passes lab through, and <cyber-lab tool-lab> reaches resolveTool', async () => {
  const pair = makePair()
  const { s } = session(pair, fetchJson(two()))
  assert.equal((await s.resolve({ manifest: M, lab: 'phishing' })).resolved.lab, 'phishing')
  assert.equal((await s.resolve({ manifest: M })).error, 'lab-needed')
  assert.equal((await resolveTool(M, '', { lab: 'phishing', ...opts(two()) })).lab, 'phishing')
  assert.equal((await resolveTool(M, '', opts(two()))).error, 'lab-needed')
  // a plain tool address ignores lab: Tier 0 has no manifest to pick from
  assert.equal((await resolveTool(`${LABS}/x/`, '', { lab: 'phishing', pageOrigin: SITE, fetchImpl: noFetch })).mode, 'plain')
})

// ------------------------------------------------------- sandbox and allow

test('the frame: the iframe-loader sandbox, our origin in hax-lab-host, local network only with needs.localAI', async () => {
  assert.equal(SANDBOX, 'allow-scripts allow-same-origin')
  assert.equal(ALLOW, 'clipboard-write')
  assert.equal(ALLOW_LOCAL_AI, 'clipboard-write; local-network-access; local-network; loopback-network')
  const a = frameAttributes({ labUrl: `${LABS}/soc/?scenario=x&hax-lab-host=https://evil.example`, hostOrigin: SITE, title: 'SOC', protocol: true })
  assert.deepEqual(new URL(a.src).searchParams.getAll('hax-lab-host'), [SITE])
  assert.equal(new URL(a.src).searchParams.get('scenario'), 'x')
  assert.equal(a.allow, ALLOW)
  assert.equal(a.credentialless, false)
  assert.equal(a.referrerpolicy, 'strict-origin-when-cross-origin')
  assert.equal(frameAttributes({ labUrl: `${LABS}/`, hostOrigin: SITE, title: '', crossOriginIsolated: true }).credentialless, true)
  const dflt = frameAttributes({ labUrl: `${LABS}/`, hostOrigin: SITE, title: '', localAI: true })
  assert.deepEqual([new URL(dflt.src).searchParams.has('hax-lab-host'), dflt.allow], [false, ALLOW], 'without protocol: true it is Tier 0')
  for (const [needs, want] of [[{ localAI: true }, ALLOW_LOCAL_AI], [{ localAI: false }, ALLOW], [undefined, ALLOW]]) {
    const r = await resolveLab({ manifest: M }, opts(manifest({ needs })))
    assert.equal(frameAttributes({ labUrl: r.labUrl, hostOrigin: SITE, title: '', localAI: r.localAI, protocol: true }).allow, want, JSON.stringify(needs))
  }
})

/** A fake document whose iframes are the fake pair's lab frame. */
function fakeDoc(pair, lang = 'en') {
  return {
    documentElement: { lang },
    createElement(tag) {
      assert.equal(tag, 'iframe')
      const attrs = new Map()
      return Object.assign(pair.iframe, { attrs, setAttribute: (k, v) => attrs.set(k, String(v)), getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null), hasAttribute: (k) => attrs.has(k) })
    },
  }
}
const fakeBox = () => ({ kids: [], replaceChildren(...k) { this.kids = k } })

test('mountFrame: Tier 1 connects before the frame loads; Tier 0 adds no listener at all', async () => {
  const pair = makePair()
  const r1 = await resolveLab({ manifest: M }, opts(manifest({ needs: { localAI: true } })))
  const box = fakeBox()
  const { iframe, connection } = mountFrame(box, r1, { title: 'Lab', win: pair.host, doc: fakeDoc(pair) })
  assert.ok(connection)
  assert.equal(pair.host.listenerCount(), 1)
  assert.equal(iframe.getAttribute('sandbox'), SANDBOX)
  assert.equal(iframe.getAttribute('allow'), ALLOW_LOCAL_AI)
  assert.equal(iframe.style.minHeight, '600px')
  assert.equal(iframe.style.aspectRatio, '16 / 9')
  assert.ok(iframe.getAttribute('src').includes('hax-lab-host='))
  assert.deepEqual(box.kids, [iframe])
  connection.close()

  const pair0 = makePair()
  pair0.host.crossOriginIsolated = true
  const r0 = await resolveLab({ src: `${LABS}/cyberchef/` }, { pageOrigin: SITE })
  const m0 = mountFrame(fakeBox(), r0, { title: 'Lab', win: pair0.host, doc: fakeDoc(pair0) })
  assert.equal(m0.connection, null)
  assert.equal(pair0.host.listenerCount(), 0, 'Tier 0 never listens for lab messages')
  assert.equal(m0.iframe.getAttribute('src'), `${LABS}/cyberchef/`)
  assert.equal(m0.iframe.getAttribute('allow'), ALLOW)
  assert.ok(m0.iframe.hasAttribute('credentialless'))
})

test('a manifest that does not list protocol 1 is framed but not spoken to', async () => {
  const pair = makePair()
  const r = await resolveLab({ manifest: M }, opts(manifest({ protocol: [2] })))
  assert.equal(r.protocol, false)
  const m = mountFrame(fakeBox(), r, { title: 'Lab', win: pair.host, doc: fakeDoc(pair) })
  assert.equal(m.connection, null)
  assert.ok(!m.iframe.getAttribute('src').includes('hax-lab-host'))
})

test('the context sent to the lab is theme and locale only', () => {
  assert.deepEqual(pageContext({ matchMedia: () => ({ matches: true }) }, { documentElement: { lang: 'fr-CA' } }), { theme: 'dark', locale: 'fr-CA' })
  assert.deepEqual(pageContext({}, { documentElement: { lang: 'not a locale!' } }), { theme: 'light' })
  assert.deepEqual(pageContext({ matchMedia: () => { throw new Error('x') } }, null), { theme: 'light' })
})

// ------------------------------------------------------------ needs panel

test('needsOf and the panel say plainly what the lab needs', async () => {
  const r = await resolveLab({ manifest: M }, opts(manifest({ needs: { network: ['self', 'https://openrouter.ai', LABS], localAI: true, camera: true } })))
  const n = needsOf(r)
  assert.deepEqual(n.others, ['https://openrouter.ai'], 'its own origin named in full is still "self"')
  assert.equal(n.onlySelf, false)
  const p = needsPanel(r, { name: 'Ransomware triage', t: T })
  assert.match(p.intro, /^Ransomware triage runs from labs\.example\.edu\./)
  assert.deepEqual(p.items, ['Network: its own site, and openrouter.ai.', T.needsLocalAI, T.needsCamera])
  assert.equal(p.claim, T.needsClaim)
  assert.match(T.needsCamera, /does not give embedded labs the camera/, 'the camera is never granted, and the panel says so')

  const self = await resolveLab({ manifest: M }, opts(manifest()))
  assert.deepEqual(needsPanel(self, { name: 'X', t: T }).items, [T.needsNetworkSelf, T.needsNothingElse])
  const silent = await resolveLab({ manifest: M }, opts(manifest({ needs: undefined })))
  assert.deepEqual(needsPanel(silent, { name: 'X', t: T }).items, [])
  assert.match(needsPanel(silent, { name: 'X', t: T }).intro, /does not say what it needs/)
  const noNet = await resolveLab({ manifest: M }, opts(manifest({ needs: { localAI: false } })))
  assert.deepEqual(needsPanel(noNet, { name: 'X', t: T }).items, [T.needsNetworkUnknown, T.needsNothingElse])
})

test('the Tier 0 panel says in plain text that the lab is not spoken to', async () => {
  const r = await resolveLab({ src: `${LABS}/x/` }, { pageOrigin: SITE })
  const p = needsPanel(r, { name: 'X', t: T })
  assert.match(p.intro, /plain embed from labs\.example\.edu/)
  assert.match(p.intro, /can’t send this page your work/)
  assert.deepEqual([p.items, p.claim], [[], ''])
  const f = await resolveLab({ manifest: M, src: `${LABS}/x/` }, opts({}, { fetchImpl: fetchJson({}, 404) }))
  assert.match(needsPanel(f, { name: 'X', t: T }).intro, /description was not used \(it could not be loaded\)/)
})

test('start without asking: off by default, and only for a manifest that needs nothing but itself', async () => {
  const at = async (over) => resolveLab({ manifest: M }, opts(manifest(over)))
  const self = await at({})
  assert.equal(mayStartWithoutAsking(self, false), false, 'off by default')
  assert.equal(mayStartWithoutAsking(self, undefined), false)
  assert.equal(mayStartWithoutAsking(self, 'true'), false, 'only a real true')
  assert.equal(mayStartWithoutAsking(self, true), true)
  assert.equal(mayStartWithoutAsking(await at({ needs: { network: [LABS] } }), true), true, 'its own origin named in full')
  for (const needs of [{ network: ['self', 'https://openrouter.ai'] }, { network: ['self'], localAI: true }, { network: ['self'], camera: true }, { localAI: false }, undefined, { network: [] }]) {
    const r = await at({ needs })
    const want = Array.isArray(needs && needs.network) && needs.network.length === 0
    assert.equal(mayStartWithoutAsking(r, true), want, JSON.stringify(needs))
  }
})

// ----------------------------------------------------------------- events

function session(pair, fetchImpl, extra = {}) {
  const target = new EventTarget()
  const events = []
  for (const t of ['lab-embed-ready', 'lab-embed-outcome', 'lab-embed-error']) target.addEventListener(t, (e) => events.push([t, e.detail, e.bubbles, e.composed]))
  const s = new LabSession(target, { win: pair.host, doc: fakeDoc(pair), fetchImpl, ...extra })
  return { s, events, target }
}
const labSide = (pair, goals = [{ id: 'find-patient-zero', label: 'Find patient zero' }], evidence = () => ({ commands: ['ls -la'], notes: 'n' })) =>
  createLab({ hostOrigin: SITE, goals, evidence, win: pair.lab, parent: pair.lab.parent })

test('events: ready with goals, outcomes shown, evidence on request', async () => {
  const pair = makePair()
  const { s, events } = session(pair, fetchJson(manifest()))
  let st = await s.resolve({ manifest: M })
  assert.equal(st.phase, 'ask', 'it waits for the learner')
  assert.equal(st.autoStart, false)
  await assert.rejects(s.requestEvidence(), /not connected/)
  const box = fakeBox()
  assert.equal(s.start(box, { title: 'Lab' }), true)
  assert.equal(s.state.phase, 'loaded')
  assert.equal(s.start(box, { title: 'Lab' }), false, 'one start per resolve')
  const lab = labSide(pair)
  await flush()
  assert.equal(s.state.phase, 'connected')
  assert.equal(s.connected, true)
  const ready = events.filter((e) => e[0] === 'lab-embed-ready')
  assert.equal(ready.length, 1)
  assert.deepEqual(ready[0][1], { goals: [{ id: 'find-patient-zero', label: 'Find patient zero' }], name: 'Ransomware triage', version: '1.2.0', labOrigin: LABS })
  assert.deepEqual([ready[0][2], ready[0][3]], [true, true], 'bubbles and composed, so page code outside HAX shadow roots hears it')
  lab.outcome('find-patient-zero', 'met', 'found host-17')
  await flush()
  const out = events.filter((e) => e[0] === 'lab-embed-outcome')
  assert.deepEqual(out.map((e) => e[1]), [{ goal: 'find-patient-zero', label: 'Find patient zero', result: 'met', evidence: 'found host-17' }])
  assert.deepEqual(Object.keys(s.outcomes), ['find-patient-zero'])
  const ev = await Promise.all([s.requestEvidence(), flush()])
  assert.deepEqual(ev[0].commands, ['ls -la'])
  // only theme and locale ever went to the lab
  const toLab = pair.log.filter((m) => m.to === LABS)
  assert.ok(toLab.every((m) => m.target === LABS), 'never posted to "*"')
  const ctx = toLab.find((m) => m.data.type === 'context')
  assert.deepEqual(Object.keys(ctx.data).sort(), ['locale', 'protocol', 'theme', 'type', 'version'])
  s.close()
  lab.close()
})

test('events: an error for a bad manifest, and a fallback notice for Tier 0', async () => {
  const pair = makePair()
  const { s, events } = session(pair, fetchJson({}, 500))
  let st = await s.resolve({ manifest: M })
  assert.deepEqual([st.phase, st.error], ['error', 'manifest-fetch'])
  st = await s.resolve({ manifest: M, src: `${LABS}/soc/` })
  assert.equal(st.phase, 'ask')
  assert.deepEqual(events.filter((e) => e[0] === 'lab-embed-error').map((e) => e[1]), [{ error: 'manifest-fetch', fallback: false }, { error: 'manifest-fetch', fallback: true }])
  st = await s.resolve({})
  assert.equal(st.phase, 'idle')
})

test('Tier 0 in a session: no ready, no messages either way, evidence refused', async () => {
  const pair = makePair()
  const { s, events } = session(pair, noFetch)
  await s.resolve({ src: `${LABS}/soc/` })
  s.start(fakeBox(), { title: 'Lab' })
  const lab = labSide(pair) // a lab that would speak, if it were spoken to
  await flush()
  assert.equal(s.state.phase, 'loaded')
  assert.equal(events.length, 0)
  assert.equal(pair.log.filter((m) => m.to === LABS).length, 0, 'the host never posts to a Tier 0 lab')
  await assert.rejects(s.requestEvidence(), /not connected/)
  lab.close()
})

test('start refuses a lab other than the one whose panel was shown', async () => {
  const pair = makePair()
  const { s } = session(pair, fetchJson(manifest()))
  const first = (await s.resolve({ manifest: M })).resolved
  await s.resolve({ manifest: M, version: '1.0.0' })
  assert.equal(s.start(fakeBox(), { title: 'Lab', resolved: first }), false)
  assert.equal(s.state.phase, 'ask')
  assert.equal(s.start(fakeBox(), { title: 'Lab', resolved: s.state.resolved }), true)
  s.close()
})

test('a pinned version other than the current one always asks, and the panel says which version the needs describe', async () => {
  const cur = await resolveLab({ manifest: M, version: '1.2.0' }, opts(manifest()))
  assert.equal(mayStartWithoutAsking(cur, true), true, 'the current version, pinned: its needs are known')
  const old = await resolveLab({ manifest: M, version: '1.0.0' }, opts(manifest()))
  assert.deepEqual([old.version, old.currentVersion], ['1.0.0', '1.2.0'])
  assert.equal(needsOf(old).onlySelf, true)
  assert.equal(mayStartWithoutAsking(old, true), false, 'version 1.0.0 may need more than 1.2.0 says')
  const p = needsPanel(old, { name: 'X', t: T })
  assert.match(p.intro, /what it says version 1\.2\.0 needs/)
  assert.ok(p.items.some((i) => /uses version 1\.0\.0\. The lab’s description is for version 1\.2\.0/.test(i)), p.items.join(' | '))
  assert.ok(!needsPanel(cur, { name: 'X', t: T }).items.some((i) => /uses version/.test(i)))
  // a version the lab doesn't offer falls back to the current one, whose needs are known
  const none = await resolveLab({ manifest: M, version: '1.0.0' }, opts(manifest({ versions: undefined })))
  assert.equal(mayStartWithoutAsking(none, true), true)
  const pair = makePair()
  const { s } = session(pair, fetchJson(manifest()))
  assert.equal((await s.resolve({ manifest: M, version: '1.0.0', startWithoutAsking: true })).autoStart, false)
})

test('start without asking reaches the session only when it applies', async () => {
  const pair = makePair()
  const { s } = session(pair, fetchJson(manifest()))
  assert.equal((await s.resolve({ manifest: M, startWithoutAsking: true })).autoStart, true)
  const { s: s2 } = session(pair, fetchJson(manifest({ needs: { network: ['self'], localAI: true } })))
  assert.equal((await s2.resolve({ manifest: M, startWithoutAsking: true })).autoStart, false)
})

test('a new resolve or close drops the old lab: late messages are ignored', async () => {
  const pair = makePair()
  const { s, events } = session(pair, fetchJson(manifest()))
  await s.resolve({ manifest: M })
  s.start(fakeBox(), { title: 'Lab' })
  s.close()
  const lab = labSide(pair)
  await flush()
  assert.equal(events.length, 0)
  assert.equal(pair.host.listenerCount(), 0)
  lab.close()
  // a slow resolve that finishes after a newer one is dropped
  let release
  const slow = (url, init) => new Promise((r) => { release = () => r({ ok: true, headers: new Map(), text: async () => JSON.stringify(manifest({ name: 'Old' })) }) })
  const { s: s3 } = session(pair, slow)
  const first = s3.resolve({ manifest: M })
  await flush()
  s3.fetchImpl = fetchJson(manifest({ name: 'New' }))
  await s3.resolve({ manifest: M })
  release()
  await first
  assert.equal(s3.state.resolved.name, 'New')
})

test('outcomes are capped, and only for goals the lab listed', async () => {
  const pair = makePair()
  const { s, events } = session(pair, fetchJson(manifest({ goals: undefined })))
  await s.resolve({ manifest: M })
  s.start(fakeBox(), { title: 'Lab' })
  const lab = labSide(pair, [])
  await flush()
  for (let i = 0; i < 60; i++) lab.outcome(`g${i}`, 'partly')
  await flush(10)
  assert.equal(Object.keys(s.outcomes).length, 50)
  assert.equal(events.filter((e) => e[0] === 'lab-embed-outcome').length, 50)
  lab.close()
  s.close()
})

// ------------------------------------------------------------- the source

const SRC = ['lab-embed.js', ...fs.readdirSync(path.join(root, 'elements/lab-embed/lib')).filter((f) => f.endsWith('.js')).map((f) => `lib/${f}`)]

test('the element never writes HTML from strings', () => {
  for (const f of SRC) {
    const s = fs.readFileSync(path.join(root, 'elements/lab-embed', f), 'utf8')
    assert.ok(!/unsafeHTML|\.innerHTML\s*=|outerHTML\s*=|insertAdjacentHTML|document\.write|eval\(|new Function|postMessage\([^)]*['"]\*['"]/.test(s), f)
  }
})

test('outcomes are shown, never counted: <cyber-lab> hides its tool\'s and stops them reaching page code', () => {
  const s = fs.readFileSync(path.join(root, 'elements/cyber-lab/cyber-lab.js'), 'utf8')
  assert.match(s, /\.hideOutcomes="\$\{true\}"/)
  assert.match(s, /@lab-embed-outcome="\$\{this\._onToolOutcome\}"/)
  assert.match(s, /_onToolOutcome\(e\) \{\s*e\.stopPropagation\(\);\s*\}/)
  assert.ok(!/_results[^\n]*outcome|checkLab\([^)]*outcome/i.test(s), 'tool outcomes never reach the check')
  const e = fs.readFileSync(path.join(root, 'elements/lab-embed/lab-embed.js'), 'utf8')
  assert.match(e, /outcomes\.length && !this\.hideOutcomes/, 'a standalone <lab-embed> still shows them')
  assert.match(T.outcomesClaim, /not counted or recorded/)
})

test('haxProperties: the settings authors need, start without asking off, demoSchema valid', () => {
  const p = JSON.parse(fs.readFileSync(path.join(root, 'elements/lab-embed/lib/lab-embed.haxProperties.json'), 'utf8'))
  assert.deepEqual(p.settings.configure.map((s) => s.property), ['manifest', 'lab', 'version', 'src', 'labTitle'])
  assert.deepEqual(p.settings.advanced.map((s) => [s.property, s.inputMethod]), [['startWithoutAsking', 'boolean']])
  assert.deepEqual(p.designSystem, { primary: false, accent: false })
  const demo = p.demoSchema[0]
  assert.equal(demo.tag, 'lab-embed')
  assert.ok(isManifestUrl(demo.properties.manifest))
  assert.ok(!('startWithoutAsking' in demo.properties))
  assert.ok(resolvePlain(demo.properties.src).ok)
})
