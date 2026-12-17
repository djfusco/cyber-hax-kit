// Property tests for the hax-lab protocol (PRAW 4e5b2533, "Property Tests
// For Untrusted Input"). Random and hostile messages are thrown at both sides:
// wrong origins and windows, prototype-pollution keys, huge strings, deep
// nesting, wrong types. What must always hold:
// - parseMessage never throws, and returns null or a clean message: only the
//   type's fields, the right types, within LIMITS, no control characters;
// - Object.prototype is never touched;
// - nothing is ever posted to "*", and each side posts only to the other's origin;
// - a side's callbacks only ever see clean values.
// Fixed seeds so CI is repeatable; set FUZZ_SEED / FUZZ_RUNS to hunt.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fc from 'fast-check'
import { LIMITS, RESULTS, THEMES, cleanEvidence, connectLab, createLab, parseMessage } from '../labs/shared/hax-lab.js'
import { canonicalJson, labTags, parseApproved, parseLabRef, pickLab, validateSupplier } from '../labs/shared/lab-supplier.js'
import { flush, makePair } from './_hax-lab-fakes.js'

const fuzzConfig = (seed) => ({ seed: Number(process.env.FUZZ_SEED || seed), numRuns: Number(process.env.FUZZ_RUNS || 100) })
const HOST = 'https://site.example.edu'
const LAB = 'https://labs.example.edu'
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060\u2066-\u2069\ufeff]/

const FIELDS = {
  lab: { ready: ['goals'], resize: ['height'], outcome: ['goal', 'result', 'evidence'], evidence: ['request', 'commands', 'queries', 'notes', 'cut'] },
  host: { context: ['theme', 'locale', 'learner'], 'request-evidence': ['request'] },
}

// hostile building blocks
const nasty = fc.constantFrom('__proto__', 'constructor', 'prototype', 'toString', 'hasOwnProperty', 'valueOf', 'aiSettings', 'openrouterKey', 'origin', 'source')
const bigString = fc.oneof(
  fc.string({ maxLength: 50 }),
  fc.string({ unit: 'binary', maxLength: 50 }),
  fc.nat(200000).map((n) => 'A'.repeat(n)),
  fc.constantFrom('\u0000\u0007\u001b[31m', '\u202eevil', '<img src=x onerror=alert(1)>', '\r\n\r\n', '\ud800', '😀'.repeat(5000),
    '\u200e\u200f\u061c', '\u200b\u200c\u200d\u2060\ufeff', '\u2028\u2029', `${'a'.repeat(199)}😀`, `${'b'.repeat(1999)}😀`),
  // hidden characters mixed into ordinary text
  fc.array(fc.constantFrom('a', ' ', '😀', '\u200e', '\u200f', '\u061c', '\u200b', '\u200d', '\u2060', '\ufeff', '\u2028', '\u2029', '\u202e', '\u2066', '\u0000'), { maxLength: 300 }).map((a) => a.join('')),
)
const deep = fc.letrec((tie) => ({ node: fc.oneof({ depthSize: 'small' }, fc.anything(), fc.array(tie('node'), { maxLength: 3 }), fc.dictionary(fc.oneof(nasty, fc.string()), tie('node'), { maxKeys: 3 })) })).node
const value = fc.oneof(bigString, fc.anything(), deep, fc.double(), fc.constantFrom(NaN, Infinity, -1, 1e12, null, undefined, true))
const goalLike = fc.oneof(fc.record({ id: fc.oneof(fc.constantFrom('find_file', 'a', '__proto__', '../x', ''), bigString), label: value }, { requiredKeys: [] }), value)
const typeName = fc.oneof(fc.constantFrom('ready', 'resize', 'outcome', 'evidence', 'context', 'request-evidence', 'request-ai', 'ai', '__proto__', 'constructor', 'READY'), fc.string())
const fieldsFor = fc.dictionary(fc.oneof(nasty, fc.constantFrom('goals', 'height', 'goal', 'result', 'evidence', 'commands', 'queries', 'notes', 'theme', 'locale', 'learner', 'cut', 'request'), fc.string()), fc.oneof(
  value,
  fc.array(goalLike, { maxLength: 60 }),
  fc.array(bigString, { maxLength: 300 }),
  fc.constantFrom(...RESULTS, ...THEMES, 'Met', 'passed', 'en-US', 'learner-1'),
), { maxKeys: 6 })
// a message as JSON text, so "__proto__" arrives as an own key the way structured clone keeps it
const message = fc.oneof(
  fc.tuple(fc.constantFrom('hax-lab', 'other', 'HAX-LAB'), fc.constantFrom(1, 2, '1', 0), typeName, fieldsFor).map(([protocol, version, type, f]) => JSON.parse(JSON.stringify({ ...f, protocol, version, type }).replace(/^\{/, '{"__proto__":{"polluted":true},'))),
  fc.tuple(typeName, fieldsFor).map(([type, f]) => ({ ...f, protocol: 'hax-lab', version: 1, type })),
  // mostly valid messages with one odd field, so the deeper checks run too
  fc.oneof(
    fc.constant({ type: 'ready', goals: [{ id: 'find_file', label: 'Find it' }] }),
    fc.record({ type: fc.constant('outcome'), goal: fc.constantFrom('find_file', 'other'), result: fc.constantFrom(...RESULTS, 'passed'), evidence: bigString }, { requiredKeys: ['type', 'goal', 'result'] }),
    fc.record({ type: fc.constant('evidence'), request: fc.constantFrom('abcdefgh12345678', 'short', 5), commands: fc.array(bigString, { maxLength: 250 }), queries: fc.array(bigString, { maxLength: 5 }), notes: bigString }, { requiredKeys: ['type'] }),
    fc.record({ type: fc.constant('resize'), height: fc.oneof(fc.double(), fc.nat()) }),
    fc.record({ type: fc.constant('request-evidence'), request: fc.constantFrom('abcdefgh12345678', 'x', '') }, { requiredKeys: ['type'] }),
    fc.record({ type: fc.constant('context'), theme: fc.constantFrom(...THEMES, 'x'), locale: fc.constantFrom('en', 'en-US', 'bad locale'), learner: bigString }, { requiredKeys: ['type'] }),
  ).chain((m) => fc.tuple(fc.constant(m), nasty, value).map(([msg, k, v]) => JSON.parse(JSON.stringify({ protocol: 'hax-lab', version: 1, ...msg, [k]: v }) ?? '{}'))),
  value,
)

function assertClean(msg, from) {
  if (msg === null) return
  assert.equal(msg.protocol, 'hax-lab')
  assert.equal(msg.version, 1)
  const allowed = FIELDS[from][msg.type]
  assert.ok(allowed, `type ${msg.type} from ${from}`)
  for (const k of Object.keys(msg)) assert.ok(['protocol', 'version', 'type', ...allowed].includes(k), `field ${k} on ${msg.type}`)
  assert.equal(Object.getPrototypeOf(msg), Object.prototype)
  const txt = (s, max) => { assert.equal(typeof s, 'string'); assert.ok(s.length <= max, `${s.length} > ${max}`); assert.ok(!CONTROL.test(s), 'no control characters') }
  if (msg.type === 'ready' && msg.goals) {
    assert.ok(msg.goals.length <= LIMITS.goals)
    for (const g of msg.goals) { assert.deepEqual(Object.keys(g), ['id', 'label']); txt(g.id, LIMITS.goalId); txt(g.label, LIMITS.goalLabel) }
  }
  if (msg.type === 'resize') assert.ok(Number.isInteger(msg.height) && msg.height >= 0 && msg.height <= LIMITS.height)
  if (msg.type === 'outcome') {
    assert.ok(RESULTS.includes(msg.result))
    txt(msg.goal, LIMITS.goalId)
    if ('evidence' in msg) txt(msg.evidence, LIMITS.outcomeEvidence)
  }
  if (msg.type === 'evidence' || msg.type === 'request-evidence') assert.match(msg.request, /^[A-Za-z0-9_-]{8,64}$/)
  if (msg.type === 'evidence') {
    assert.ok(msg.commands.length <= LIMITS.items && msg.queries.length <= LIMITS.items)
    for (const c of [...msg.commands, ...msg.queries]) txt(c, LIMITS.item)
    txt(msg.notes, LIMITS.notes)
    const total = msg.notes.length + [...msg.commands, ...msg.queries].reduce((s, x) => s + x.length, 0)
    assert.ok(total <= LIMITS.evidence)
    assert.ok(Number.isInteger(msg.cut) && msg.cut >= 0)
  }
  if (msg.type === 'context') {
    if ('theme' in msg) assert.ok(THEMES.includes(msg.theme))
    if ('locale' in msg) txt(msg.locale, LIMITS.locale)
    if ('learner' in msg) txt(msg.learner, LIMITS.learner)
  }
}

test('parseMessage never throws, never pollutes, and returns null or a clean message', () => {
  fc.assert(fc.property(message, fc.constantFrom('lab', 'host'), (data, from) => {
    const msg = parseMessage(data, from)
    assertClean(msg, from)
    assert.equal({}.polluted, undefined)
    assert.equal(Object.prototype.polluted, undefined)
  }), fuzzConfig(20261208))
})

test('cleanEvidence (lenient) always fits the caps, whatever the lab hands it', () => {
  fc.assert(fc.property(fc.oneof(fieldsFor, value), (raw) => {
    const e = cleanEvidence(raw, { strict: false })
    assertClean({ protocol: 'hax-lab', version: 1, type: 'evidence', request: 'abcdefgh', ...e }, 'lab')
  }), fuzzConfig(20261209))
})

// the sender of an event: the real other window, a stranger, or nothing
const sourceKind = fc.constantFrom('real', 'stranger', 'none')
const originKind = fc.oneof(fc.constantFrom('real', 'https://evil.example', 'null', '*', HOST, LAB), fc.string())
const event = fc.tuple(message, originKind, sourceKind)

test('a connected host, hit by hostile events, posts only to the lab and reports only clean values', async () => {
  await fc.assert(fc.asyncProperty(fc.array(event, { maxLength: 12 }), async (events) => {
    const p = makePair()
    const seen = []
    const host = connectLab(p.iframe, {
      labOrigin: LAB, win: p.host, context: { theme: 'dark' },
      onOutcome: (o) => seen.push(['outcome', o]), onReady: (r) => seen.push(['ready', r]), onResize: (h) => seen.push(['resize', h]),
    })
    const asked = host.requestEvidence().then((ev) => seen.push(['evidence', ev]), () => {})
    for (const [data, o, src] of events) {
      p.host.dispatch({ data, origin: o === 'real' ? LAB : o, source: src === 'real' ? p.labRef : src === 'stranger' ? {} : null })
    }
    await flush()
    host.close()
    await asked
    for (const m of p.log) {
      assert.equal(m.target, LAB, 'the host posts only to the lab origin')
      assertClean(parseMessage(m.data, 'host'), 'host')
      assert.ok(parseMessage(m.data, 'host'), 'everything the host sends is a valid host message')
    }
    for (const [kind, v] of seen) {
      if (kind === 'outcome') { assert.ok(RESULTS.includes(v.result)); assert.equal(typeof v.goal, 'string') }
      if (kind === 'resize') assert.ok(Number.isInteger(v) && v >= 0 && v <= LIMITS.height)
      if (kind === 'evidence') assertClean({ protocol: 'hax-lab', version: 1, type: 'evidence', request: 'abcdefgh', ...v }, 'lab')
    }
    // only events from the real frame on the real origin can count
    const real = events.filter(([d, o, s]) => (o === 'real' || o === LAB) && s === 'real' && parseMessage(d, 'lab'))
    if (!real.some(([d]) => parseMessage(d, 'lab').type === 'ready')) assert.equal(seen.length, 0)
  }), fuzzConfig(20261210))
})

test('a lab, hit by hostile events, posts only to its host and gives evidence only to it', async () => {
  await fc.assert(fc.asyncProperty(fc.array(event, { maxLength: 12 }), async (events) => {
    const p = makePair()
    const lab = createLab({ hostOrigin: HOST, win: p.lab, goals: [{ id: 'find_file', label: 'Find it' }], evidence: () => ({ notes: 'the work' }) })
    for (const [data, o, src] of events) {
      p.lab.dispatch({ data, origin: o === 'real' ? HOST : o, source: src === 'real' ? p.hostRef : src === 'stranger' ? {} : null })
    }
    await flush()
    lab.close()
    const asks = events.filter(([d, o, s]) => (o === 'real' || o === HOST) && s === 'real' && (parseMessage(d, 'host') || {}).type === 'request-evidence').length
    const sent = p.log.filter((m) => m.from === LAB)
    for (const m of sent) {
      assert.equal(m.target, HOST, 'the lab posts only to its host')
      assert.ok(parseMessage(m.data, 'lab'), 'everything the lab sends is a valid lab message')
    }
    assert.equal(sent.filter((m) => m.data.type === 'evidence').length, asks, 'evidence only answers a real request')
  }), fuzzConfig(20261211))
})

test('the supplier file validator never throws, and pickLab never picks from a file that failed', () => {
  const at = fc.oneof(fc.constantFrom(`${LAB}/.well-known/lab-supplier.json`, `${LAB}/.well-known/hax-lab.json`, 'http://127.0.0.1:5173/.well-known/lab-supplier.json', 'null', '*'), fc.string())
  const top = fc.dictionary(fc.constantFrom('labSupplier', 'haxLab', 'identity', 'default', 'labs', 'publisher', 'id', 'name', 'url', 'icon', 'versions', 'author', 'license', 'size', 'needs', 'protocol', 'goals', '__proto__'), value)
  fc.assert(fc.property(fc.oneof(fieldsFor, value, top), at, fc.oneof(fc.string(), fc.constantFrom('', 'labs.example.edu#a', 'a')), (m, where, ref) => {
    const r = validateSupplier(m, where)
    assert.equal(typeof r.ok, 'boolean')
    assert.ok(Array.isArray(r.errors) && Array.isArray(r.warnings))
    if (!r.ok) assert.deepEqual([r.labs, r.identity], [[], null])
    const p = pickLab(r, ref)
    assert.equal(typeof p.ok, 'boolean')
    if (!r.ok) assert.equal(p.ok, false)
    if (p.ok) assert.ok(r.labs.includes(p.lab))
    for (const l of r.labs) labTags(l, LAB)
    assert.equal(({}).polluted, undefined)
  }), fuzzConfig(20261212))
})

test('saved attributes: parseLabRef and parseApproved never throw, and keep only clean values', () => {
  fc.assert(fc.property(fc.oneof(fc.string(), fc.anything().map((v) => { try { return JSON.stringify(v) ?? '' } catch { return '' } }), value), (s) => {
    const ref = parseLabRef(s)
    if (ref) assert.ok(/^[a-z0-9-]+$/.test(ref.id) && (ref.machineName === '' || /^[a-z0-9.-]+$/.test(ref.machineName)))
    const a = parseApproved(s)
    if (a) {
      assert.ok(parseLabRef(a.lab) && parseLabRef(a.lab).machineName)
      assert.ok(a.sha256 === '' || /^[0-9a-f]{64}$/.test(a.sha256))
      assert.ok(a.needs === null || (typeof a.needs === 'object' && Object.keys(a.needs).every((k) => ['network', 'localAI', 'camera'].includes(k))))
      assert.deepEqual(Object.keys(a).sort(), ['lab', 'needs', 'protocol', 'sha256'])
    }
    assert.equal(({}).polluted, undefined)
  }), fuzzConfig(20261217))
})

test('canonical JSON: any JSON value, keys in any order, gives one string that parses back to it', () => {
  const json = fc.jsonValue().filter((v) => !JSON.stringify(v).includes('__proto__'))
  fc.assert(fc.property(json, (v) => {
    const c = canonicalJson(v)
    assert.deepEqual(JSON.parse(c), JSON.parse(JSON.stringify(v)))
    const shuffled = JSON.parse(JSON.stringify(v), function (k, x) { return x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).reverse()) : x })
    assert.equal(canonicalJson(shuffled), c)
  }), fuzzConfig(20261218))
})
