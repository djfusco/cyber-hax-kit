// The lab supplier file (the lab spec version 1, a list; draft 0 still read)
// and the SOC console as the first hax-lab tool: the Kit's supplier file,
// how the build serves it, picking a lab by reference, approval records,
// the supplier file's hash and tags, its evidence over the protocol, and
// the old runner path.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { CATALOG } from '../src/data/catalog.js'
import crypto from 'node:crypto'
import { APPROVED_MAX, COSTS, DRAFT_0_PATH, GOALS_MAX, LAB_SUPPLIER_VERSION, LABS_MAX, SUPPLIER_PATH, VERSION_MAX, approvalOf, canonicalJson, isLocalOrigin, labRef, labTags, needsGrowth, parseApproved, parseLabRef, pickLab, supplierSha256, urlsIn, validateSupplier } from '../labs/shared/lab-supplier.js'
import { SOC_LAB_ID, draft0File, labIdentity, labOrigin, labSupplierFile, socLab } from '../scripts/lab-supplier.mjs'
import { kitSupplier } from '../src/kit-supplier.js'
import { legacyEvidence, protocolEvidence, socGoals } from '../labs/soc/evidence.js'
import { cleanEvidence, parseMessage } from '../labs/shared/hax-lab.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8')
const pkg = JSON.parse(read('package.json'))

test('the Kit supplier file is version 1, names its supplier, and lists the SOC console as soc, the default', () => {
  const origin = 'https://cyber-hax-kit.vercel.app'
  const m = labSupplierFile({ origin, version: pkg.version })
  const r = validateSupplier(m, `${origin}${SUPPLIER_PATH}`)
  assert.deepEqual(r.errors, [])
  assert.deepEqual(r.warnings, [])
  assert.equal(m.labSupplier, LAB_SUPPLIER_VERSION)
  assert.equal(LAB_SUPPLIER_VERSION, 1)
  assert.deepEqual(Object.keys(m), ['labSupplier', 'identity', 'default', 'labs'])
  // the same identity as the Kit supplier's kit-supplier.json, so the two agree
  assert.deepEqual(m.identity, kitSupplier(`${origin}/`).identity)
  assert.deepEqual(m.identity, labIdentity({ origin }))
  assert.equal(m.identity.machineName, 'cyber-hax-kit.vercel.app')
  assert.equal(m.identity.name, 'Cyber HAX Kit')
  assert.equal(m.default, SOC_LAB_ID)
  assert.equal(r.default, SOC_LAB_ID)
  assert.deepEqual(r.identity, m.identity)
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
  // the draft 0 file for older sites: the same lab, at the top level
  assert.deepEqual(draft0File({ origin, version: pkg.version }), { haxLab: 0, ...soc })
})

test('what the Kit supplier file loads is on its own origin, for any origin and base path', () => {
  for (const [origin, base] of [['https://cyber-hax-kit.vercel.app', ''], ['https://labs.example.edu:8443', '/kit'], ['http://127.0.0.1:5173', '']]) {
    const m = labSupplierFile({ origin, base, version: '1.0.0' })
    // url, versions and icons are what gets loaded; the rest are reference links
    const urls = urlsIn(m).filter(([at]) => /^(labs\[\d+\]\.(url|versions|icon)|identity\.icon)$/.test(at))
    assert.ok(urls.length >= 2, 'url and identity.icon')
    for (const [at, u] of urls) assert.equal(new URL(u).origin, origin, `${at} is ${u}`)
    assert.equal(m.identity.machineName, new URL(origin).hostname)
    assert.deepEqual(validateSupplier(m, `${origin}${SUPPLIER_PATH}`).errors, [])
    assert.deepEqual(validateSupplier(draft0File({ origin, base, version: '1.0.0' }), `${origin}${DRAFT_0_PATH}`).errors, [])
  }
})

const ID = { name: 'Example labs', machineName: 'labs.example.edu', owner: 'Example' }

test('the validator refuses a lab address on another origin, and bad fields', () => {
  const origin = 'https://labs.example.edu'
  const at = `${origin}${SUPPLIER_PATH}`
  const lab = socLab({ origin, version: '1.2.0' })
  const errs = (patch) => validateSupplier({ labSupplier: 1, identity: ID, labs: [{ ...lab, ...patch }] }, at).errors.join('; ')
  assert.match(errs({ url: 'https://evil.example/labs/soc/' }), /labs\[0\]\.url must be on the supplier's own origin/)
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
  assert.match(validateSupplier(labSupplierFile({ origin, version: '1.2.0' }), 'http://labs.example.edu/.well-known/lab-supplier.json').errors.join(), /own address must be https/)
  assert.deepEqual(validateSupplier({ ...labSupplierFile({ origin, version: '1.2.0' }), extra: 1 }, at).warnings, ['unknown field: extra'])
  assert.deepEqual(validateSupplier({ labSupplier: 1, identity: ID, labs: [{ ...lab, extra: 1 }] }, at).warnings, ['unknown field: labs[0].extra'])
  assert.equal(validateSupplier(null, at).ok, false)
})

test('the supplier file is read only at its address; draft 0 only at the old one, only as haxLab 0', () => {
  const origin = 'https://labs.example.edu'
  const v1 = labSupplierFile({ origin, version: '1.0.0' })
  const d0 = draft0File({ origin, version: '1.0.0' })
  assert.equal(validateSupplier(v1, `${origin}${SUPPLIER_PATH}`).ok, true)
  assert.equal(validateSupplier(d0, `${origin}${DRAFT_0_PATH}`).ok, true)
  // never the other way round
  assert.match(validateSupplier(v1, `${origin}${DRAFT_0_PATH}`).errors.join(), /read only as draft 0/)
  assert.match(validateSupplier(d0, `${origin}${SUPPLIER_PATH}`).errors.join(), /labSupplier must be 1/)
  // the version 1 list shape at the old address, as the Kit served it before the spec merged, is not draft 0
  assert.match(validateSupplier({ haxLab: 1, publisher: { name: 'P' }, labs: v1.labs }, `${origin}${DRAFT_0_PATH}`).errors.join(), /read only as draft 0/)
  for (const p of ['/lab-supplier.json', '/.well-known/lab-supplier.json/', '/.well-known/kit-supplier.json']) {
    assert.match(validateSupplier(v1, `${origin}${p}`).errors.join(), /must be served at \/\.well-known\/lab-supplier\.json/, p)
  }
})

// ------------------------------------------------------ supplier files

const O = 'https://labs.example.edu'
const AT = `${O}${SUPPLIER_PATH}`
const entry = (id, over = {}) => ({ id, name: `Lab ${id}`, version: '1.0.0', url: `${O}/${id}/`, protocol: [1], ...over })
const list = (labs, over = {}, machineName = 'labs.example.edu') => ({ labSupplier: 1, identity: { ...ID, machineName, url: 'https://example.edu/' }, labs, ...over })

test('a supplier file: several labs, each checked, ids unique', () => {
  const ok = validateSupplier(list([entry('a'), entry('b')]), AT)
  assert.deepEqual(ok.errors, [])
  assert.deepEqual(ok.labs.map((l) => l.id), ['a', 'b'])
  const dup = validateSupplier(list([entry('a'), entry('b'), entry('a')]), AT)
  assert.equal(dup.ok, false)
  assert.match(dup.errors.join(), /labs\[2\]\.id a is listed twice/)
  assert.deepEqual(dup.labs, [], 'nothing is offered from a file that fails')
  // a bad entry fails the whole manifest, with its place named
  assert.match(validateSupplier(list([entry('a'), entry('b', { url: 'https://evil.example/' })]), AT).errors.join(), /labs\[1\]\.url must be on/)
  assert.match(validateSupplier(list([entry('a'), null]), AT).errors.join(), /labs\[1\] must be an object/)
  assert.match(validateSupplier(list([]), AT).errors.join(), /at least one lab/)
  assert.match(validateSupplier(list('x'), AT).errors.join(), /at least one lab/)
  assert.match(validateSupplier(list([entry('a')], { labSupplier: 2 }), AT).errors.join(), /labSupplier must be 1/)
})

test('the identity: name, machineName (the serving host) and owner; icon on the origin, links anywhere https', () => {
  const errs = (identity) => validateSupplier(list([entry('a')], { identity }), AT).errors.join('; ')
  assert.equal(errs(ID), '')
  assert.match(errs(undefined), /identity must be/)
  assert.match(errs({ ...ID, name: undefined }), /identity\.name is required/)
  assert.match(errs({ ...ID, name: 'x'.repeat(61) }), /identity\.name/)
  assert.match(errs({ ...ID, owner: undefined }), /identity\.owner is required/)
  assert.match(errs({ ...ID, machineName: undefined }), /identity\.machineName must be a lower case host name/)
  assert.match(errs({ ...ID, machineName: 'Labs.Example.edu' }), /lower case host name/)
  assert.match(errs({ ...ID, machineName: 'labs.example.edu:443' }), /lower case host name/)
  // a supplier can't take another's name
  assert.match(errs({ ...ID, machineName: 'other.example.edu' }), /identity\.machineName must be labs\.example\.edu, the host this file is served from/)
  assert.match(errs({ ...ID, machineName: 'example.edu' }), /must be labs\.example\.edu/)
  assert.equal(errs({ ...ID, icon: `${O}/logo.svg`, url: 'https://elsewhere.example/', source: 'https://code.example/x', terms: null, privacy: null, plans: 'https://elsewhere.example/plans', author: null, description: 'Labs.' }), '')
  assert.match(errs({ ...ID, icon: 'https://cdn.example/logo.svg' }), /identity\.icon must be on the supplier's own origin/)
  assert.match(errs({ ...ID, url: 'http://elsewhere.example/' }), /identity\.url must be an https URL/)
  assert.match(errs({ ...ID, plans: 'javascript:alert(1)' }), /identity\.plans/)
  assert.match(errs({ ...ID, description: 'x'.repeat(281) }), /identity\.description/)
  // no field marks a supplier preferred: unknown, so refused for our own file and ignored at runtime
  assert.deepEqual(validateSupplier(list([entry('a')], { identity: { ...ID, preferred: true } }), AT).warnings, ['unknown field: identity.preferred'])
  assert.equal(validateSupplier(list([entry('a')], { identity: { ...ID, official: true } }), AT, { strict: true }).ok, false)
})

test('default: the id of one of labs, or none', () => {
  assert.equal(validateSupplier(list([entry('a'), entry('b')], { default: 'b' }), AT).default, 'b')
  assert.equal(validateSupplier(list([entry('a'), entry('b')]), AT).default, '')
  for (const d of ['c', '', 'B', 5, null, '__proto__']) assert.match(validateSupplier(list([entry('a')], { default: d }), AT).errors.join(), /default must be the id of one of labs/, String(d))
})

test(`a supplier file lists at most ${LABS_MAX} labs`, () => {
  assert.equal(LABS_MAX, 100)
  const many = (n) => Array.from({ length: n }, (_, i) => entry(`lab-${i}`))
  assert.deepEqual(validateSupplier(list(many(LABS_MAX)), AT).errors, [])
  const over = validateSupplier(list(many(LABS_MAX + 1)), AT)
  assert.equal(over.ok, false)
  assert.match(over.errors.join(), /at most 100 labs/)
})

test('the same-origin rule covers url, versions and icon only; reference links may be anywhere https', () => {
  const errs = (over) => validateSupplier(list([entry('a', over)]), AT).errors.join('; ')
  for (const [field, value] of [['url', 'https://cdn.example/a/'], ['icon', 'https://cdn.example/a.svg'], ['versions', 'https://cdn.example/{version}/a/']]) {
    assert.match(errs({ [field]: value }), new RegExp(`labs\\[0\\]\\.${field} must be on the supplier's own origin`), field)
  }
  // license.url and author.url are links people read, not what gets loaded
  assert.equal(errs({ license: { id: 'CC-BY-4.0', url: 'https://creativecommons.org/licenses/by/4.0/' }, author: { name: 'Jane Doe', url: 'https://jane.example/' } }), '')
  assert.match(errs({ license: { id: 'MIT', url: 'data:text/html,x' } }), /license\.url must be an https URL/)
  assert.match(errs({ author: { name: 'Jane', url: 'ftp://jane.example/' } }), /author\.url must be an https URL/)
  // the Kit's own file: its source link is off the lab origin
  const kit = labSupplierFile({ origin: O, version: '1.0.0' })
  assert.notEqual(new URL(kit.identity.source).origin, O)
  assert.deepEqual(validateSupplier(kit, AT).errors, [])
})

test('the spec\'s field rules: cost, version, plain text, license id, aspect, repeats, goals', () => {
  const errs = (over) => validateSupplier(list([entry('a', over)]), AT).errors.join('; ')
  for (const cost of COSTS) assert.equal(errs({ cost }), '', cost)
  assert.deepEqual(COSTS, ['free', 'free-with-upgrades', 'paid'])
  // a lab block shows a cost it doesn't know as not stated: ignored at runtime, refused for our own file
  for (const cost of ['Free', '$5', 'cheap', '', 3]) {
    const r = validateSupplier(list([entry('a', { cost })]), AT)
    assert.equal(r.ok, true, String(cost))
    assert.match(r.warnings.join(), /cost must be one of free, free-with-upgrades, paid/, String(cost))
    assert.match(validateSupplier(list([entry('a', { cost })]), AT, { strict: true }).errors.join(), /cost must be one of/, String(cost))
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
    assert.match(validateSupplier(list([entry('a')], { identity: { ...ID, name: bad } }), AT).errors.join(), /identity\.name/, JSON.stringify(bad))
    assert.match(validateSupplier(list([entry('a')], { identity: { ...ID, owner: bad } }), AT).errors.join(), /identity\.owner/, JSON.stringify(bad))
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

test('http on this computer only in a supplier file that is itself on this computer', () => {
  const L = 'http://127.0.0.1:5173'
  const LM = `${L}${SUPPLIER_PATH}`
  const local = (over, top = {}) => list([entry('a', { url: `${L}/a/`, ...over })], top, '127.0.0.1')
  const links = { author: { name: 'A', url: 'http://localhost:8000/' }, license: { id: 'MIT', url: 'http://[::1]:9000/MIT' } }
  assert.deepEqual(validateSupplier(local(links), LM).errors, [])
  assert.deepEqual(validateSupplier(local({}, { identity: { ...ID, machineName: '127.0.0.1', url: 'http://localhost:1/' } }), LM).errors, [])
  // localhost is a machineName too
  assert.deepEqual(validateSupplier(list([entry('a', { url: 'http://localhost:5173/a/' })], {}, 'localhost'), `http://localhost:5173${SUPPLIER_PATH}`).errors, [])
  // the same links from a published file are refused
  const remote = validateSupplier(list([entry('a', links)]), AT).errors.join('; ')
  assert.match(remote, /labs\[0\]\.author\.url must be an https URL/)
  assert.match(remote, /labs\[0\]\.license\.url must be an https URL/)
  assert.match(validateSupplier(list([entry('a')], { identity: { ...ID, url: 'http://localhost:1/' } }), AT).errors.join(), /identity\.url must be an https URL/)
  // http elsewhere never, even from a local file; no user name or password anywhere
  assert.match(validateSupplier(local({ author: { name: 'A', url: 'http://example.org/' } }), LM).errors.join(), /author\.url/)
  assert.match(validateSupplier(local({ license: { id: 'MIT', url: 'https://u:p@example.org/' } }), LM).errors.join(), /license\.url/)
  assert.match(validateSupplier(list([entry('a', { url: 'https://u:p@labs.example.edu/a/' })]), AT).errors.join(), /labs\[0\]\.url must be an https URL, with no user name/)
  assert.equal(validateSupplier(list([entry('a')]), 'https://u:p@labs.example.edu/.well-known/lab-supplier.json').ok, false)
})

test('needs.network lists internet origins only: never this computer or a private network', () => {
  const errs = (network, at = AT, url) => validateSupplier(list([entry('a', { needs: { network }, ...(url ? { url } : {}) })], {}, new URL(at).hostname), at).errors.join('; ')
  assert.equal(errs(['self', 'https://openrouter.ai', 'https://api.example.com:8443', 'https://[2001:db8::1]']), '')
  const local = ['http://localhost:11434', 'https://localhost', 'https://app.localhost', 'https://printer.local', 'https://127.0.0.1', 'https://127.8.9.10:4443', 'https://10.0.0.5', 'https://172.16.0.1',
    'https://172.31.255.255', 'https://192.168.1.10', 'https://169.254.169.254', 'https://100.64.0.1', 'https://0.0.0.0', 'https://[::1]', 'https://[fd00::1]', 'https://[fe80::1]', 'https://[::ffff:c0a8:1]', 'https://[::ffff:7f00:1]',
    'https://localhost.', 'https://foo.local.', 'https://[::7f00:1]', 'https://[fec0::]', 'https://[ff02::1]', 'https://224.0.0.1', 'https://255.255.255.255', 'https://[64:ff9b::a00:1]', 'https://[2002:c0a8:101::]', 'https://[::ffff:808:808]']
  for (const o of local) {
    assert.ok(isLocalOrigin(o), o)
    assert.match(errs(['self', o]), /needs\.network must list internet origins/, o)
  }
  // even from a file on this computer: reaching the learner's machine is needs.localAI
  assert.match(errs(['self', 'http://localhost:11434'], 'http://127.0.0.1:5173/.well-known/lab-supplier.json', 'http://127.0.0.1:5173/a/'), /internet origins/)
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
  const errs = (over) => validateSupplier(list([entry('a', over)]), AT).errors.join('; ')
  assert.equal('😀'.length, 2)
  assert.equal(errs({ name: '😀'.repeat(60) }), '', '120 code units')
  assert.match(errs({ name: '😀'.repeat(61) }), /name/, '122 code units, 61 code points')
  assert.equal(errs({ goals: [{ id: 'g', label: '😀'.repeat(100) }] }), '')
  assert.match(errs({ goals: [{ id: 'g', label: '😀'.repeat(101) }] }), /label/)
})

test('unknown fields: ignored at runtime, refused when we check our own file (strict)', () => {
  const m = list([entry('a', { extra: 1, author: { name: 'A', x: 1 }, goals: [{ id: 'g', label: 'G', y: 2 }] })], { more: true, identity: { ...ID, z: 3 } })
  const r = validateSupplier(m, AT)
  assert.deepEqual(r.errors, [])
  assert.deepEqual(r.warnings.sort(), ['unknown field: labs[0].author.x', 'unknown field: labs[0].extra', 'unknown field: labs[0].goals[0].y', 'unknown field: more'].concat(['unknown field: identity.z']).sort())
  const s = validateSupplier(m, AT, { strict: true })
  assert.equal(s.ok, false)
  assert.equal(s.errors.length, 5)
  // $schema is a known top-level field, as in the spec's examples
  assert.deepEqual(validateSupplier(list([entry('a')], { $schema: 'https://example.org/s.json' }), AT, { strict: true }).errors, [])
  // the build checks our own files strictly
  assert.match(read('scripts/build-pages.mjs'), /validateSupplier\(supplier, `\$\{origin\}\$\{SUPPLIER_PATH\}`, \{ strict: true \}\)/)
  assert.match(read('scripts/build-pages.mjs'), /validateSupplier\(draft0, `\$\{origin\}\$\{DRAFT_0_PATH\}`, \{ strict: true \}\)/)
})

test('pickLab: a <machineName>#<id> reference names one lab; a page without an id gets default', () => {
  const two = validateSupplier(list([entry('a'), entry('b')]), AT)
  const ref = (id) => `labs.example.edu#${id}`
  assert.deepEqual(pickLab(two, ref('b')), { ok: true, lab: two.labs[1], ref: ref('b') })
  assert.equal(pickLab(two, ` ${ref('a')} `).lab.id, 'a')
  // no id, no default, two labs: never a guess
  assert.deepEqual(pickLab(two, ''), { ok: false, error: 'lab-needed' })
  assert.deepEqual(pickLab(two, ref('c')), { ok: false, error: 'lab-unknown' })
  assert.deepEqual(pickLab(two, ref('__proto__')), { ok: false, error: 'lab-unknown' })
  assert.deepEqual(pickLab(two, ref('constructor')), { ok: false, error: 'lab-unknown' })
  assert.deepEqual(pickLab(two, 5), { ok: false, error: 'lab-needed' })
  // the reference must name this supplier
  assert.deepEqual(pickLab(two, 'other.example.edu#a'), { ok: false, error: 'lab-other-supplier' })
  assert.deepEqual(pickLab(two, 'example.edu#a'), { ok: false, error: 'lab-other-supplier' })
  // a bare id is a draft 0 page's: not a version 1 reference
  assert.deepEqual(pickLab(two, 'a'), { ok: false, error: 'lab-unknown' })
  assert.deepEqual(pickLab(two, 'labs.example.edu#'), { ok: false, error: 'lab-unknown' })
  assert.deepEqual(pickLab(two, '#a'), { ok: false, error: 'lab-unknown' })
  // with a default, a page saved without an id gets it; one lab without default gets that lab
  const withDefault = validateSupplier(list([entry('a'), entry('b')], { default: 'b' }), AT)
  assert.equal(pickLab(withDefault, '').lab.id, 'b')
  assert.equal(pickLab(withDefault, '').ref, ref('b'))
  assert.equal(pickLab(withDefault, ref('a')).lab.id, 'a', 'a named lab is never the default instead')
  const one = validateSupplier(list([entry('a')]), AT)
  assert.equal(pickLab(one, '').lab.id, 'a')
  assert.equal(pickLab(one, ref('a')).lab.id, 'a')
  assert.deepEqual(pickLab(one, ref('b')), { ok: false, error: 'lab-unknown' })
  assert.deepEqual(pickLab(null, ref('a')), { ok: false, error: 'lab-other-supplier' })
  assert.deepEqual(pickLab({ labs: [] }, ''), { ok: false, error: 'lab-needed' })
})

test('parseLabRef and labRef', () => {
  assert.deepEqual(parseLabRef('cyber-hax-kit.vercel.app#soc'), { machineName: 'cyber-hax-kit.vercel.app', id: 'soc' })
  assert.deepEqual(parseLabRef(' 127.0.0.1#soc '), { machineName: '127.0.0.1', id: 'soc' })
  assert.deepEqual(parseLabRef('soc'), { machineName: '', id: 'soc' })
  for (const bad of ['', ' ', '#', 'a#', '#a', 'A.example#a', 'a.example#A', 'a.example#a#b', 'a.example:443#a', '[::1]#a', 'https://a.example#a', 'a b#c', 'x'.repeat(401), null, 5, {}]) assert.equal(parseLabRef(bad), null, String(bad))
  assert.equal(labRef('labs.example.edu', 'soc'), 'labs.example.edu#soc')
})

test('draft 0 (one lab at the top level, at the old address) is still read, as a supplier of one lab', () => {
  // the shape sites made before version 1 point at
  const D = `${O}${DRAFT_0_PATH}`
  const old = { haxLab: 0, ...entry('soc-console'), license: { id: 'Apache-2.0', url: `${O}/LICENSE.txt` } }
  const r = validateSupplier(old, D)
  assert.deepEqual(r.errors, [])
  assert.deepEqual(r.warnings, [])
  assert.equal(r.draft0, true)
  assert.deepEqual(r.identity, { name: 'labs.example.edu', machineName: 'labs.example.edu', owner: 'labs.example.edu' })
  assert.equal(r.labs.length, 1)
  assert.equal(r.labs[0].id, 'soc-console')
  assert.ok(!('haxLab' in r.labs[0]))
  // it matches a page that names its id, its full reference, or no id
  assert.equal(pickLab(r, '').lab.id, 'soc-console', 'a page with no lab id still gets it')
  assert.equal(pickLab(r, 'soc-console').lab.id, 'soc-console', 'a draft 0 page\'s bare id')
  assert.equal(pickLab(r, 'labs.example.edu#soc-console').ref, 'labs.example.edu#soc-console')
  assert.deepEqual(pickLab(r, 'other'), { ok: false, error: 'lab-unknown' })
  assert.deepEqual(pickLab(r, 'evil.example#soc-console'), { ok: false, error: 'lab-other-supplier' })
  // and the same rules apply to it
  assert.match(validateSupplier({ ...old, url: 'https://evil.example/' }, D).errors.join(), /^url must be on/)
  assert.deepEqual(validateSupplier({ ...old, extra: 1 }, D).warnings, ['unknown field: extra'])
  // a draft 0 file never has a list; a draft 0 cost that isn't a level is shown as not stated
  assert.deepEqual(validateSupplier({ ...old, labs: [entry('x')] }, D).warnings, ['unknown field: labs'])
  const cost = validateSupplier({ ...old, cost: 'Free for schools' }, D)
  assert.equal(cost.ok, true)
  assert.equal(labTags(cost.labs[0], O).cost, '')
})

// ------------------------------------------------------ approval

test('approvalOf and parseApproved: the record a Workbench stores, read back strictly', () => {
  const lab = entry('a', { needs: { network: ['self', 'https://ai.example'], localAI: true, camera: false } })
  const rec = approvalOf('labs.example.edu#a', lab, 'a'.repeat(64))
  assert.deepEqual(rec, { lab: 'labs.example.edu#a', sha256: 'a'.repeat(64), needs: { network: ['self', 'https://ai.example'], localAI: true }, protocol: [1] })
  assert.deepEqual(parseApproved(JSON.stringify(rec)), rec)
  assert.deepEqual(approvalOf('labs.example.edu#a', entry('a', { protocol: [2] }), '').needs, null, 'needs not stated')
  assert.deepEqual(approvalOf('labs.example.edu#a', entry('a', { protocol: [2] }), '').protocol, [])
  assert.deepEqual(approvalOf('labs.example.edu#a', entry('a', { needs: { localAI: false } }), '').needs, {}, 'needs stated, network not')
  // anything else is no approval at all, so the page asks
  for (const bad of ['', 'x', 'null', '[]', '{}', JSON.stringify({ ...rec, lab: 'a' }), JSON.stringify({ ...rec, lab: 'bad ref' }), JSON.stringify({ ...rec, needs: 'all' }), JSON.stringify({ ...rec, needs: { network: 'self' } }),
    JSON.stringify({ ...rec, needs: { network: Array(21).fill('self') } }), `{"lab":"labs.example.edu#a","x":"${'y'.repeat(APPROVED_MAX)}"}`, null, 5]) {
    assert.equal(parseApproved(bad), null, String(bad).slice(0, 60))
  }
  // a bad hash is kept out, not trusted
  assert.equal(parseApproved(JSON.stringify({ ...rec, sha256: 'nope' })).sha256, '')
  assert.equal(({}).polluted, undefined)
  assert.equal(parseApproved('{"lab":"labs.example.edu#a","needs":{"__proto__":{"polluted":1}}}').needs.polluted, undefined)
})

test('needsGrowth: what makes a lab ask for more than was approved', () => {
  const grow = (was, now) => needsGrowth(was, entry('a', now === undefined ? {} : { needs: now }), O).map((c) => c.what + (c.origin ? ` ${c.origin}` : ''))
  const was = { network: ['self', 'https://ai.example'], localAI: false }
  assert.deepEqual(grow(was, { network: ['self', 'https://ai.example'] }), [])
  assert.deepEqual(grow(was, { network: ['self'] }), [], 'narrowing applies without asking')
  assert.deepEqual(grow(was, { network: [O] }), [], '"self" and the origin itself are the same entry')
  assert.deepEqual(grow({ network: [O] }, { network: ['self'] }), [])
  assert.deepEqual(grow(was, { network: ['self', 'https://ai.example', 'https://new.example'] }), ['network https://new.example'])
  assert.deepEqual(grow(was, { localAI: true, network: ['self'] }), ['localAI'])
  assert.deepEqual(grow(was, { camera: true, network: ['self'] }), ['camera'])
  // leaving out needs or needs.network it stated before: not stated is more than any list
  assert.deepEqual(grow(was, {}), ['network-unstated'])
  assert.deepEqual(grow(was, undefined), ['network-unstated'])
  // approved with nothing stated: only turning true is more
  assert.deepEqual(grow(null, { network: ['self', 'https://x.example'] }), [])
  assert.deepEqual(grow(null, { localAI: true }), ['localAI'])
  assert.deepEqual(grow({}, { network: ['https://x.example'] }), [], 'network was not stated')
})

test('the supplier file\'s SHA-256: RFC 8785 canonical JSON, without $schema', async () => {
  assert.equal(canonicalJson({ b: [1, 'x', null, true, { d: 1.5, c: 1e21 }], a: 'é\u2028"' }), '{"a":"é\u2028\\"","b":[1,"x",null,true,{"c":1e+21,"d":1.5}]}')
  // keys by UTF-16 code units, as JCS says
  assert.equal(canonicalJson({ '\u20ac': 1, '\r': 2, '\ud83d\ude00': 3, '\ufb33': 4 }), '{"\\r":2,"\u20ac":1,"\ud83d\ude00":3,"\ufb33":4}')
  assert.throws(() => canonicalJson({ a: NaN }))
  const m = labSupplierFile({ origin: O, version: '1.0.0' })
  const sum = await supplierSha256(m)
  assert.equal(sum, crypto.createHash('sha256').update(canonicalJson(m)).digest('hex'))
  assert.equal(await supplierSha256({ $schema: 'https://example.org/s.json', ...m }), sum, '$schema is left out')
  const reversed = (v) => (Array.isArray(v) ? v.map(reversed) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).reverse().map((k) => [k, reversed(v[k])])) : v)
  assert.notEqual(JSON.stringify(reversed(m)), JSON.stringify(m))
  assert.equal(await supplierSha256(reversed(m)), sum, 'key order does not matter')
  assert.notEqual(await supplierSha256({ ...m, default: undefined, labs: [{ ...m.labs[0], cost: 'paid' }] }), sum)
})

test('tags come only from what the file declares', () => {
  const t = (over) => labTags(entry('a', over), O)
  assert.deepEqual(t({}), { tags: ['progress'], cost: '' })
  assert.deepEqual(t({ protocol: [2] }), { tags: [], cost: '' })
  assert.deepEqual(t({ needs: { network: ['self'] }, cost: 'free' }), { tags: ['progress', 'own-origin'], cost: 'free' })
  assert.deepEqual(t({ needs: { network: [O] } }).tags, ['progress', 'own-origin'])
  assert.deepEqual(t({ needs: { network: ['self', 'https://x.example'] } }).tags, ['progress'])
  assert.deepEqual(t({ needs: { localAI: true, camera: true } }).tags, ['progress', 'computer', 'camera'], 'no network listed: never "own origin only"')
  assert.equal(t({ cost: 'Free!' }).cost, '', 'a cost this spec does not list is not stated')
  assert.equal(t({ cost: 'paid', description: 'Official. Preferred. Own origin only.' }).tags.includes('own-origin'), false, 'never from text')
  // the Kit's SOC console: it reports progress and reaches your computer, and connects to OpenRouter
  assert.deepEqual(labTags(socLab({ origin: O, version: '1.0.0' }), O), { tags: ['progress', 'computer'], cost: 'free' })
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

test('the console starts the lab side only with the lab block\'s origin, and goals match the supplier file', () => {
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

// Sites built before the lab spec merged carry the lab elements as they were
// then (custom/build/custom.es6.js), and keep fetching the Kit's
// /.well-known/hax-lab.json. test/fixtures/sites-before-v1 is that code,
// copied unchanged from main at c9b3e9b. The draft 0 file the Kit now
// serves there must keep working with it, for pages with tool-lab="soc" and
// pages with none. Remove this with the draft 0 file (CHANGELOG).
test('sites built before version 1: their lab elements still read the draft 0 file the Kit serves', async () => {
  const { resolveTool: oldResolve } = await import('./fixtures/sites-before-v1/elements/lab-embed/lib/resolve.js')
  const origin = 'https://cyber-hax-kit.vercel.app'
  const body = `${JSON.stringify(draft0File({ origin, version: pkg.version }), null, 2)}\n`
  const fetchImpl = async () => ({ ok: true, status: 200, headers: new Map(), text: async () => body })
  for (const lab of ['soc', '']) {
    const r = await oldResolve(`${origin}${DRAFT_0_PATH}`, '', { lab, pageOrigin: 'https://dave.github.io', fetchImpl })
    assert.deepEqual([r.ok, r.labUrl, r.protocol, r.localAI, r.goals.length], [true, `${origin}/labs/soc/`, true, true, socLab({ origin, version: pkg.version }).goals.length], lab || 'no tool-lab')
  }
})

// djfusco/cyber-hax-kit#28: half of a surrogate pair in a version made the
// versions check's encodeURIComponent throw (URIError), so one bad lab broke
// the whole file instead of being refused.
test('a version that cannot be put in an address is refused, never thrown', async () => {
  const fc = (await import('fast-check')).default
  const origin = 'https://labs.example.edu'
  const at = `${origin}${SUPPLIER_PATH}`
  const lab = { ...socLab({ origin, version: '1.2.0' }), versions: `${origin}/{version}/soc/` }
  for (const version of ['\ud800', '\udc00', '1.2.0\ud800', '\ud800\ud800']) {
    const r = validateSupplier({ labSupplier: 1, identity: ID, labs: [{ ...lab, version }] }, at)
    assert.equal(r.ok, false, JSON.stringify(version))
    assert.match(r.errors.join('; '), /labs\[0\]\.version must look like 1\.2\.0/)
  }
  // valid versions behave as before
  assert.deepEqual(validateSupplier({ labSupplier: 1, identity: ID, labs: [{ ...lab, version: '2.0.1-beta.1' }] }, at).errors, [])
  // any text at all, lone surrogates included (fixed seed, PRAW 4e5b2533)
  fc.assert(fc.property(fc.string({ unit: 'binary', maxLength: 50 }), version => {
    const r = validateSupplier({ labSupplier: 1, identity: ID, labs: [{ ...lab, version }] }, at)
    assert.equal(typeof r.ok, 'boolean')
  }), { seed: Number(process.env.FUZZ_SEED || 20261228), numRuns: Number(process.env.FUZZ_RUNS || 300) })
})
