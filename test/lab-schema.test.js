// The Kit's lab manifest against the pinned lab spec (vendor/lab-schema: a
// draft of haxtheweb/lab-schema at PINNED.json's commit): its JSON Schema,
// then its rules.mjs (the rules a schema can't express). Plus: our own
// validator accepts what the spec accepts in its example, and refuses what
// its rules refuse.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import Ajv2020 from 'ajv/dist/2020.js'
import { isLocalHost as specLocal, manifestProblems } from '../vendor/lab-schema/rules.mjs'
import { MANIFEST_PATH, isLocalHost, isLocalOrigin, validateManifest } from '../labs/shared/hax-lab-manifest.js'
import { labManifest } from '../scripts/hax-lab-manifest.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dir = path.join(root, 'vendor/lab-schema')
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const ajv = new Ajv2020({ allErrors: true, strict: false })
ajv.addFormat('uri', (s) => { try { return !!new URL(s) } catch { return false } })
const validate = ajv.compile(JSON.parse(fs.readFileSync(path.join(dir, 'hax-lab.schema.json'), 'utf8')))
const schemaOk = (m) => assert.ok(validate(m), JSON.stringify(validate.errors))

test('vendor/lab-schema matches its pin (no drift)', () => {
  const pin = JSON.parse(fs.readFileSync(path.join(dir, 'PINNED.json'), 'utf8'))
  assert.match(pin.commit, /^[0-9a-f]{40}$/)
  assert.equal(pin.repo, 'https://github.com/haxtheweb/lab-schema')
  const present = fs.readdirSync(dir).filter((f) => !['PINNED.json', 'README.md'].includes(f)).sort()
  assert.deepEqual(present, Object.keys(pin.files).sort(), 'every copied file is pinned')
  for (const [file, sha] of Object.entries(pin.files)) {
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, file))).digest('hex'), sha, `${file} changed since the pin`)
  }
})

test('our built manifest keeps the spec: its schema, then its rules', () => {
  for (const [origin, base] of [['https://cyber-hax-kit.vercel.app', ''], ['https://labs.example.edu:8443', '/kit'], ['http://127.0.0.1:5173', '']]) {
    const m = labManifest({ origin, base, version: pkg.version })
    const at = `${origin}${MANIFEST_PATH}`
    schemaOk(m)
    assert.deepEqual(manifestProblems(m, at), [], origin)
    assert.deepEqual(validateManifest(m, at, { strict: true }).errors, [], origin)
  }
})

test('the same manifest, as the build writes it, keeps the spec', () => {
  // what build-pages.mjs writes: JSON, so nothing that isn't JSON survives
  const m = JSON.parse(JSON.stringify(labManifest({ origin: 'https://cyber-hax-kit.vercel.app', version: pkg.version })))
  schemaOk(m)
  assert.deepEqual(manifestProblems(m, `https://cyber-hax-kit.vercel.app${MANIFEST_PATH}`), [])
})

test('what the spec refuses, our validator refuses too', () => {
  const origin = 'https://labs.example.edu'
  const at = `${origin}${MANIFEST_PATH}`
  const good = labManifest({ origin, version: '1.0.0' })
  const lab = good.labs[0]
  const cases = [
    { labs: [{ ...lab, url: 'https://evil.example/soc/' }] },
    { labs: [{ ...lab, icon: 'https://cdn.example/i.svg' }] },
    { labs: [{ ...lab, versions: 'https://evil.example/{version}/' }] },
    { labs: [lab, lab] },
    { labs: [{ ...lab, cost: 'cheap' }] },
    { labs: [{ ...lab, version: 'v1' }] },
    { labs: [{ ...lab, name: 'bad‮name' }] },
    { labs: [{ ...lab, license: { id: 'Apache 2.0' } }] },
    { labs: [{ ...lab, size: { aspect: '16:0' } }] },
    { labs: [{ ...lab, protocol: [1, 1] }] },
    { labs: [{ ...lab, needs: { network: ['self', 'self'] } }] },
    { labs: [{ ...lab, author: { name: 'A', url: 'http://localhost:1/' } }] },
    { labs: Array.from({ length: 101 }, (_, i) => ({ ...lab, id: `l-${i}`, goals: [] })) },
  ]
  for (const over of cases) {
    const m = { ...good, ...over }
    const spec = !validate(m) || manifestProblems(m, at).length > 0
    assert.ok(spec, `the spec refuses ${JSON.stringify(over).slice(0, 80)}`)
    // the spec's schema is for publishers, so compare with our check of our own manifest
    assert.equal(validateManifest(m, at, { strict: true }).ok, false, `we refuse ${JSON.stringify(over).slice(0, 80)}`)
  }
  // a reference link anywhere is fine for both
  const refs = { ...good, labs: [{ ...lab, license: { id: 'Apache-2.0', url: 'https://www.apache.org/licenses/LICENSE-2.0' } }] }
  schemaOk(refs)
  assert.deepEqual(manifestProblems(refs, at), [])
  assert.equal(validateManifest(refs, at).ok, true)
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
      const m = { haxLab: 1, publisher: { name: 'P' }, labs: [{ id: 'a', name: 'A', version: '1.0.0', url: 'https://labs.example.edu/a/', protocol: [1], needs: { network: ['self', origin] } }] }
      const at = `https://labs.example.edu${MANIFEST_PATH}`
      const spec = manifestProblems(m, at).some((p) => p.includes('needs.network'))
      const ours = validateManifest(m, at).errors.some((p) => p.includes('needs.network'))
      assert.equal(ours, spec, `needs.network ${origin}: ours ${ours}, spec ${spec}`)
    }
  }
})

// A host name comes from a manifest another site wrote. Trimming its trailing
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
