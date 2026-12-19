// An instructor's Kit, in a link (src/kit-link.js, kit-maker/, the wizard's Kit mode).
//
// Property tests follow PRAW 4e5b2533 (untrusted input, fixed seeds): set
// FUZZ_SEED and FUZZ_RUNS to hunt further. A fake library of 100 labs
// (test/fixtures/library-100) tests the Kit at size.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import fc from 'fast-check'
import { KIT_FIELDS, KIT_LABS_MAX, KIT_NAME_MAX, KIT_TOKEN_MAX, missingNote, decodeKit, encodeKit, kitLink, kitProblems, readKitFragment, resolveKit } from '../src/kit-link.js'
import { filterLabs, labMatches, normalizeFilter, searchText, shownText } from '../src/library-filter.js'
import { kitChoiceProblem, wizardStart } from '../src/wizard-start.js'
import { ALL_LAB_IDS, DEFAULT_ANSWERS, LAB_IDS, LAB_INFO, labsForGoal, normalizeAnswers, plan } from '../src/kit.js'
import { buildSite } from '../src/build-site.js'
import { zipFiles } from '../src/zip.js'
import { CATALOG } from '../src/data/catalog.js'
import { FAKE_IDS, FAKE_INFO } from './fixtures/library-100/library.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const fuzzConfig = (seed) => ({ seed: Number(process.env.FUZZ_SEED || seed), numRuns: Number(process.env.FUZZ_RUNS || 200) })
const b64url = (text) => Buffer.from(text, 'utf8').toString('base64url')
const token = (obj) => b64url(JSON.stringify(obj))
const WIZARD = 'https://cyber-hax-kit.vercel.app/'

// ---------------------------------------------------------------- the fake library

test('the fake library has 100 labs and stays out of the real library', () => {
  assert.equal(FAKE_IDS.length, 100)
  assert.equal(new Set(FAKE_IDS).size, 100)
  for (const id of FAKE_IDS) assert.ok(!ALL_LAB_IDS.includes(id) && !CATALOG.some((l) => l.id === id), id)
  const catalogFiles = fs.readdirSync(path.join(root, 'catalog'), { recursive: true }).map(String)
  assert.ok(!catalogFiles.some((f) => /fake-lab-/.test(f)), 'no fake lab under catalog/')
  assert.ok(!fs.readFileSync(path.join(root, 'src/data/catalog.js'), 'utf8').includes('fake-lab-'))
})

// ---------------------------------------------------------------- the format

test('a Kit round-trips through its link, and the link is the wizard with #kit=', () => {
  const kit = { name: 'Week 3: logs and Linux', labs: ['log-reading', 'dispatch-bin', 'tcp-handshake-wireshark'], suggested: ['log-reading', 'tcp-handshake-wireshark'] }
  const link = kitLink(`${WIZARD}#main`, kit)
  assert.ok(link.startsWith(`${WIZARD}#kit=`))
  assert.match(link.slice(`${WIZARD}#kit=`.length), /^[A-Za-z0-9_-]+$/)
  const read = readKitFragment(new URL(link).hash)
  assert.deepEqual(read, { present: true, kit, problems: [] })
  // the token is versioned JSON, with the suggested labs as indexes
  assert.deepEqual(JSON.parse(Buffer.from(encodeKit(kit), 'base64url').toString('utf8')), { v: 1, n: kit.name, l: kit.labs, s: [0, 2] })
})

test('100 labs round-trip, and the link stays a sensible length', () => {
  fc.assert(fc.property(fc.shuffledSubarray(FAKE_IDS, { minLength: 1, maxLength: 100 }), fc.array(fc.boolean(), { minLength: 100, maxLength: 100 }), (labs, flags) => {
    const kit = { name: 'Fake Kit', labs, suggested: labs.filter((_, i) => flags[i]) }
    assert.deepEqual(decodeKit(encodeKit(kit)).kit, kit)
  }), fuzzConfig(4401))
  const all = { name: 'A Kit with every fake lab in it, all suggested, and a long name.', labs: [...FAKE_IDS], suggested: [...FAKE_IDS] }
  const link = kitLink(WIZARD, all)
  // 100 labs with ids of about 28 characters: under 5,000 characters
  assert.ok(link.length < 5000, `${link.length} characters`)
  // the largest Kit the format allows still fits under the cap
  const longest = { name: 'x'.repeat(KIT_NAME_MAX), labs: Array.from({ length: KIT_LABS_MAX }, (_, i) => `${String(i).padStart(3, '0')}-${'a'.repeat(60)}`), suggested: [] }
  longest.suggested = [...longest.labs]
  assert.ok(encodeKit(longest).length <= KIT_TOKEN_MAX)
  assert.deepEqual(decodeKit(encodeKit(longest)).kit, longest)
})

test('the instructor\'s Kit is checked before a link is made', () => {
  const ok = { name: 'Kit', labs: ['log-reading'], suggested: [] }
  assert.deepEqual(kitProblems(ok), [])
  const bad = [
    { ...ok, name: '' },
    { ...ok, name: '   ' },
    { ...ok, name: 'two\nlines' },
    { ...ok, name: 'tab\there' },
    { ...ok, name: 'line\u2028sep' },
    { ...ok, name: 'bidi \u202e' },
    { ...ok, name: 'zero\u200bwidth' },
    { ...ok, name: 'x'.repeat(KIT_NAME_MAX + 1) },
    { ...ok, name: ' padded' },
    { ...ok, labs: [] },
    { ...ok, labs: ['Log-Reading'] },
    { ...ok, labs: ['log_reading'] },
    { ...ok, labs: ['a'.repeat(65)] },
    { ...ok, labs: ['-lead'] },
    { ...ok, labs: ['log-reading', 'log-reading'] },
    { ...ok, labs: Array.from({ length: KIT_LABS_MAX + 1 }, (_, i) => `lab-${i}`) },
    { ...ok, suggested: ['dispatch-bin'] },
    { ...ok, suggested: ['log-reading', 'log-reading'] },
    { ...ok, suggested: 'log-reading' },
  ]
  for (const k of bad) {
    assert.ok(kitProblems(k).length, JSON.stringify(k).slice(0, 80))
    assert.throws(() => encodeKit(k))
  }
})

// ---------------------------------------------------------------- untrusted links

test('a link is refused as a whole when any part is wrong', () => {
  const good = { v: 1, n: 'Kit', l: ['log-reading', 'dispatch-bin'], s: [1] }
  assert.ok(decodeKit(token(good)).kit)
  const t = token(good)
  const refused = [
    token({ ...good, v: 2 }),
    token({ ...good, v: 0 }),
    token({ ...good, v: '1' }),
    token({ n: 'Kit', l: ['log-reading'], s: [] }),
    token({ ...good, extra: true }),
    token({ ...good, lineage: [] }),
    b64url('{"v":1,"n":"Kit","l":["log-reading"],"s":[],"__proto__":{"x":1}}'),
    token({ ...good, n: '<b>Kit</b>\n' }),
    token({ ...good, n: 42 }),
    token({ ...good, l: 'log-reading' }),
    token({ ...good, l: [] }),
    token({ ...good, l: ['log-reading', 'LOG'] }),
    token({ ...good, l: ['log-reading', 'log-reading'] }),
    token({ ...good, s: [2] }),
    token({ ...good, s: [-1] }),
    token({ ...good, s: [0.5] }),
    token({ ...good, s: [1, 0] }),
    token({ ...good, s: [0, 0] }),
    token({ ...good, s: ['dispatch-bin'] }),
    token({ ...good, s: {} }),
    token({ v: 1, n: 'Kit', l: ['log-reading'] }),
    token([good]),
    token('Kit'),
    token(null),
    b64url('{"v":1,"n":"Kit","n":"Other","l":["log-reading"],"s":[]}'),
    b64url('\ufeff{"v":1,"n":"Kit","l":["log-reading"],"s":[]}'),
    b64url('{"v":1,"n":"Kit","l":["log-reading"],"s":[],}'),
    `${t}=`,
    `${t}==`,
    `${t}!`,
    'a',
    '',
    Buffer.from([0xff, 0xfe, 0x00]).toString('base64url'),
  ]
  for (const x of refused) {
    const r = decodeKit(x)
    assert.equal(r.kit, null, x.slice(0, 60))
    assert.ok(r.problems.length && r.problems.every((p) => typeof p === 'string'))
  }
  assert.deepEqual(KIT_FIELDS, ['v', 'n', 'l', 's'])
})

test('only the canonical base64url spelling is read', () => {
  // the last character carries spare bits: a different spelling of the same bytes is refused
  const t = encodeKit({ name: 'K', labs: ['log-reading'], suggested: [] })
  const spare = t.length % 4 === 2 ? 4 : t.length % 4 === 3 ? 2 : 0
  if (spare) {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
    const last = alphabet.indexOf(t.at(-1))
    const other = t.slice(0, -1) + alphabet[last + 1]
    assert.equal(Buffer.from(other, 'base64url').equals(Buffer.from(t, 'base64url')), true)
    assert.equal(decodeKit(other).kit, null)
  }
})

test('the size cap comes before any decoding', () => {
  const huge = 'A'.repeat(KIT_TOKEN_MAX + 1)
  assert.equal(decodeKit(huge).kit, null)
  assert.match(decodeKit(huge).problems[0], /too long/)
  const r = readKitFragment(`#kit=${'A'.repeat(5_000_000)}`)
  assert.equal(r.kit, null)
  assert.match(r.problems[0], /too long/)
})

test('only #kit=<token> is a Kit link; other fragments are not', () => {
  for (const h of [undefined, null, 42, '', '#', '#main', '#s3', '#KIT=abc', '#kit', '#xkit=abc', 'kit=abc']) {
    assert.deepEqual(readKitFragment(h), { present: false, kit: null, problems: [] }, String(h))
  }
  for (const h of ['#kit=', '#kit=%7B', '#kit=abc&x=1', `#kit=${token({ v: 1, n: 'K', l: ['a'], s: [] })}&more`]) {
    const r = readKitFragment(h)
    assert.equal(r.present, true)
    assert.equal(r.kit, null, h)
  }
})

test('fuzz: the decoder never throws, and what it accepts is a valid Kit', () => {
  const check = (t) => {
    const r = decodeKit(t)
    assert.ok(r && Array.isArray(r.problems))
    if (r.kit) {
      assert.deepEqual(kitProblems(r.kit), [])
      assert.deepEqual(Object.keys(r.kit), ['name', 'labs', 'suggested'])
      assert.equal(encodeKit(r.kit), t, 'it encodes back to the same token')
    } else assert.ok(r.problems.length > 0)
  }
  fc.assert(fc.property(fc.string({ unit: 'binary', maxLength: 400 }), check), fuzzConfig(4402))
  fc.assert(fc.property(fc.uint8Array({ maxLength: 400 }), (bytes) => check(Buffer.from(bytes).toString('base64url'))), fuzzConfig(4403))
  fc.assert(fc.property(fc.jsonValue({ maxDepth: 4 }), (v) => check(token(v))), fuzzConfig(4404))
  // Kit-shaped objects with any values in any field, and extra fields
  const anything = fc.oneof(fc.string({ unit: 'binary', maxLength: 90 }), fc.integer(), fc.double({ noNaN: true, noDefaultInfinity: true }), fc.boolean(), fc.constant(null), fc.array(fc.oneof(fc.string({ maxLength: 70 }), fc.integer({ min: -2, max: 120 })), { maxLength: 110 }), fc.dictionary(fc.string({ maxLength: 5 }), fc.string({ maxLength: 5 })))
  fc.assert(fc.property(
    fc.record({ v: fc.oneof(fc.constant(1), anything), n: fc.oneof(fc.string({ maxLength: 90 }), anything), l: fc.oneof(fc.uniqueArray(fc.constantFrom(...FAKE_IDS, 'Bad', '', 'a--b'), { maxLength: 110 }), anything), s: fc.oneof(fc.array(fc.integer({ min: -1, max: 105 }), { maxLength: 105 }), anything) }, { requiredKeys: [] }),
    fc.dictionary(fc.string({ maxLength: 8 }), anything, { maxKeys: 2 }),
    (kit, extra) => check(token({ ...kit, ...extra }))), fuzzConfig(4405))
  // a valid token with characters changed, added or removed
  const valid = encodeKit({ name: 'Week 3', labs: FAKE_IDS.slice(0, 12), suggested: FAKE_IDS.slice(0, 3) })
  fc.assert(fc.property(fc.nat(valid.length - 1), fc.string({ unit: 'binary', maxLength: 3 }), fc.nat(3), (at, put, cut) => check(valid.slice(0, at) + put + valid.slice(at + cut))), fuzzConfig(4406))
})

test('fuzz: a name is one plain line, or the link is refused', () => {
  fc.assert(fc.property(fc.string({ unit: 'binary', maxLength: 120 }), (name) => {
    const r = decodeKit(token({ v: 1, n: name, l: ['log-reading'], s: [] }))
    if (r.kit) {
      assert.equal(r.kit.name, name)
      assert.ok(!/[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u202a-\u202e\u2028\u2029\u2060\u2066-\u2069\ufeff]/.test(name))
      assert.ok(name.length <= KIT_NAME_MAX && name === name.trim() && name.length > 0)
    }
  }), fuzzConfig(4407))
})

test('the Kit pages and the wizard set text only, never markup', () => {
  for (const f of ['kit-maker/app.js', 'wizard/app.js', 'wizard/library-ui.js', 'src/kit-link.js', 'src/library-filter.js', 'src/wizard-start.js']) {
    const code = fs.readFileSync(path.join(root, f), 'utf8')
    for (const sink of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'DOMParser', 'createContextualFragment', 'eval(', 'new Function']) assert.ok(!code.includes(sink), `${f} uses ${sink}`)
  }
})

// ---------------------------------------------------------------- never certified

test('a Kit never looks certified, and borrows no kit-schema names', () => {
  const words = /lineage|kit-supplier|supplier|verified|certif|approved|endorse|trusted|official|badge|signed|signature/i
  for (const f of ['kit-maker/index.html', 'kit-maker/app.js', 'wizard/library-ui.js', 'src/library-filter.js', 'src/wizard-start.js']) {
    const text = fs.readFileSync(path.join(root, f), 'utf8')
    assert.ok(!words.test(text), `${f}: ${(text.match(words) || [])[0]}`)
  }
  // the wizard's Kit banner says who made it, and that HAX didn't check it
  const wizard = fs.readFileSync(path.join(root, 'wizard/app.js'), 'utf8')
  const banner = wizard.slice(wizard.indexOf('function renderKitBanner'), wizard.indexOf('function renderUnreadableNote'))
  assert.ok(banner.includes('Made by an instructor — not checked by HAX.'))
  assert.ok(banner.includes("el('q', { class: 'kit-name', text: k.name })"), 'the name is quoted text')
  assert.ok(!words.test(banner))
  // the Kit is never handed to HAX: Open in HAX gets the same arguments with or without one
  const open = wizard.slice(wizard.indexOf("$('#open-hax').addEventListener"), wizard.indexOf("$('#download-site')"))
  assert.ok(!/\bKIT\b/.test(open), 'Open in HAX never sees the Kit')
})

// ---------------------------------------------------------------- matching the library

test('missing labs are skipped and listed; the Kit keeps its order', () => {
  const kit = { name: 'K', labs: ['suspicious-account', 'gone-lab', 'log-reading', 'another-gone'], suggested: ['gone-lab', 'log-reading'] }
  const r = resolveKit(kit, ALL_LAB_IDS)
  assert.deepEqual(r.labs, ['suspicious-account', 'log-reading'])
  assert.deepEqual(r.suggested, ['log-reading'])
  assert.deepEqual(r.missing, ['gone-lab', 'another-gone'])
  assert.deepEqual(r.more, ALL_LAB_IDS.filter((id) => !['suspicious-account', 'log-reading'].includes(id)))
  // a Kit picks from the whole catalog: the Lab Kit's own labs are in it too
  assert.deepEqual(resolveKit({ name: 'K', labs: ['spotting-phishing'], suggested: [] }, ALL_LAB_IDS).missing, [])
})

test('a Kit can hold any lab in the catalog, and the wizard builds its page', () => {
  const lkOnly = ALL_LAB_IDS.filter((id) => !LAB_IDS.includes(id))
  assert.deepEqual(lkOnly.sort(), ['incident-response-tabletop', 'passwords-and-hashing', 'spotting-phishing'])
  const kit = { name: 'Every lab', labs: [...ALL_LAB_IDS].reverse(), suggested: [...ALL_LAB_IDS] }
  const s = wizardStart(`#kit=${encodeKit(kit)}`)
  assert.deepEqual(s.kit.missing, [])
  assert.deepEqual(s.kit.labs, kit.labs)
  assert.equal(s.answers.library, 'all')
  for (const embedsOnly of [true, false]) {
    const { plan: p, siteJson, files } = buildSite({ ...s.answers, memoryGb: 128, embedsOnly }, { siteId: 'all', now: 1, kitUrl: WIZARD })
    assert.deepEqual([...p.labs].sort(), [...ALL_LAB_IDS].sort())
    for (const id of lkOnly) {
      const item = siteJson.items.find((i) => i.slug === `skills/${id}`)
      assert.ok(item, `${id} has a page`)
      const html = files[item.location]
      assert.ok(typeof html === 'string' && html.length > 200, id)
      // the same labPage the Lab Kit uses: the runner embed, or the exercise
      if (embedsOnly) assert.ok(html.includes(`labs/runner/?lab=${id}`), `${id} embeds the runner`)
    }
  }
  // the library choice only comes from a Kit: normalised answers without one are as before
  assert.ok(!Object.hasOwn(normalizeAnswers({ labs: ['spotting-phishing'] }), 'library'))
  assert.deepEqual(normalizeAnswers({ labs: ['spotting-phishing', 'log-reading'] }).labs, ['log-reading'])
  assert.deepEqual(normalizeAnswers({ library: 'all', labs: ['spotting-phishing', 'log-reading'] }).labs, ['log-reading', 'spotting-phishing'])
  assert.ok(!Object.hasOwn(normalizeAnswers({ library: 'some', labs: [] }), 'library'))
})

test('100 fake labs alongside the real catalog: the Kit keeps its order, the rest follows', () => {
  const library = [...ALL_LAB_IDS, ...FAKE_IDS]
  const labs = [FAKE_IDS[99], 'spotting-phishing', FAKE_IDS[0], 'log-reading', 'gone-lab']
  const r = resolveKit({ name: 'K', labs, suggested: ['spotting-phishing', 'gone-lab'] }, library)
  assert.deepEqual(r.labs, labs.slice(0, 4))
  assert.deepEqual(r.suggested, ['spotting-phishing'])
  assert.deepEqual(r.missing, ['gone-lab'])
  assert.equal(r.more.length, library.length - 4)
})

test('100 labs: the Kit first in its order, then the rest of the library, nothing twice', () => {
  fc.assert(fc.property(fc.shuffledSubarray(FAKE_IDS, { minLength: 1, maxLength: 100 }), fc.array(fc.constantFrom('gone-1', 'gone-2', 'gone-3'), { maxLength: 3 }), (labs, gone) => {
    const kit = { name: 'K', labs: [...new Set([...labs, ...gone])], suggested: labs.slice(0, 5) }
    const r = resolveKit(kit, FAKE_IDS)
    assert.deepEqual(r.labs, labs)
    assert.deepEqual(r.suggested, labs.slice(0, 5))
    assert.deepEqual(r.missing, [...new Set(gone)])
    assert.equal(r.labs.length + r.more.length, 100)
    assert.deepEqual([...r.labs, ...r.more].sort(), [...FAKE_IDS].sort())
    assert.deepEqual(r.more, FAKE_IDS.filter((id) => !labs.includes(id)))
  }), fuzzConfig(4408))
})

test('100 labs: the filters (connection, nothing to install, kind, search)', () => {
  assert.equal(filterLabs(FAKE_IDS, FAKE_INFO, {}).length, 100)
  assert.deepEqual(filterLabs(FAKE_IDS, FAKE_INFO, { connection: 'program' }), FAKE_IDS.filter((id) => FAKE_INFO[id].connection === 'program'))
  assert.equal(filterLabs(FAKE_IDS, FAKE_INFO, { nothingToInstall: true }).length, 100 - 33)
  assert.equal(filterLabs(FAKE_IDS, FAKE_INFO, { kind: 'mission' }).length, 25)
  assert.deepEqual(filterLabs(FAKE_IDS, FAKE_INFO, { text: 'Fake lab 42:' }), ['fake-lab-042-log-triage'])
  assert.equal(filterLabs(FAKE_IDS, FAKE_INFO, { text: '  PORT   scanning ' }).length, 10)
  assert.equal(filterLabs(FAKE_IDS, FAKE_INFO, { text: 'fake tool' }).length, 33, 'search reads the needs')
  assert.deepEqual(filterLabs(FAKE_IDS, FAKE_INFO, { text: 'nothing like this' }), [])
  const both = filterLabs(FAKE_IDS, FAKE_INFO, { kind: 'skill', nothingToInstall: true, text: 'dns' })
  assert.ok(both.length > 0 && both.every((id) => FAKE_INFO[id].kind === 'skill' && FAKE_INFO[id].connection !== 'program' && /dns/.test(id)))
  fc.assert(fc.property(fc.anything(), (f) => {
    assert.deepEqual(Object.keys(normalizeFilter(f)), ['text', 'connection', 'kind', 'nothingToInstall'])
    filterLabs(FAKE_IDS, FAKE_INFO, f)
  }), fuzzConfig(4409))
  assert.equal(shownText(3, 10), 'Showing 3 of 10 labs.')
  assert.equal(shownText(1, 1), 'Showing all 1 lab.')
  assert.match(shownText(2, 10, 1), /1 lab you chose is hidden by the filter, and still chosen\./)
})

test('the real library filters the same way', () => {
  const f = normalizeFilter({ nothingToInstall: true })
  assert.deepEqual(LAB_IDS.filter((id) => labMatches(id, LAB_INFO[id], f)), LAB_IDS.filter((id) => LAB_INFO[id].connection !== 'program'))
  assert.deepEqual(filterLabs(LAB_IDS, LAB_INFO, { text: 'wireshark' }), ['tcp-handshake-wireshark'])
  assert.ok(searchText('log-reading', LAB_INFO['log-reading']).includes('reading logs'))
})

test('no quadratic work: 100 times the labs takes about 100 times as long, not 10,000', () => {
  const big = Array.from({ length: 100 }, (_, k) => FAKE_IDS.map((id) => `${id.slice(0, 40)}-${k}`)).flat()
  const info = Object.fromEntries(big.map((id, i) => [id, FAKE_INFO[FAKE_IDS[i % 100]]]))
  const run = (ids) => {
    const r = resolveKit({ name: 'K', labs: ids.slice(0, ids.length / 2), suggested: ids.slice(0, ids.length / 4) }, ids)
    filterLabs(r.more, info, { text: 'scanning', nothingToInstall: true })
  }
  const time = (ids, reps) => {
    const t = process.hrtime.bigint()
    for (let i = 0; i < reps; i++) run(ids)
    return Number(process.hrtime.bigint() - t) / reps
  }
  time(big, 3) // warm up
  const small = Math.min(...[0, 1, 2].map(() => time(big.slice(0, 100), 200)))
  const large = Math.min(...[0, 1, 2].map(() => time(big, 3)))
  // linear is ~100x; quadratic would be ~10,000x. A wide margin for timer noise.
  assert.ok(large / small < 1500, `ratio ${(large / small).toFixed(0)}`)
  // and 100 labs is quick: decode, match and filter a full Kit 1,000 times
  const t0 = Date.now()
  const tok = encodeKit({ name: 'K', labs: [...FAKE_IDS], suggested: FAKE_IDS.slice(0, 50) })
  for (let i = 0; i < 1000; i++) filterLabs(resolveKit(decodeKit(tok).kit, FAKE_IDS).more, FAKE_INFO, { text: 'dns' })
  assert.ok(Date.now() - t0 < 5000, `${Date.now() - t0} ms`)
})

// ---------------------------------------------------------------- without a Kit link, nothing changes

const usual = () => ({ answers: { ...DEFAULT_ANSWERS, labs: labsForGoal(DEFAULT_ANSWERS.goal) }, labsTouched: false, kit: null })
const siteBytes = (answers) => Buffer.from(zipFiles(buildSite(answers, { siteId: 'same-site', now: 1765000000, kitUrl: WIZARD }).files, 'site'))

test('no Kit link, or one that can\'t be read: the wizard starts exactly as before, and builds the same bytes', () => {
  const before = siteBytes(usual().answers)
  const hashes = ['', '#', '#main', '#s3', '#kit=', '#kit=!!!', '#kit=e30', `#kit=${token({ v: 2, n: 'K', l: ['log-reading'], s: [] })}`, `#kit=${token({ v: 1, n: 'K', l: ['log-reading'], s: [], x: 1 })}`, `#kit=${'A'.repeat(KIT_TOKEN_MAX + 10)}`]
  for (const h of hashes) {
    const s = wizardStart(h)
    const { unreadable, ...rest } = s
    assert.deepEqual(rest, usual(), h.slice(0, 40))
    assert.equal(Boolean(unreadable), h.startsWith('#kit='), h.slice(0, 40))
    assert.ok(siteBytes(s.answers).equals(before), `site bytes differ for ${h.slice(0, 40)}`)
  }
  fc.assert(fc.property(fc.string({ unit: 'binary', maxLength: 200 }), (junk) => {
    const s = wizardStart(`#kit=${junk}`)
    if (!s.kit) assert.deepEqual(s.answers, usual().answers)
  }), fuzzConfig(4410))
})

test('a Kit link ticks its suggested labs, and builds what the same ticks build without it', () => {
  const kit = { name: 'Week 3', labs: ['suspicious-account', 'log-reading', 'tcp-handshake-wireshark', 'not-here'], suggested: ['log-reading', 'tcp-handshake-wireshark', 'not-here'] }
  const s = wizardStart(`#kit=${encodeKit(kit)}`)
  assert.deepEqual(s.answers.labs, ['log-reading', 'tcp-handshake-wireshark'])
  assert.equal(s.labsTouched, true)
  assert.deepEqual(s.kit.labs, ['suspicious-account', 'log-reading', 'tcp-handshake-wireshark'])
  assert.deepEqual(s.kit.missing, ['not-here'])
  assert.equal(s.kit.name, 'Week 3')
  // the site is the one those labs give: the Kit's name and link are not in it
  assert.ok(siteBytes(s.answers).equals(siteBytes({ ...DEFAULT_ANSWERS, labs: ['log-reading', 'tcp-handshake-wireshark'] })))
  const { files } = buildSite(s.answers, { siteId: 'x', now: 1, kitUrl: WIZARD })
  for (const [name, body] of Object.entries(files)) {
    if (typeof body !== 'string') continue
    assert.ok(!body.includes('Week 3') && !body.includes('#kit='), name)
  }
})

test('the Kit page is built and served, and linked from the home page', () => {
  assert.match(fs.readFileSync(path.join(root, 'scripts/build-pages.mjs'), 'utf8'), /'kit-maker'/)
  assert.match(fs.readFileSync(path.join(root, 'index.html'), 'utf8'), /<a href="kit-maker\/">Make a Kit<\/a>/)
  const page = fs.readFileSync(path.join(root, 'kit-maker/index.html'), 'utf8')
  assert.ok(!/<form[^>]*action=/.test(page))
  assert.match(page, /id="copied"[^>]*role="status"/)
  assert.match(page, /id="copy"[^>]*>Copy link</)
})

// ---------------------------------------------------------------- review fixes

test('a name with hidden, overlay or stacked characters, or no letter or digit, is refused', () => {
  const k = (name) => ({ name, labs: ['log-reading'], suggested: [] })
  for (const name of ['a\u00adb', 'tag\u{E0041}', 'private\uE000', 'unassigned\u0378', 'filler\u3164', '\u115fx', 'x\u1160', 'x\uffa0', 'cgj\u034fx', 'mvs\u180ex', 'anchor\ufff9x', 'x\ufffb', 'e\u0301\u0301\u0301', '...', '— —', '!!!']) {
    assert.ok(kitProblems(k(name)).length, JSON.stringify(name))
  }
  for (const name of ['Week 3', 'Semaine été', 'e\u0301\u0301 ok', 'Неделя 3', '第三周', 'Logs & Linux (2)']) assert.deepEqual(kitProblems(k(name)), [], name)
  assert.match(kitProblems(k('x'.repeat(81)))[0], /too long \(keep it to 80 characters\)/)
})

test('a name can\'t claim to be checked or approved', () => {
  const k = (name) => ({ name, labs: ['log-reading'], suggested: [] })
  for (const name of ['HAX labs', 'Week 3 (hax)', 'Certified course', 'Approved by the dept', 'Verified', 'Official Kit', 'Endorsed', 'Trusted labs', '✓ Week 3', 'Week ✔', '☑ labs', '🛡 Secure', '✅ Done']) {
    const p = kitProblems(k(name))
    assert.ok(p.length && /can't claim to be checked or approved/.test(p.join(' ')), name)
    assert.equal(decodeKit(token({ v: 1, n: name, l: ['log-reading'], s: [] })).kit, null, name)
  }
  assert.deepEqual(kitProblems(k('Hackers welcome')), [])
})

test('the skipped-labs note names at most five ids, and never one that claims approval', () => {
  assert.equal(missingNote([]), '')
  assert.equal(missingNote(['gone']), '1 lab in this Kit is not in this library, so it was skipped: gone.')
  const many = Array.from({ length: 8 }, (_, i) => `gone-${i}`)
  assert.equal(missingNote(many), '8 labs in this Kit are not in this library, so they were skipped: gone-0, gone-1, gone-2, gone-3, gone-4, and 3 more.')
  assert.equal(missingNote(['hax-approved', 'gone']), '2 labs in this Kit are not in this library, so they were skipped: gone, and 1 more.')
  assert.equal(missingNote(['verified-by-hax']), '1 lab in this Kit is not in this library, so it was skipped.')
  assert.match(missingNote(['x'], 'left out'), /it was left out: x\./)
})

test('only canonical JSON is read: whole numbers, JSON.stringify\'s spelling, fields in order', () => {
  const good = { v: 1, n: 'Kit', l: ['log-reading', 'dispatch-bin'], s: [1] }
  assert.ok(decodeKit(token(good)).kit)
  for (const text of [
    '{"v":1.0,"n":"Kit","l":["log-reading","dispatch-bin"],"s":[1]}',
    '{"v":1,"n":"Kit","l":["log-reading","dispatch-bin"],"s":[1e0]}',
    '{"v":1,"n":"Kit","l":["log-reading","dispatch-bin"],"s":[1.0]}',
    '{"n":"Kit","v":1,"l":["log-reading","dispatch-bin"],"s":[1]}',
    '{"v":1, "n":"Kit","l":["log-reading","dispatch-bin"],"s":[1]}',
    '{"v":1,"n":"\\u004bit","l":["log-reading","dispatch-bin"],"s":[1]}',
    '{"v":1,"n":"Kit","l":["log-reading","dispatch-bin"],"s":[1]}\n',
  ]) assert.equal(decodeKit(b64url(text)).kit, null, text)
})

test('with a Kit, an empty choice stops before building; without one, nothing changes', () => {
  const s = wizardStart(`#kit=${encodeKit({ name: 'K', labs: ['log-reading', 'dispatch-bin'], suggested: [] })}`)
  assert.deepEqual(s.answers.labs, [])
  assert.match(kitChoiceProblem(s.kit, s.answers), /Pick at least one lab/)
  assert.equal(kitChoiceProblem(s.kit, { ...s.answers, labs: ['log-reading'] }), '')
  assert.equal(kitChoiceProblem(null, { labs: [] }), '')
  // why: plan() builds the goal's labs for an empty choice
  assert.ok(plan({ ...DEFAULT_ANSWERS, labs: [] }).labs.length > 0)
  // the wizard checks it before step 4, and its Next and step buttons go through go()
  const wizard = fs.readFileSync(path.join(root, 'wizard/app.js'), 'utf8')
  assert.match(wizard, /const empty = KIT && state\.step === TOTAL \? kitChoiceProblem\(KIT, state\.answers\) : ''/)
})

test('both pages reload when the address gains, changes or loses a Kit link', () => {
  for (const f of ['wizard/app.js', 'kit-maker/app.js']) {
    const code = fs.readFileSync(path.join(root, f), 'utf8')
    assert.match(code, /addEventListener\('hashchange'[\s\S]{0,200}startsWith\('#kit='\) \|\| location\.hash\.startsWith\('#kit='\)\) location\.reload\(\)/, f)
  }
  assert.match(fs.readFileSync(path.join(root, 'kit-maker/app.js'), 'utf8'), /moved to \$\{kit\.labs\.indexOf\(id\) \+ 1\} of \$\{kit\.labs\.length\}/)
})
