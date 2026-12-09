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
import { manifestProblems } from '../vendor/lab-schema/rules.mjs'
import { MANIFEST_PATH, validateManifest } from '../labs/shared/hax-lab-manifest.js'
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
