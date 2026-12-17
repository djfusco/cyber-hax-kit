// The Kit's lab supplier file against the pinned lab spec (vendor/lab-schema:
// haxtheweb/lab-schema version 1, at PINNED.json's commit): its JSON Schema,
// then its rules.mjs (the rules a schema can't express). Plus: our own
// validator accepts what the spec accepts in its examples, and refuses what
// its rules refuse; and the messages the Kit sends keep the message schema.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import Ajv2020 from 'ajv/dist/2020.js'
import { DRAFT_0_PATH as SPEC_DRAFT_0_PATH, SUPPLIER_PATH as SPEC_SUPPLIER_PATH, isLocalHost as specLocal, messageProblems, supplierProblems } from '../vendor/lab-schema/rules.mjs'
import { DRAFT_0_PATH, SUPPLIER_PATH, isLocalHost, isLocalOrigin, pickLab, validateSupplier } from '../labs/shared/lab-supplier.js'
import { draft0File, labSupplierFile } from '../scripts/lab-supplier.mjs'
import { kitSupplier } from '../src/kit-supplier.js'
import { cleanEvidence } from '../labs/shared/hax-lab.js'
import { pageContext } from '../elements/lab-embed/lib/session.js'
import { protocolEvidence, legacyEvidence } from '../labs/soc/evidence.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dir = path.join(root, 'vendor/lab-schema')
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const ajv = new Ajv2020({ allErrors: true, strict: false })
ajv.addFormat('uri', (s) => { try { return !!new URL(s) } catch { return false } })
const supplierSchema = JSON.parse(fs.readFileSync(path.join(dir, 'lab-supplier.schema.json'), 'utf8'))
const validate = ajv.compile(supplierSchema)
const validateMessage = ajv.compile(JSON.parse(fs.readFileSync(path.join(dir, 'message.schema.json'), 'utf8')))
const validateLab = ajv.getSchema(`${supplierSchema.$id}#/$defs/lab`)
const schemaOk = (m) => assert.ok(validate(m), JSON.stringify(validate.errors))
const PROD = 'https://cyber-hax-kit.vercel.app'

test('vendor/lab-schema matches its pin (no drift), and the pin is version 1 on main', () => {
  const pin = JSON.parse(fs.readFileSync(path.join(dir, 'PINNED.json'), 'utf8'))
  assert.match(pin.commit, /^[0-9a-f]{40}$/)
  assert.equal(pin.repo, 'https://github.com/haxtheweb/lab-schema')
  assert.equal(pin.draft, false)
  const present = fs.readdirSync(dir).filter((f) => !['PINNED.json', 'README.md'].includes(f)).sort()
  assert.deepEqual(present, Object.keys(pin.files).sort(), 'every copied file is pinned')
  assert.ok(!present.includes('hax-lab.schema.json'), 'the draft schema is gone')
  for (const [file, sha] of Object.entries(pin.files)) {
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, file))).digest('hex'), sha, `${file} changed since the pin`)
  }
  // the paths are the spec's
  assert.equal(SUPPLIER_PATH, SPEC_SUPPLIER_PATH)
  assert.equal(DRAFT_0_PATH, SPEC_DRAFT_0_PATH)
})

test('our built supplier file keeps the spec: its schema, then its rules', () => {
  for (const [origin, base] of [[PROD, ''], ['https://labs.example.edu:8443', '/kit'], ['http://127.0.0.1:5173', '']]) {
    const m = labSupplierFile({ origin, base, version: pkg.version })
    const at = `${origin}${SUPPLIER_PATH}`
    schemaOk(m)
    assert.deepEqual(supplierProblems(m, at), [], origin)
    assert.deepEqual(validateSupplier(m, at, { strict: true }).errors, [], origin)
  }
})

test('machineName is the serving host: cyber-hax-kit.vercel.app in production, refused anywhere else', () => {
  // what the production build writes (VERCEL_ENV=production names this origin)
  const m = JSON.parse(JSON.stringify(labSupplierFile({ origin: PROD, version: pkg.version })))
  assert.equal(m.identity.machineName, 'cyber-hax-kit.vercel.app')
  schemaOk(m)
  assert.deepEqual(supplierProblems(m, `${PROD}${SUPPLIER_PATH}`), [])
  // the same file read from a preview address or this computer is refused, by the spec and by us
  for (const other of ['https://cyber-hax-kit-abc123-djfusco.vercel.app', 'https://cyber-hax-kit-git-feat-x-djfusco.vercel.app', 'http://127.0.0.1:5173', 'http://localhost:5173']) {
    const at = `${other}${SUPPLIER_PATH}`
    assert.ok(supplierProblems(m, at).some((p) => p.includes('identity.machineName')), other)
    assert.match(validateSupplier(m, at).errors.join(), /identity\.machineName must be/, other)
  }
  // it agrees with the Kit supplier's identity
  assert.deepEqual(m.identity, kitSupplier(`${PROD}/`).identity)
})

test('the draft 0 file older sites read keeps the spec\'s draft 0 rules', () => {
  for (const origin of [PROD, 'http://127.0.0.1:5173']) {
    const d = draft0File({ origin, version: pkg.version })
    assert.equal(d.haxLab, 0)
    const { haxLab, ...lab } = d
    assert.ok(validateLab(lab), JSON.stringify(validateLab.errors))
    // wrapped as the spec says, and checked as if served at lab-supplier.json
    const host = new URL(origin).hostname
    const wrapped = { labSupplier: 1, identity: { name: host, machineName: host, owner: host }, labs: [lab] }
    schemaOk(wrapped)
    assert.deepEqual(supplierProblems(wrapped, `${origin}${SUPPLIER_PATH}`), [])
    const r = validateSupplier(d, `${origin}${DRAFT_0_PATH}`, { strict: true })
    assert.deepEqual(r.errors, [])
    assert.deepEqual(r.identity, wrapped.identity)
    assert.equal(r.draft0, true)
    // the same lab as the version 1 file
    assert.deepEqual(lab, labSupplierFile({ origin, version: pkg.version }).labs[0])
  }
})

test('the spec\'s examples: ours accepts them as the spec does, and picks the same lab', () => {
  // copied from the spec's examples/suppliers at the pinned commit (Apache-2.0)
  const ex = path.join(root, 'test/fixtures/lab-schema-examples')
  assert.deepEqual(fs.readdirSync(ex).sort(), ['one-lab.json', 'two-labs.json'])
  for (const f of fs.readdirSync(ex)) {
    const m = JSON.parse(fs.readFileSync(path.join(ex, f), 'utf8'))
    const at = `https://labs.example.org${SUPPLIER_PATH}`
    schemaOk(m)
    assert.deepEqual(supplierProblems(m, at), [], f)
    const r = validateSupplier(m, at)
    assert.deepEqual(r.errors, [], f)
    const want = m.default || m.labs[0].id
    assert.equal(pickLab(r, '').lab.id, m.labs.length === 1 || m.default ? want : undefined, f)
    for (const l of m.labs) assert.equal(pickLab(r, `labs.example.org#${l.id}`).lab.id, l.id, f)
  }
})

test('what the spec refuses, our validator refuses too', () => {
  const origin = 'https://labs.example.edu'
  const at = `${origin}${SUPPLIER_PATH}`
  const good = labSupplierFile({ origin, version: '1.0.0' })
  const lab = good.labs[0]
  const cases = [
    { labs: [{ ...lab, url: 'https://evil.example/soc/' }] },
    { labs: [{ ...lab, icon: 'https://cdn.example/i.svg' }] },
    { labs: [{ ...lab, versions: 'https://evil.example/{version}/' }] },
    { labs: [lab, lab] },
    { labs: [{ ...lab, cost: 'cheap' }] },
    { labs: [{ ...lab, version: 'v1' }] },
    { labs: [{ ...lab, name: 'bad\u202ename' }] },
    { labs: [{ ...lab, license: { id: 'Apache 2.0' } }] },
    { labs: [{ ...lab, size: { aspect: '16:0' } }] },
    { labs: [{ ...lab, protocol: [1, 1] }] },
    { labs: [{ ...lab, needs: { network: ['self', 'self'] } }] },
    { labs: [{ ...lab, author: { name: 'A', url: 'http://localhost:1/' } }] },
    { labs: Array.from({ length: 101 }, (_, i) => ({ ...lab, id: `l-${i}`, goals: [] })) },
    { default: 'not-listed' },
    { identity: { ...good.identity, machineName: 'other.example.edu' } },
    { identity: { ...good.identity, icon: 'https://cdn.example/logo.svg' } },
    { identity: { ...good.identity, name: 'x'.repeat(61) } },
    { identity: { ...good.identity, owner: 'bad\u202eowner' } },
    { identity: { ...good.identity, terms: 'http://example.org/terms' } },
    { identity: { ...good.identity, preferred: true } },
    { identity: { name: 'No machine name', owner: 'X' } },
    { identity: undefined, publisher: { name: 'The old shape' } },
    { labSupplier: undefined, haxLab: 1 },
  ]
  for (const over of cases) {
    const m = JSON.parse(JSON.stringify({ ...good, ...over }))
    const refused = !validate(m) || supplierProblems(m, at).length > 0
    assert.ok(refused, `the spec refuses ${JSON.stringify(over).slice(0, 80)}`)
    // the spec's schema is for suppliers, so compare with our check of our own file
    assert.equal(validateSupplier(m, at, { strict: true }).ok, false, `we refuse ${JSON.stringify(over).slice(0, 80)}`)
  }
  // a reference link anywhere is fine for both
  const refs = { ...good, labs: [{ ...lab, license: { id: 'Apache-2.0', url: 'https://www.apache.org/licenses/LICENSE-2.0' } }] }
  schemaOk(refs)
  assert.deepEqual(supplierProblems(refs, at), [])
  assert.equal(validateSupplier(refs, at).ok, true)
})

test('the messages the Kit sends keep the message schema and its rules', () => {
  const context = { protocol: 'hax-lab', version: 1, type: 'context', ...pageContext({ matchMedia: () => ({ matches: true }) }, { documentElement: { lang: 'en-US' } }) }
  assert.deepEqual(Object.keys(context).sort(), ['locale', 'protocol', 'theme', 'type', 'version'], 'no learner: these sites have no visitor sign-in')
  const ask = { protocol: 'hax-lab', version: 1, type: 'request-evidence', request: 'abcdefgh12345678' }
  const sample = { searches: [{ query: 'index=cyberlab action=failure' }], audit: [], history: [{ role: 'user', content: 'Was there a brute force?' }] }
  const evidence = { protocol: 'hax-lab', version: 1, type: 'evidence', request: 'abcdefgh12345678', ...cleanEvidence(protocolEvidence(legacyEvidence(sample))) }
  delete evidence.cut
  for (const m of [context, ask, evidence]) {
    assert.ok(validateMessage(m), `${m.type}: ${JSON.stringify(validateMessage.errors)}`)
    assert.deepEqual(messageProblems(m), [], m.type)
  }
})

// the same list through our check and the spec's: the same answer for each
const ADDRESSES = {
  local: ['https://localhost', 'https://localhost.', 'https://localhost..', 'https://127.0.0.1..', 'https://app.localhost', 'https://foo.local', 'https://foo.local.', 'https://127.0.0.1', 'https://10.1.2.3', 'https://172.16.0.1', 'https://192.168.1.1',
    'https://169.254.169.254', 'https://100.64.0.1', 'https://0.0.0.0', 'https://224.0.0.1', 'https://239.255.255.250', 'https://255.255.255.255', 'https://[::]', 'https://[::1]', 'https://[::7f00:1]',
    'https://[fc00::1]', 'https://[fd12:3456::1]', 'https://[fe80::1]', 'https://[fec0::]', 'https://[ff02::1]', 'https://[::ffff:7f00:1]', 'https://[::ffff:c0a8:1]', 'https://[64:ff9b::a00:1]', 'https://[64:ff9b::7f00:1]', 'https://[2002:c0a8:101::]', 'https://[2002:7f00:1::1]'],
  internet: ['https://openrouter.ai', 'https://example.com.', 'https://localhost.example.com', 'https://local.example.com', 'https://8.8.8.8', 'https://172.32.0.1', 'https://192.169.0.1', 'https://100.128.0.1',
    'https://[2001:db8::1]', 'https://[2606:4700::1111]', 'https://[64:ff9b::808:808]', 'https://[2002:808:808::]'],
}

test('local addresses: our check and the spec\'s rules give the same answer for each', () => {
  for (const [kind, list] of Object.entries(ADDRESSES)) {
    for (const o of list) {
      const host = new URL(o).hostname
      assert.equal(isLocalHost(host), kind === 'local', `ours: ${o}`)
      assert.equal(isLocalOrigin(o), kind === 'local', `ours, as an origin: ${o}`)
      assert.equal(specLocal(host), kind === 'local', `the spec's: ${o}`)
      // and both refuse it in needs.network, or neither does
      const origin = new URL(o).origin
      const m = { labSupplier: 1, identity: { name: 'P', machineName: 'labs.example.edu', owner: 'P' }, labs: [{ id: 'a', name: 'A', version: '1.0.0', url: 'https://labs.example.edu/a/', protocol: [1], needs: { network: ['self', origin] } }] }
      const at = `https://labs.example.edu${SUPPLIER_PATH}`
      const spec = supplierProblems(m, at).some((p) => p.includes('needs.network'))
      const ours = validateSupplier(m, at).errors.some((p) => p.includes('needs.network'))
      assert.equal(ours, spec, `needs.network ${origin}: ours ${ours}, spec ${spec}`)
    }
  }
})

// A host name comes from a supplier file another site wrote. Trimming its trailing
// dots must stay linear: /\.+$/ is quadratic on a long run of dots that isn't
// at the end (CodeQL, fixed in lab-schema 4a6b03a). Both checks, same input.
test('a long run of dots in a host name is checked in linear time, ours and the spec\'s', () => {
  const dots = '.'.repeat(50000)
  for (const host of [`a${dots}b`, `x${dots}`, `${dots}localhost`]) {
    for (const [who, check] of [['ours', isLocalHost], ['the spec\'s', specLocal]]) {
      const t = performance.now()
      check(host)
      assert.ok(performance.now() - t < 500, `${who} took too long on ${host.length} characters`)
    }
  }
  assert.equal(isLocalHost(`localhost${dots}`), true)
  assert.equal(specLocal(`localhost${dots}`), true)
})
