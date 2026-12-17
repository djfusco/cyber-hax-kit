// <lab-embed> (elements/lab-embed), the lab block: supplier file resolution,
// picking a lab by reference, approval, version pinning, the origin checks,
// the iframe's sandbox and allow, the Tier 0 path, the needs panel, "start
// without asking", the Workbench check, and the events. The element's logic
// lives in plain modules (lib/resolve.js, lib/session.js, lib/panel.js), so
// it runs here with fake windows; the element itself is checked in real
// Chrome (elements/lab-embed/README.md, "The demo").
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  ALLOW, ALLOW_LOCAL_AI, HEIGHT, SUPPLIER_MAX, SANDBOX,
  fetchSupplier, frameAttributes, isSupplierUrl, labUrl, mayStartWithoutAsking, needsOf, resolveLab, resolveSupplier, resolvePlain, resolveTool, sizeOf,
} from '../elements/lab-embed/lib/resolve.js'
import { approvalFor, checkForWorkbench } from '../elements/lab-embed/lib/workbench.js'
import { LabSession, mountFrame, pageContext } from '../elements/lab-embed/lib/session.js'
import { needsPanel } from '../elements/lab-embed/lib/panel.js'
import { EMBED_STRINGS as T } from '../elements/lab-embed/lib/strings.js'
import { createLab } from '../labs/shared/hax-lab.js'
import { NETWORK_MAX, approvalOf, supplierSha256, validateSupplier } from '../labs/shared/lab-supplier.js'
import { flush, makePair } from './_hax-lab-fakes.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SITE = 'https://site.example.edu'
const LABS = 'https://labs.example.edu'
const M = `${LABS}/.well-known/lab-supplier.json`
const D0 = `${LABS}/.well-known/hax-lab.json`
const HOST = 'labs.example.edu'
const R = (id) => `${HOST}#${id}`
const labEntry = (over = {}) => ({
  id: 'ransomware-triage', name: 'Ransomware triage', version: '1.2.0',
  url: `${LABS}/v1.2/ransomware/`, versions: `${LABS}/{version}/ransomware/`,
  size: { minHeight: 600, aspect: '16:9' }, needs: { network: ['self'], localAI: false, camera: false },
  protocol: [1], goals: [{ id: 'find-patient-zero', label: 'Find patient zero' }], ...over,
})
const identity = (machineName = HOST) => ({ name: 'Example labs', machineName, owner: 'Example' })
/** A supplier file of one lab, served from `host`. */
const manifest = (over = {}, host = HOST) => ({ labSupplier: 1, identity: identity(host), labs: [labEntry(over)] })
/** The approval record for the one lab in a file, as the Workbench stores it. */
const approvedOf = (file, ref = R(file.labs[0].id)) => JSON.stringify(approvalOf(ref, file.labs.find((l) => R(l.id) === ref) || file.labs[0], ''))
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

test('a supplier file resolves to its lab\'s own url, name, size and needs', async () => {
  const r = await resolveLab({ supplier: M }, opts(manifest()))
  assert.equal(r.ok, true)
  assert.deepEqual([r.mode, r.protocol, r.labUrl, r.labOrigin, r.name, r.version, r.minHeight, r.note], ['supplier', true, `${LABS}/v1.2/ransomware/`, LABS, 'Ransomware triage', '1.2.0', 600, ''])
  assert.deepEqual(r.aspect, [16, 9])
  assert.deepEqual(r.goals, [{ id: 'find-patient-zero', label: 'Find patient zero' }])
  assert.equal(r.localAI, false)
})

test('the supplier file is fetched without cookies or redirects', async () => {
  const f = fetchJson(manifest())
  await resolveSupplier(M, '', { pageOrigin: SITE, fetchImpl: f })
  assert.equal(f.calls.length, 1)
  assert.equal(f.calls[0].url, M)
  assert.equal(f.calls[0].init.credentials, 'omit')
  assert.equal(f.calls[0].init.redirect, 'error')
  assert.ok(f.calls[0].init.signal, 'with a time limit')
  assert.equal(f.calls[0].init.referrerPolicy, 'strict-origin-when-cross-origin', 'the lab spec\'s referrer policy')
})

test('version pinning: through versions, the same version, or a note when there is no versions', async () => {
  let r = await resolveLab({ supplier: M, version: '1.0.0' }, opts(manifest()))
  assert.deepEqual([r.labUrl, r.version, r.note], [`${LABS}/1.0.0/ransomware/`, '1.0.0', ''])
  r = await resolveLab({ supplier: M, version: '1.2.0' }, opts(manifest()))
  assert.equal(r.labUrl, `${LABS}/v1.2/ransomware/`, 'the current version uses url')
  r = await resolveLab({ supplier: M, version: ' 1.0.0 ' }, opts(manifest()))
  assert.equal(r.version, '1.0.0', 'spaces around the version are ignored')
  r = await resolveLab({ supplier: M, version: '1.0.0' }, opts(manifest({ versions: undefined })))
  assert.deepEqual([r.labUrl, r.version, r.note], [`${LABS}/v1.2/ransomware/`, '1.2.0', 'version-unavailable'])
})

test('version pinning: a bad version is refused before any fetch', async () => {
  for (const v of ['../../x', '1.0/../../', 'a b', '%2e%2e', '@evil.example', '#x', '?x', 'x'.repeat(41), '.hidden', '1.0.0:80', 'v1', 'latest', '1.0.0+build', '1.0', '1', `1.0.0-${'a'.repeat(35)}`, '1.0.0-']) {
    const r = await resolveSupplier(M, v, { pageOrigin: SITE, fetchImpl: noFetch })
    assert.equal(r.error, 'version', v)
  }
})

test('version pinning: the versioned address is checked again for the supplier\'s origin', async () => {
  // a manifest whose versions template puts the version in the host name: it
  // passes validateSupplier with its own version, but a pinned version would
  // move the lab to another origin
  const at = 'https://v1.2.0.example.edu'
  const m = manifest({ url: `${at}/lab/`, versions: 'https://v{version}.example.edu/lab/' }, 'v1.2.0.example.edu')
  const ok = await resolveSupplier(`${at}/.well-known/lab-supplier.json`, '1.2.0', { pageOrigin: SITE, fetchImpl: fetchJson(m) })
  assert.equal(ok.ok, true)
  const moved = await resolveSupplier(`${at}/.well-known/lab-supplier.json`, '1.0.0', { pageOrigin: SITE, fetchImpl: fetchJson(m) })
  assert.equal(moved.error, 'supplier-invalid')
})

test('a supplier file whose addresses are on another origin is refused', async () => {
  for (const over of [{ url: 'https://evil.example/' }, { versions: 'https://evil.example/{version}/' }, { icon: 'https://evil.example/i.svg' }]) {
    assert.equal((await resolveLab({ supplier: M }, opts(manifest(over)))).error, 'supplier-invalid', JSON.stringify(over))
  }
})

test('bad supplier files: not JSON, too big, not found, not valid', async () => {
  const err = async (body, status) => (await resolveLab({ supplier: M }, opts(body, { fetchImpl: fetchJson(body, status) }))).error
  assert.equal(await err('not json'), 'supplier-fetch')
  assert.equal(await err('<!doctype html><p>404</p>'), 'supplier-fetch')
  assert.equal(await err('x'.repeat(SUPPLIER_MAX + 1)), 'supplier-invalid')
  assert.equal(await err({}, 404), 'supplier-fetch')
  assert.equal(await err({ labSupplier: 1 }), 'supplier-invalid')
  assert.equal(await err({ haxLab: 1, publisher: { name: 'P' }, labs: manifest().labs }), 'supplier-invalid', 'the shape before version 1')
  assert.equal(await err(manifest({}, 'other.example.edu')), 'supplier-invalid', 'a machineName that is not the serving host')
  assert.equal(await err([]), 'supplier-invalid')
  assert.equal(await err('null'), 'supplier-invalid')
  assert.equal(await err(manifest({ protocol: 'x' })), 'supplier-invalid')
  assert.equal((await resolveLab({ supplier: M }, { pageOrigin: SITE, fetchImpl: async () => { throw new TypeError('redirect') } })).error, 'supplier-fetch')
})

test('the size cap holds while reading: a big Content-Length or a long stream is cut off', async () => {
  const big = await fetchSupplier(M, { fetchImpl: async () => ({ ok: true, headers: new Map([['content-length', String(10 * 1024 * 1024)]]), text: async () => { throw new Error('should not read') } }) })
  assert.equal(big.error, 'supplier-invalid')
  let reads = 0
  let cancelled = false
  const chunk = new TextEncoder().encode('x'.repeat(16 * 1024))
  const stream = { getReader: () => ({ read: async () => { reads++; return { done: false, value: chunk } }, cancel: async () => { cancelled = true } }) }
  const r = await fetchSupplier(M, { fetchImpl: async () => ({ ok: true, headers: new Map(), body: stream }) })
  assert.equal(r.error, 'supplier-invalid')
  assert.ok(reads <= Math.ceil(SUPPLIER_MAX / chunk.length) + 1 && cancelled, `stopped after ${reads} reads`)
})

test('a supplier file that never answers times out', async () => {
  const hang = (url, init) => new Promise((resolve, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))))
  const r = await fetchSupplier(M, { fetchImpl: hang, timeoutMs: 20 })
  assert.equal(r.error, 'supplier-fetch')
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

test('a lab on the page\'s own origin is refused, as a supplier file, a plain src or a fallback', async () => {
  assert.equal((await resolveLab({ supplier: `${SITE}/.well-known/lab-supplier.json` }, { pageOrigin: SITE, fetchImpl: noFetch })).error, 'same-origin')
  assert.equal((await resolveLab({ supplier: `${SITE}/.well-known/hax-lab.json` }, { pageOrigin: SITE, fetchImpl: noFetch })).error, 'same-origin')
  assert.equal((await resolveLab({ src: `${SITE}/labs/soc/` }, { pageOrigin: SITE })).error, 'same-origin')
  const r = await resolveLab({ supplier: `${SITE}/.well-known/lab-supplier.json`, src: `${SITE}/labs/soc/` }, { pageOrigin: SITE, fetchImpl: noFetch })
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
    assert.equal((await resolveLab({ supplier: u }, { pageOrigin: SITE, fetchImpl: noFetch })).ok, false, u)
  }
  const local = { pageOrigin: 'http://localhost:8130' }
  assert.ok(labUrl('http://localhost:5173/x', local) && labUrl('http://127.0.0.1:5173/x', local) && labUrl('http://[::1]:8080/', local))
})

test('http on this computer only from a page on this computer', async () => {
  const L = 'http://127.0.0.1:5173'
  const m = manifest({ url: `${L}/labs/soc/`, versions: undefined }, '127.0.0.1')
  for (const page of [SITE, 'https://localhost.example.edu', '', 'null']) {
    assert.equal(labUrl(`${L}/x`, { pageOrigin: page }), null, page)
    assert.equal((await resolveLab({ supplier: `${L}/.well-known/lab-supplier.json` }, { pageOrigin: page, fetchImpl: noFetch })).error, 'bad-url', page)
    assert.equal((await resolveLab({ src: `${L}/labs/soc/` }, { pageOrigin: page })).error, 'bad-url', page)
  }
  for (const page of ['http://localhost:8130', 'https://localhost:8443', 'http://127.0.0.1:8080', 'http://[::1]:8000']) {
    const r = await resolveLab({ supplier: `${L}/.well-known/lab-supplier.json` }, { pageOrigin: page, fetchImpl: fetchJson(m) })
    assert.deepEqual([r.ok, r.labOrigin], [true, L], page)
  }
  // https labs are fine from a local page too
  assert.ok(labUrl(`${LABS}/x`, { pageOrigin: 'http://localhost:8130' }))
})

test('needs.network lists at most 20 entries', async () => {
  const many = (n) => manifest({ needs: { network: ['self', ...Array.from({ length: n - 1 }, (_, i) => `https://h${i}.example.org`)] } })
  assert.equal(validateSupplier(many(20), M).ok, true)
  assert.equal(NETWORK_MAX, 20)
  const v = validateSupplier(many(21), M)
  assert.equal(v.ok, false)
  assert.match(v.errors.join(' '), /at most 20/)
  assert.equal((await resolveLab({ supplier: M }, opts(many(21)))).error, 'supplier-invalid')
})

test('a supplier file address must end in /.well-known/lab-supplier.json (or draft 0\'s /.well-known/hax-lab.json)', async () => {
  for (const p of ['/hax-lab.json', '/lab-supplier.json', '/.well-known/kit-supplier.json', '/.well-known/lab-supplier.json/x']) {
    assert.equal((await resolveLab({ supplier: `${LABS}${p}` }, { pageOrigin: SITE, fetchImpl: noFetch })).error, 'supplier-url', p)
  }
  assert.ok(isSupplierUrl(M) && isSupplierUrl(D0) && !isSupplierUrl(`${LABS}/x`) && !isSupplierUrl(`blob:${M}`))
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

test('Tier 0 fallback: when the supplier file fails, a plain src is used, and says why', async () => {
  const r = await resolveLab({ supplier: M, src: `${LABS}/soc/` }, opts({}, { fetchImpl: fetchJson({}, 500) }))
  assert.deepEqual([r.ok, r.mode, r.fallbackFrom, r.protocol], [true, 'plain', 'supplier-fetch', false])
  const bad = await resolveLab({ supplier: M, src: `${LABS}/soc/` }, opts(manifest({ url: 'https://evil.example/' })))
  assert.equal(bad.fallbackFrom, 'supplier-invalid')
  const none = await resolveLab({ supplier: M }, opts({}, { fetchImpl: fetchJson({}, 500) }))
  assert.equal(none.ok, false, 'no src: no fallback')
  const both = await resolveLab({ supplier: M, src: 'javascript:alert(1)' }, opts({}, { fetchImpl: fetchJson({}, 500) }))
  assert.deepEqual([both.ok, both.error, both.supplierError], [false, 'bad-url', 'supplier-fetch'])
  assert.equal((await resolveLab({}, {})).error, 'no-lab')
})

test('<cyber-lab tool>: a supplier file address is Tier 1, any other address Tier 0', async () => {
  assert.equal((await resolveTool(M, '', opts(manifest()))).mode, 'supplier')
  assert.equal((await resolveTool(D0, '', opts({ haxLab: 0, ...labEntry() }))).mode, 'supplier')
  assert.equal((await resolveTool(`${LABS}/soc/`, '', { pageOrigin: SITE, fetchImpl: noFetch })).mode, 'plain')
})

// -------------------------------------------------- picking a lab (version 1)

// one origin, several labs: `lab` is the <machineName>#<id> reference, and every rule is about that entry
const entry = (id, over = {}) => labEntry({ id, name: `Lab ${id}`, url: `${LABS}/v1.2/${id}/`, versions: `${LABS}/{version}/${id}/`, ...over })
const listOf = (labs, over = {}, host = HOST) => ({ labSupplier: 1, identity: { ...identity(host), url: 'https://example.edu/' }, labs, ...over })
const two = (a = {}, b = {}, top = {}) => listOf([entry('ransomware', a), entry('phishing', b)], top)

test('a reference names the lab; its own url, name, goals and needs are used', async () => {
  const body = two({}, { name: 'Phishing', needs: { network: ['self', 'https://ai.example'], localAI: true }, goals: [{ id: 'spot', label: 'Spot it' }] })
  const r = await resolveLab({ supplier: M, lab: R('phishing') }, opts(body))
  assert.deepEqual([r.ok, r.mode, r.lab, r.ref, r.labUrl, r.name, r.localAI], [true, 'supplier', 'phishing', R('phishing'), `${LABS}/v1.2/phishing/`, 'Phishing', true])
  assert.deepEqual([r.supplierName, r.machineName, r.draft0], ['Example labs', HOST, false])
  assert.deepEqual(r.goals, [{ id: 'spot', label: 'Spot it' }])
  assert.deepEqual(needsOf(r).others, ['https://ai.example'])
  const a = await resolveLab({ supplier: M, lab: R('ransomware') }, opts(body))
  assert.deepEqual([a.lab, a.labUrl, a.localAI], ['ransomware', `${LABS}/v1.2/ransomware/`, false])
})

test('picking a lab: no id gets the default; with none, only one lab; a reference must match the supplier', async () => {
  const err = async (lab, body = two()) => (await resolveLab({ supplier: M, lab }, opts(body))).error
  assert.equal(await err(''), 'lab-needed')
  assert.equal(await err('   '), 'lab-needed')
  assert.equal(await err(R('nope')), 'lab-unknown')
  assert.equal(await err(R('__proto__')), 'lab-unknown')
  assert.equal(await err(R('Phishing')), 'lab-unknown', 'ids are exact')
  // a page saved without an id gets the supplier's default, and only that
  assert.equal((await resolveLab({ supplier: M }, opts(two({}, {}, { default: 'phishing' })))).ref, R('phishing'))
  assert.equal((await resolveLab({ supplier: M, lab: R('ransomware') }, opts(two({}, {}, { default: 'phishing' })))).lab, 'ransomware')
  // the reference names this supplier, or the lab is refused: never a guess
  assert.equal(await err('other.example.edu#phishing'), 'lab-other-supplier')
  assert.equal(await err('phishing'), 'lab-unknown', 'a bare id is not a version 1 reference')
  // with one lab listed, lab may be left out; a wrong one is still refused
  assert.equal((await resolveLab({ supplier: M }, opts(listOf([entry('only')])))).lab, 'only')
  assert.equal(await err(R('other'), listOf([entry('only')])), 'lab-unknown')
  // a malformed reference is refused before any fetch
  for (const bad of ['../x', 'a#b#c', 'Labs.example.edu#x', '#x']) assert.equal((await resolveLab({ supplier: M, lab: bad }, { pageOrigin: SITE, fetchImpl: noFetch })).error, 'lab-unknown', bad)
  // a duplicate id fails the whole file
  assert.equal(await err(R('ransomware'), listOf([entry('ransomware'), entry('ransomware')])), 'supplier-invalid')
  // too many labs; a default that isn't listed
  assert.equal(await err(R('l-0'), listOf(Array.from({ length: 101 }, (_, i) => entry(`l-${i}`, { goals: [] })))), 'supplier-invalid')
  assert.equal(await err('', two({}, {}, { default: 'nope' })), 'supplier-invalid')
  // and these errors fall back to a plain src, saying why
  const fb = await resolveLab({ supplier: M, lab: R('nope'), src: `${LABS}/plain/` }, opts(two()))
  assert.deepEqual([fb.mode, fb.fallbackFrom, fb.protocol], ['plain', 'lab-unknown', false])
  assert.ok(T['error-lab-needed'] && T['error-lab-unknown'] && T['error-lab-other-supplier'])
})

test('version pinning uses the chosen lab\'s versions', async () => {
  const body = two({ versions: undefined }, {})
  const p = await resolveLab({ supplier: M, lab: R('phishing'), version: '1.0.0' }, opts(body))
  assert.deepEqual([p.labUrl, p.version, p.currentVersion, p.note], [`${LABS}/1.0.0/phishing/`, '1.0.0', '1.2.0', ''])
  const r = await resolveLab({ supplier: M, lab: R('ransomware'), version: '1.0.0' }, opts(body))
  assert.deepEqual([r.labUrl, r.version, r.note], [`${LABS}/v1.2/ransomware/`, '1.2.0', 'version-unavailable'], 'no versions on this entry')
})

test('any lab off the origin fails the supplier file; reference links may be anywhere', async () => {
  for (const over of [{ url: 'https://evil.example/x/' }, { icon: 'https://cdn.example/i.svg' }, { versions: 'https://evil.example/{version}/' }]) {
    // even when the page asks for the other, good, lab
    assert.equal((await resolveLab({ supplier: M, lab: R('ransomware') }, opts(two({}, over)))).error, 'supplier-invalid', JSON.stringify(over))
  }
  const refs = two({ license: { id: 'CC-BY-4.0', url: 'https://creativecommons.org/licenses/by/4.0/' }, author: { name: 'Jane', url: 'https://jane.example/' } })
  assert.equal((await resolveLab({ supplier: M, lab: R('ransomware') }, opts(refs))).ok, true)
})

test('start without asking and the loopback rule apply to the chosen lab', async () => {
  const body = two({}, { needs: { network: ['self'], localAI: true } })
  const go = async (id, version = '') => mayStartWithoutAsking(await resolveLab({ supplier: M, lab: R(id), version, approved: approvedOf(body, R(id)) }, opts(body)), true)
  assert.equal(await go('ransomware'), true)
  assert.equal(await go('phishing'), false)
  assert.equal(await go('ransomware', '1.0.0'), false, 'a pinned other version asks')
  const L = 'http://127.0.0.1:5173'
  const local = listOf([entry('soc', { url: `${L}/labs/soc/`, versions: undefined })], {}, '127.0.0.1')
  assert.equal((await resolveLab({ supplier: `${L}/.well-known/lab-supplier.json`, lab: '127.0.0.1#soc' }, { pageOrigin: SITE, fetchImpl: noFetch })).error, 'bad-url', 'a published page never reaches this computer')
  const ok = await resolveLab({ supplier: `${L}/.well-known/lab-supplier.json`, lab: '127.0.0.1#soc' }, { pageOrigin: 'http://localhost:8130', fetchImpl: fetchJson(local) })
  assert.deepEqual([ok.ok, ok.labOrigin, ok.lab], [true, L, 'soc'])
})

test('a draft 0 file still resolves at its old address, with its id, its full reference or none', async () => {
  const old = { haxLab: 0, ...labEntry() }
  const r = await resolveLab({ supplier: D0 }, opts(old))
  assert.deepEqual([r.ok, r.lab, r.ref, r.draft0, r.machineName], [true, 'ransomware-triage', R('ransomware-triage'), true, HOST])
  assert.equal((await resolveLab({ supplier: D0, lab: 'ransomware-triage' }, opts(old))).ok, true)
  assert.equal((await resolveLab({ supplier: D0, lab: R('ransomware-triage') }, opts(old))).ok, true)
  assert.equal((await resolveLab({ supplier: D0, lab: 'soc' }, opts(old))).error, 'lab-unknown')
  assert.equal((await resolveLab({ supplier: D0, lab: 'evil.example#ransomware-triage' }, opts(old))).error, 'lab-other-supplier')
  // only draft 0 there: the version 1 shape, or the list the Kit served before the spec merged, is refused
  assert.equal((await resolveLab({ supplier: D0 }, opts(manifest()))).error, 'supplier-invalid')
  assert.equal((await resolveLab({ supplier: D0 }, opts({ haxLab: 1, publisher: { name: 'P' }, labs: [labEntry()] }))).error, 'supplier-invalid')
  // and draft 0 never at the new address
  assert.equal((await resolveLab({ supplier: M }, opts(old))).error, 'supplier-invalid')
  // the same rules: a lab off its origin is refused
  assert.equal((await resolveLab({ supplier: D0 }, opts({ ...old, url: 'https://evil.example/' }))).error, 'supplier-invalid')
})

test('the session passes lab through, and <cyber-lab tool-lab> reaches resolveTool', async () => {
  const pair = makePair()
  const { s } = session(pair, fetchJson(two()))
  assert.equal((await s.resolve({ supplier: M, lab: R('phishing') })).resolved.lab, 'phishing')
  assert.equal((await s.resolve({ supplier: M })).error, 'lab-needed')
  assert.equal((await resolveTool(M, '', { lab: R('phishing'), ...opts(two()) })).lab, 'phishing')
  assert.equal((await resolveTool(M, '', opts(two()))).error, 'lab-needed')
  // a plain tool address ignores lab: Tier 0 has no supplier file to pick from
  assert.equal((await resolveTool(`${LABS}/x/`, '', { lab: R('phishing'), pageOrigin: SITE, fetchImpl: noFetch })).mode, 'plain')
})

// ------------------------------------------------------------- approval

test('a published page does not load a lab that now needs more than was approved', async () => {
  const was = manifest({ needs: { network: ['self', 'https://ai.example'] } })
  const approved = approvedOf(was)
  const at = async (needs, extra = {}) => resolveLab({ supplier: M, lab: R('ransomware-triage'), approved, ...extra }, opts(manifest({ needs })))
  // the same, or less: it loads, approved
  for (const needs of [{ network: ['self', 'https://ai.example'] }, { network: ['self'] }, { network: [LABS] }]) {
    const r = await at(needs)
    assert.deepEqual([r.ok, r.approvedOk], [true, true], JSON.stringify(needs))
  }
  // more: refused, and never shown as a plain embed instead
  for (const needs of [{ network: ['self', 'https://ai.example', 'https://new.example'] }, { network: ['self'], localAI: true }, { network: ['self'], camera: true }, { localAI: false }, undefined]) {
    const r = await at(needs, { src: `${LABS}/plain/` })
    assert.deepEqual([r.ok, r.error], [false, 'lab-changed'], JSON.stringify(needs))
  }
  assert.match(T['error-lab-changed'], /changed since the page’s author chose it/)
  // a record for another lab, or none, or a broken one: the lab loads, but always asks
  for (const other of ['', 'x', approvedOf(was, R('other')), JSON.stringify({ lab: R('ransomware-triage'), needs: 'all' })]) {
    const r = await resolveLab({ supplier: M, lab: R('ransomware-triage'), approved: other }, opts(manifest({ needs: { network: ['self'], localAI: true } })))
    assert.deepEqual([r.ok, r.approvedOk], [true, false], other)
    assert.equal(mayStartWithoutAsking(r, true), false)
  }
  // a page saved without an id: the record names the lab it was for, the default
  const d = await resolveLab({ supplier: M, approved }, opts(manifest({ needs: { network: ['self'], camera: true } })))
  assert.equal(d.error, 'lab-changed')
})

test('the Workbench: the supplier, each lab\'s tags and needs, and approve again when needs grow', async () => {
  const body = two({ needs: { network: ['self'] }, cost: 'free' }, { needs: { network: ['self', 'https://ai.example'], localAI: true }, cost: 'paid' }, { default: 'ransomware', identity: { ...identity(), plans: 'https://example.edu/plans' } })
  const check = (settings, file = body) => checkForWorkbench({ supplier: M, ...settings }, { pageOrigin: SITE, fetchImpl: fetchJson(file) })
  const c = await check({})
  assert.equal(c.ok, true)
  assert.deepEqual([c.supplier, c.moved, c.identity, c.origin, c.chosen, c.status], [M, false, { name: 'Example labs', machineName: HOST, plans: 'https://example.edu/plans' }, LABS, R('ransomware'), 'new'])
  assert.equal(c.sha256, await supplierSha256(body))
  assert.deepEqual(c.labs.map((l) => [l.ref, l.tags, l.cost]), [[R('ransomware'), ['progress', 'own-origin'], 'free'], [R('phishing'), ['progress', 'computer'], 'paid']])
  // approving stores the reference, the address and the record
  const a = approvalFor(c, R('phishing'))
  assert.deepEqual([a.supplier, a.lab], [M, R('phishing')])
  assert.deepEqual(JSON.parse(a.approved), { lab: R('phishing'), sha256: c.sha256, needs: { network: ['self', 'https://ai.example'], localAI: true }, protocol: [1] })
  assert.equal(approvalFor(c, R('nope')), null)
  assert.equal(approvalFor(c, 'other.example.edu#phishing'), null)
  // checked again with nothing new: approved, nothing to do
  const same = await check({ lab: a.lab, approved: a.approved })
  assert.deepEqual([same.chosen, same.status, same.changes, same.refresh], [R('phishing'), 'approved', [], false])
  // the file changed, but this lab asks for less: approved, and the record is brought up to date
  const less = two({}, { needs: { network: ['self'] } }, { default: 'ransomware' })
  const narrowed = await check({ lab: a.lab, approved: a.approved }, less)
  assert.deepEqual([narrowed.status, narrowed.refresh], ['approved', true])
  // it asks for more: approve again, with what changed
  const more = two({}, { needs: { network: ['self', 'https://ai.example', 'https://new.example'], localAI: true, camera: true } }, { default: 'ransomware' })
  const grew = await check({ lab: a.lab, approved: a.approved }, more)
  assert.equal(grew.status, 'grew')
  assert.deepEqual(grew.changes, [{ what: 'network', origin: 'https://new.example' }, { what: 'camera' }])
  // protocol coming to include 1 is more too
  const quiet = two({}, { protocol: [2], needs: { network: ['self'] } })
  const q = approvalFor(await check({ lab: R('phishing') }, quiet), R('phishing'))
  const talks = await check({ lab: q.lab, approved: q.approved }, two({}, { needs: { network: ['self'] } }))
  assert.deepEqual(talks.changes, [{ what: 'protocol' }])
  // two labs and no default: the author chooses
  const pick = await check({}, two())
  assert.deepEqual([pick.chosen, pick.chosenError, pick.labs.length], ['', 'lab-needed', 2])
  // problems are reported, never thrown
  assert.equal((await check({}, { nope: 1 })).error, 'supplier-invalid')
  assert.equal((await checkForWorkbench({ supplier: 'javascript:alert(1)' }, { pageOrigin: SITE, fetchImpl: noFetch })).error, 'bad-url')
  assert.equal((await checkForWorkbench({}, { pageOrigin: SITE, fetchImpl: noFetch })).error, 'no-lab')
})

test('the Workbench moves a draft 0 page to its origin\'s version 1 file when that lists the same lab', async () => {
  const v1 = listOf([entry('soc')], { default: 'soc' })
  const d0 = { haxLab: 0, ...entry('soc') }
  const files = (v1ok) => async (url) => {
    const body = url === M ? (v1ok ? v1 : null) : url === D0 ? d0 : null
    return { ok: body !== null, status: body ? 200 : 404, headers: new Map(), text: async () => JSON.stringify(body) }
  }
  const c = await checkForWorkbench({ supplier: D0, lab: 'soc' }, { pageOrigin: SITE, fetchImpl: files(true) })
  assert.deepEqual([c.supplier, c.moved, c.chosen, c.draft0], [M, true, R('soc'), false])
  const a = approvalFor(c, c.chosen)
  assert.deepEqual([a.supplier, a.lab], [M, R('soc')])
  // a page with no id gets the default there too
  assert.equal((await checkForWorkbench({ supplier: D0 }, { pageOrigin: SITE, fetchImpl: files(true) })).chosen, R('soc'))
  // no version 1 file: the draft 0 file is used, as it is
  const old = await checkForWorkbench({ supplier: D0, lab: 'soc' }, { pageOrigin: SITE, fetchImpl: files(false) })
  assert.deepEqual([old.supplier, old.moved, old.chosen, old.draft0], [D0, false, R('soc'), true])
  // a version 1 file that doesn't list the page's lab: not moved
  const other = await checkForWorkbench({ supplier: D0, lab: 'soc' }, { pageOrigin: SITE, fetchImpl: async (url) => ({ ok: true, headers: new Map(), text: async () => JSON.stringify(url === M ? listOf([entry('else')]) : d0) }) })
  assert.deepEqual([other.supplier, other.moved], [D0, false])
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
    const r = await resolveLab({ supplier: M }, opts(manifest({ needs })))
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
  const r1 = await resolveLab({ supplier: M }, opts(manifest({ needs: { localAI: true } })))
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

test('a lab that does not list protocol 1 is framed but not spoken to', async () => {
  const pair = makePair()
  const r = await resolveLab({ supplier: M }, opts(manifest({ protocol: [2] })))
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
  const r = await resolveLab({ supplier: M }, opts(manifest({ needs: { network: ['self', 'https://openrouter.ai', LABS], localAI: true, camera: true } })))
  const n = needsOf(r)
  assert.deepEqual(n.others, ['https://openrouter.ai'], 'its own origin named in full is still "self"')
  assert.equal(n.onlySelf, false)
  const p = needsPanel(r, { name: 'Ransomware triage', t: T })
  assert.match(p.intro, /^Ransomware triage runs from labs\.example\.edu\./)
  assert.deepEqual(p.items, ['Network: its own site, and openrouter.ai.', T.needsLocalAI, T.needsCamera])
  assert.equal(p.claim, T.needsClaim)
  assert.match(T.needsCamera, /does not give embedded labs the camera/, 'the camera is never granted, and the panel says so')

  const self = await resolveLab({ supplier: M }, opts(manifest()))
  assert.deepEqual(needsPanel(self, { name: 'X', t: T }).items, [T.needsNetworkSelf, T.needsNothingElse])
  const silent = await resolveLab({ supplier: M }, opts(manifest({ needs: undefined })))
  assert.deepEqual(needsPanel(silent, { name: 'X', t: T }).items, [])
  assert.match(needsPanel(silent, { name: 'X', t: T }).intro, /does not say what it needs/)
  const noNet = await resolveLab({ supplier: M }, opts(manifest({ needs: { localAI: false } })))
  assert.deepEqual(needsPanel(noNet, { name: 'X', t: T }).items, [T.needsNetworkUnknown, T.needsNothingElse])
})

test('the Tier 0 panel says in plain text that the lab is not spoken to', async () => {
  const r = await resolveLab({ src: `${LABS}/x/` }, { pageOrigin: SITE })
  const p = needsPanel(r, { name: 'X', t: T })
  assert.match(p.intro, /plain embed from labs\.example\.edu/)
  assert.match(p.intro, /can’t send this page your work/)
  assert.deepEqual([p.items, p.claim], [[], ''])
  const f = await resolveLab({ supplier: M, src: `${LABS}/x/` }, opts({}, { fetchImpl: fetchJson({}, 404) }))
  assert.match(needsPanel(f, { name: 'X', t: T }).intro, /description was not used \(it could not be loaded\)/)
})

test('start without asking: off by default, and only for an approved lab that needs nothing but itself', async () => {
  const at = async (over) => resolveLab({ supplier: M, approved: approvedOf(manifest(over)) }, opts(manifest(over)))
  const self = await at({})
  // never without the needs the author approved stored on the page
  assert.equal(mayStartWithoutAsking(await resolveLab({ supplier: M }, opts(manifest())), true), false, 'not approved')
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
  let st = await s.resolve({ supplier: M })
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

test('events: an error for a bad supplier file, and a fallback notice for Tier 0', async () => {
  const pair = makePair()
  const { s, events } = session(pair, fetchJson({}, 500))
  let st = await s.resolve({ supplier: M })
  assert.deepEqual([st.phase, st.error], ['error', 'supplier-fetch'])
  st = await s.resolve({ supplier: M, src: `${LABS}/soc/` })
  assert.equal(st.phase, 'ask')
  assert.deepEqual(events.filter((e) => e[0] === 'lab-embed-error').map((e) => e[1]), [{ error: 'supplier-fetch', fallback: false }, { error: 'supplier-fetch', fallback: true }])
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
  const first = (await s.resolve({ supplier: M })).resolved
  await s.resolve({ supplier: M, version: '1.0.0' })
  assert.equal(s.start(fakeBox(), { title: 'Lab', resolved: first }), false)
  assert.equal(s.state.phase, 'ask')
  assert.equal(s.start(fakeBox(), { title: 'Lab', resolved: s.state.resolved }), true)
  s.close()
})

test('a pinned version other than the current one always asks, and the panel says which version the needs describe', async () => {
  const approved = approvedOf(manifest())
  const cur = await resolveLab({ supplier: M, version: '1.2.0', approved }, opts(manifest()))
  assert.equal(mayStartWithoutAsking(cur, true), true, 'the current version, pinned: its needs are known')
  const old = await resolveLab({ supplier: M, version: '1.0.0', approved }, opts(manifest()))
  assert.deepEqual([old.version, old.currentVersion], ['1.0.0', '1.2.0'])
  assert.equal(needsOf(old).onlySelf, true)
  assert.equal(mayStartWithoutAsking(old, true), false, 'version 1.0.0 may need more than 1.2.0 says')
  const p = needsPanel(old, { name: 'X', t: T })
  assert.match(p.intro, /what it says version 1\.2\.0 needs/)
  assert.ok(p.items.some((i) => /uses version 1\.0\.0\. The lab’s description is for version 1\.2\.0/.test(i)), p.items.join(' | '))
  assert.ok(!needsPanel(cur, { name: 'X', t: T }).items.some((i) => /uses version/.test(i)))
  // a version the lab doesn't offer falls back to the current one, whose needs are known
  const none = await resolveLab({ supplier: M, version: '1.0.0', approved }, opts(manifest({ versions: undefined })))
  assert.equal(mayStartWithoutAsking(none, true), true)
  const pair = makePair()
  const { s } = session(pair, fetchJson(manifest()))
  assert.equal((await s.resolve({ supplier: M, version: '1.0.0', approved, startWithoutAsking: true })).autoStart, false)
})

test('start without asking reaches the session only when it applies', async () => {
  const pair = makePair()
  const { s } = session(pair, fetchJson(manifest()))
  assert.equal((await s.resolve({ supplier: M, approved: approvedOf(manifest()), startWithoutAsking: true })).autoStart, true)
  assert.equal((await s.resolve({ supplier: M, startWithoutAsking: true })).autoStart, false, 'not approved: it asks')
  const local = manifest({ needs: { network: ['self'], localAI: true } })
  const { s: s2 } = session(pair, fetchJson(local))
  assert.equal((await s2.resolve({ supplier: M, approved: approvedOf(local), startWithoutAsking: true })).autoStart, false)
})

test('a new resolve or close drops the old lab: late messages are ignored', async () => {
  const pair = makePair()
  const { s, events } = session(pair, fetchJson(manifest()))
  await s.resolve({ supplier: M })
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
  const first = s3.resolve({ supplier: M })
  await flush()
  s3.fetchImpl = fetchJson(manifest({ name: 'New' }))
  await s3.resolve({ supplier: M })
  release()
  await first
  assert.equal(s3.state.resolved.name, 'New')
})

test('outcomes are capped, and only for goals the lab listed', async () => {
  const pair = makePair()
  const { s, events } = session(pair, fetchJson(manifest({ goals: undefined })))
  await s.resolve({ supplier: M })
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
  assert.deepEqual(p.settings.configure.map((s) => s.property), ['supplier', 'lab', 'version', 'src', 'labTitle'])
  assert.deepEqual(p.settings.advanced.map((s) => [s.property, s.inputMethod]), [['startWithoutAsking', 'boolean']])
  assert.deepEqual(p.designSystem, { primary: false, accent: false })
  const demo = p.demoSchema[0]
  assert.equal(demo.tag, 'lab-embed')
  assert.ok(isSupplierUrl(demo.properties.supplier))
  assert.equal(demo.properties.lab, 'cyber-hax-kit.vercel.app#soc')
  assert.ok(!('startWithoutAsking' in demo.properties))
  assert.ok(resolvePlain(demo.properties.src).ok)
})
