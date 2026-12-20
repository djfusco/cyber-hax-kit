// What the Kit sends and serves, against the pinned kit-schema
// (vendor/kit-schema, haxtheweb/kit-schema at PINNED.json's commit):
// the Open in HAX offer with kit and lineage, the supplier definition, and
// each exercise's lineage. Plus the sender's rules, with a fake window.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import fc from 'fast-check'
import Ajv2020 from 'ajv/dist/2020.js'
import { KIT_IDS, KIT_ICON_SVG, kitIdFor, kitSupplier, supplierAddress } from '../src/kit-supplier.js'
import { haxLink, offerMessage, openInHax, siteLineage, waitForHax } from '../src/handoff.js'
import { LAB_KIT_ID, LAB_KIT_NAME, LAB_KIT_PATH, LAB_KIT_THEME } from '../src/lab-kit/lab-kit.js'
import { EXERCISES } from '../src/data/exercises.js'
import { CATALOG } from '../src/data/catalog.js'
import { HAX } from '../src/data/facts.js'
import { buildSite, carriesCode } from '../src/build-site.js'
import { LAB_IDS, plan } from '../src/kit.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dir = path.join(root, 'vendor/kit-schema')
const schema = (name) => JSON.parse(fs.readFileSync(path.join(dir, `${name}.schema.json`), 'utf8'))
const ajv = new Ajv2020({ allErrors: true, strict: false })
ajv.addFormat('uri', (s) => { try { return !!new URL(s) } catch { return false } })
ajv.addFormat('date', /^\d{4}-\d{2}-\d{2}$/)
ajv.addSchema(schema('lineage')) // handoff-message refers to it by $id
const validate = { lineage: ajv.getSchema(schema('lineage').$id), 'handoff-message': ajv.compile(schema('handoff-message')), 'kit-supplier': ajv.compile(schema('kit-supplier')) }
const ok = (name, value) => assert.ok(validate[name](value), `${name}: ${JSON.stringify(validate[name].errors)}`)

// the lineage rules the spec adds to the schema (SPEC.md, Rules a lineage keeps)
const lineageRules = (lineage) => {
  assert.equal(lineage[0].modified, false, 'the first entry is the original')
  lineage.forEach((e, i) => { if (/(^|-)ND(-|$)/i.test(e.license.id)) assert.equal(i, lineage.length - 1, 'nothing follows a NoDerivatives entry') })
  assert.ok(!/(^|-)ND(-|$)/i.test(lineage.at(-1).license.id), 'the license allows remixing')
}

test('vendor/kit-schema matches its pin (no drift)', () => {
  const pin = JSON.parse(fs.readFileSync(path.join(dir, 'PINNED.json'), 'utf8'))
  assert.match(pin.commit, /^[0-9a-f]{40}$/)
  assert.equal(pin.repo, 'https://github.com/haxtheweb/kit-schema')
  const present = fs.readdirSync(dir).filter((f) => f.endsWith('.schema.json')).sort()
  assert.deepEqual(present, Object.keys(pin.files).sort(), 'every copied schema is pinned')
  for (const [file, sha] of Object.entries(pin.files)) {
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, file))).digest('hex'), sha, `${file} changed since the pin`)
  }
})

test('the supplier definition is valid and honest', () => {
  for (const base of ['https://cyber-hax-kit.vercel.app/', 'http://127.0.0.1:5173/', 'https://example.github.io/kit/']) {
    const def = kitSupplier(base)
    ok('kit-supplier', def)
    const origin = new URL(base).origin
    assert.equal(new URL(def.identity.icon).origin, origin, 'the icon is on the supplier origin')
    assert.deepEqual(def.kits.map((k) => k.id).sort(), Object.values(KIT_IDS).sort(), 'every Kit')
    for (const kit of def.kits) {
      assert.equal(kit.includes.theme, kit.id === LAB_KIT_ID ? LAB_KIT_THEME.element : HAX.theme.element)
      // a Kit must not use more than its supplier declares
      for (const cap of ['customCode', 'choices']) if (kit.includes[cap]) assert.equal(def.capabilities[cap].available, true, cap)
      if (kit.includes.plugins.length) assert.equal(def.capabilities.plugins.available, true)
    }
    assert.equal(def.kits.find((k) => k.id === KIT_IDS.exercises).includes.customCode, true)
    assert.equal(def.kits.find((k) => k.id === KIT_IDS.embeds).includes.customCode, false)
    assert.equal(supplierAddress(base), `${origin}/.well-known/kit-supplier.json`, 'at the origin root')
  }
  // each Kit is honest about the zip: the exercises carry code, the embeds don't
  assert.ok('custom/build/custom.es6.js' in buildSite({ labs: LAB_IDS, embedsOnly: false }, { siteId: 's', now: 1 }).files)
  assert.ok(!('custom/build/custom.es6.js' in buildSite({ labs: LAB_IDS, embedsOnly: true }, { siteId: 's', now: 1 }).files))
  assert.equal(kitIdFor(carriesCode(plan({ labs: LAB_IDS }))), KIT_IDS.embeds, 'the default: embeds')
  assert.equal(kitIdFor(carriesCode(plan({ labs: LAB_IDS, embedsOnly: false }))), KIT_IDS.exercises)
  assert.equal(kitIdFor(carriesCode(plan({ labs: ['dispatch-bin'], embedsOnly: false }))), KIT_IDS.embeds, 'exercises chosen, but no lab could be one: no code, so the embeds Kit')
  assert.equal(kitIdFor(undefined), KIT_IDS.exercises, 'only an explicit false claims no code')
  assert.ok(KIT_ICON_SVG.startsWith('<svg') && !/<script|on\w+=/i.test(KIT_ICON_SVG))
})

const kitBase = 'https://cyber-hax-kit.vercel.app/'
const generator = { name: 'Cyber Kit Generator', url: kitBase }

test('the offer carries kit and lineage, both on the sender origin, and validates', () => {
  const offer = offerMessage({ title: 'My Cyber Lab Site', size: 98765, kitBase, generator, date: Date.UTC(2026, 11, 8), customCode: true })
  ok('handoff-message', offer)
  assert.equal(offer.kit.supplier, 'https://cyber-hax-kit.vercel.app/.well-known/kit-supplier.json')
  assert.equal(offer.kit.id, KIT_IDS.exercises)
  assert.equal(offer.lineage[0].kit.id, KIT_IDS.exercises)
  const embeds = offerMessage({ title: 'My Cyber Lab Site', size: 98765, kitBase, generator, date: Date.UTC(2026, 11, 8), customCode: false })
  ok('handoff-message', embeds)
  assert.equal(embeds.kit.id, KIT_IDS.embeds)
  assert.equal(embeds.lineage[0].kit.id, KIT_IDS.embeds)
  // the id sent is one the supplier definition lists
  assert.ok(kitSupplier(kitBase).kits.some((k) => k.id === embeds.kit.id && k.includes.customCode === false))
  ok('lineage', offer.lineage)
  lineageRules(offer.lineage)
  assert.equal(new URL(offer.lineage.at(-1).source).origin, new URL(kitBase).origin, 'the last entry is on the sender origin')
  assert.equal(offer.lineage.at(-1).date, '2026-12-08')
  assert.equal(offer.lineage.at(-1).license.id, 'Apache-2.0')
})

test('the Cybersecurity Lab Kit\'s offer validates, and names a Kit the supplier lists with no code', () => {
  const kit = { id: LAB_KIT_ID, name: LAB_KIT_NAME, url: new URL(LAB_KIT_PATH, kitBase).href }
  const offer = offerMessage({ title: 'Intro to Cybersecurity', size: 4321, kitBase, generator: { name: LAB_KIT_NAME, url: kit.url }, date: Date.UTC(2026, 11, 16), customCode: false, kit })
  ok('handoff-message', offer)
  ok('lineage', offer.lineage)
  lineageRules(offer.lineage)
  assert.ok(kitSupplier(kitBase).kits.some((k) => k.id === offer.kit.id && k.includes.customCode === false && k.url === kit.url))
})

test('property: any title, size and Kit address still give a valid offer', () => {
  fc.assert(fc.property(fc.string({ maxLength: 400 }), fc.integer({ min: 1, max: 2 ** 31 }), fc.constantFrom(kitBase, 'http://127.0.0.1:5173/', 'https://a.example/k/'), fc.integer({ min: 0, max: 4102444800000 }), (title, size, base, date) => {
    const offer = offerMessage({ title, size, kitBase: base, generator: { name: 'x'.repeat(150), url: base }, date })
    return validate['handoff-message'](offer) && validate.lineage(offer.lineage) && offer.kit.supplier.startsWith(new URL(base).origin)
  }), { numRuns: 300 })
})

test('every exercise states its license in a valid lineage', () => {
  assert.deepEqual(Object.keys(EXERCISES).sort(), CATALOG.map((l) => l.id).sort())
  for (const [id, x] of Object.entries(EXERCISES)) {
    ok('lineage', x.lineage)
    lineageRules(x.lineage)
    assert.ok(x.lineage.every((e) => e.license.id && e.license.url), id)
    assert.match(x.lineage.at(-1).source, new RegExp(`/catalog/(skills|missions)/${id}/exercise\\.html$`), `${id}: the last entry is this exercise`)
  }
  // and the site's Licences page credits each exercise it uses
  const { files, siteJson } = buildSite({ labs: LAB_IDS, embedsOnly: false }, { siteId: 's', now: 1 })
  const lic = files[siteJson.items.find((i) => i.slug === 'help/licences').location]
  for (const id of plan({ labs: LAB_IDS, embedsOnly: false }).exercises) for (const e of EXERCISES[id].lineage) assert.ok(lic.includes(e.license.id) && lic.includes(e.source.replace(/&/g, '&amp;')), `${id}: ${e.title}`)
  assert.ok(lic.includes('local-ai-cyberlab'), 'the mission credits the scenario it came from')
})

test('siteLineage is the original, by the Kit', () => {
  const l = siteLineage({ title: '', kitBase, date: 0, generator })
  ok('lineage', l)
  assert.equal(l.length, 1)
  assert.equal(l[0].modified, false)
  assert.ok(l[0].title.length > 0)
})

// ---- the sender's rules, with a fake window and a fake Workbench tab
function harness() {
  const posted = []
  const listeners = new Set()
  const tab = { closed: false, postMessage: (data, origin) => posted.push({ data, origin }) }
  const win = {
    open: (url) => { win.opened = url; return tab },
    addEventListener: (t, f) => listeners.add(f),
    removeEventListener: (t, f) => listeners.delete(f),
  }
  const emit = (data, { source = tab, origin = 'https://browser.hax.cloud' } = {}) => { for (const f of [...listeners]) f({ data, source, origin }) }
  return { posted, tab, win, emit, listeners }
}
const msg = (type, fields = {}) => ({ protocol: 'hax-handoff', version: 1, type, ...fields })
const zip = new Blob([new Uint8Array(1234)])

test('Open in HAX: only to the Workbench origin, the zip only after consent, others ignored', async () => {
  const h = harness()
  const done = openInHax({ zip, title: 'T', target: 'https://browser.hax.cloud/', kitBase, generator, win: h.win })
  assert.equal(h.win.opened, 'https://browser.hax.cloud/?handoff=1')
  // not from the tab, or not from its origin: ignored
  h.emit(msg('ready', { versions: [1] }), { source: {} })
  h.emit(msg('ready', { versions: [1] }), { origin: 'https://evil.example' })
  assert.equal(h.posted.length, 0)
  // consent before an offer: ignored
  h.emit(msg('consent', { allowed: true }))
  assert.equal(h.posted.length, 0)
  h.emit(msg('ready', { versions: [1] }))
  assert.equal(h.posted.length, 1)
  assert.equal(h.posted[0].data.type, 'offer')
  assert.equal(h.posted[0].data.size, zip.size)
  ok('handoff-message', h.posted[0].data)
  h.emit(msg('ready', { versions: [1] }))
  assert.equal(h.posted.length, 1, 'one offer per tab')
  h.emit(msg('consent', { allowed: true }))
  assert.equal(h.posted[1].data.type, 'payload')
  assert.equal(h.posted[1].data.data, zip)
  assert.ok(h.posted.every((p) => p.origin === 'https://browser.hax.cloud'), 'never "*"')
  h.emit(msg('result', { ok: true, name: 'my-site' }))
  assert.deepEqual(await done, { ok: true, name: 'my-site' })
  assert.equal(h.listeners.size, 0, 'stops listening')
})

test('Open in HAX: declined sends nothing; an unknown version stops; a blocked tab says so', async () => {
  const h = harness()
  const done = openInHax({ zip, title: 'T', target: 'https://browser.hax.cloud/', kitBase, generator, win: h.win })
  h.emit(msg('ready', { versions: [1] }))
  h.emit(msg('consent', { allowed: false }))
  assert.deepEqual(await done, { ok: false, error: 'declined' })
  assert.equal(h.posted.filter((p) => p.data.type === 'payload').length, 0)
  const h2 = harness()
  const d2 = openInHax({ zip, title: 'T', target: 'https://browser.hax.cloud/', kitBase, generator, win: h2.win })
  h2.emit(msg('ready', { versions: [2] }))
  assert.deepEqual(await d2, { ok: false, error: 'import-failed' })
  assert.equal(h2.posted.length, 0)
  const blocked = { open: () => null, addEventListener() {}, removeEventListener() {} }
  assert.deepEqual(await openInHax({ zip, title: 'T', target: 'https://browser.hax.cloud/', kitBase, generator, win: blocked }), { ok: false, error: 'popup-blocked' })
})

test('Open in HAX by link (the tab was stopped): rel=opener, and only a tab this page opened', async () => {
  const doc = { createElement: () => ({}) }
  const a = haxLink('https://browser.hax.cloud/', doc)
  assert.deepEqual({ href: a.href, target: a.target, rel: a.rel }, { href: 'https://browser.hax.cloud/?handoff=1', target: '_blank', rel: 'opener' })
  const h = harness()
  h.tab.top = h.tab
  h.tab.opener = h.win
  const done = waitForHax({ zip, title: 'T', target: 'https://browser.hax.cloud/', kitBase, generator, win: h.win })
  assert.equal(h.win.opened, undefined, 'opens nothing itself')
  // a window this page didn't open, a frame, the page itself, another origin: ignored
  const stranger = { postMessage: () => assert.fail('posted to a stranger') }
  stranger.top = stranger
  const frame = { opener: h.win, top: {}, postMessage: () => assert.fail('posted to a frame') }
  h.emit(msg('ready', { versions: [1] }), { source: stranger })
  h.emit(msg('ready', { versions: [1] }), { source: frame })
  h.emit(msg('ready', { versions: [1] }), { source: h.win })
  h.emit(msg('ready', { versions: [1] }), { origin: 'https://evil.example' })
  // consent before the tab is known: ignored
  h.emit(msg('consent', { allowed: true }))
  assert.equal(h.posted.length, 0)
  h.emit(msg('ready', { versions: [1] }))
  assert.equal(h.posted.length, 1)
  assert.equal(h.posted[0].data.type, 'offer')
  // once the tab is picked, another opened window can't take over
  const other = { opener: h.win, postMessage: () => assert.fail('posted to a second tab') }
  other.top = other
  h.emit(msg('ready', { versions: [1] }), { source: other })
  h.emit(msg('consent', { allowed: true }), { source: other })
  assert.equal(h.posted.length, 1)
  h.emit(msg('consent', { allowed: true }))
  assert.equal(h.posted[1].data.type, 'payload')
  assert.ok(h.posted.every((p) => p.origin === 'https://browser.hax.cloud'))
  h.emit(msg('result', { ok: true, name: 'my-site' }))
  assert.deepEqual(await done, { ok: true, name: 'my-site' })
  assert.equal(h.listeners.size, 0)
})

test('Open in HAX: a result before the offer, and a consent after the zip, are ignored', async () => {
  const h = harness()
  const done = openInHax({ zip, title: 'T', target: 'https://browser.hax.cloud/', kitBase, generator, customCode: false, win: h.win })
  // a result before any offer answers nothing we asked
  h.emit(msg('result', { ok: false, error: 'import-failed' }))
  h.emit(msg('result', { ok: true, name: 'early' }))
  assert.equal(h.listeners.size, 1, 'still waiting')
  h.emit(msg('ready', { versions: [1] }))
  assert.equal(h.posted[0].data.kit.id, KIT_IDS.embeds, 'the embeds Kit id for a zip with no code')
  h.emit(msg('consent', { allowed: true }))
  assert.equal(h.posted.filter((p) => p.data.type === 'payload').length, 1)
  // later consents: no second payload, and a late "no" does not end it as declined
  h.emit(msg('consent', { allowed: true }))
  h.emit(msg('consent', { allowed: false }))
  assert.equal(h.posted.filter((p) => p.data.type === 'payload').length, 1, 'the zip is sent once')
  assert.equal(h.listeners.size, 1)
  h.emit(msg('result', { ok: true, name: 'my-site' }))
  assert.deepEqual(await done, { ok: true, name: 'my-site' })
})

test('Open in HAX: the code-carrying Kit id only when the zip carries code', async () => {
  for (const [customCode, id] of [[true, KIT_IDS.exercises], [false, KIT_IDS.embeds]]) {
    const h = harness()
    openInHax({ zip, title: 'T', target: 'https://browser.hax.cloud/', kitBase, generator, customCode, win: h.win })
    h.emit(msg('ready', { versions: [1] }))
    assert.equal(h.posted[0].data.kit.id, id)
    ok('handoff-message', h.posted[0].data)
    h.emit(msg('consent', { allowed: false }))
  }
})
