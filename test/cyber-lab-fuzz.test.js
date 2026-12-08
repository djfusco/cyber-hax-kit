// Property tests for <cyber-lab>'s untrusted input (PRAW 4e5b2533): hostile
// light DOM (pasted or imported markup), hostile evidence from the tool, a
// hostile AI reply, and a hostile learner record. What must always hold:
// - nothing throws;
// - goal ids are valid, unique and capped; text is plain and capped;
// - every status is met, partly or not_yet, and every note is a short string;
// - Object.prototype is never touched;
// - every outcome statement still conforms to xAPI 1.0.3.
// Fixed seeds so CI is repeatable; set FUZZ_SEED / FUZZ_RUNS to hunt.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fc from 'fast-check'
import { GOAL_ID, LAB_ID, LIMITS, goalIdOk, readLab } from '../elements/cyber-lab/lib/model.js'
import { QUOTE_MIN, checkLab, toolEvidence } from '../elements/cyber-lab/lib/check.js'
import { outcomeStatement, restoreResults } from '../elements/cyber-lab/lib/outcome.js'
import { cleanEvidence } from '../labs/shared/hax-lab.js'
import { redactPersonal } from '../labs/shared/assess.js'
import { validateStatement } from './xapi/xapi-conformance.mjs'
import { el } from './_dom-fakes.js'

globalThis.location = new URL('https://site.example.edu/course/page')

const fuzzConfig = (seed) => ({ seed: Number(process.env.FUZZ_SEED || seed), numRuns: Number(process.env.FUZZ_RUNS || 100) })
const STATUSES = ['met', 'partly', 'not_yet']
const CONTROL = new RegExp('[\\u0000-\\u0008\\u000b-\\u001f\\u007f-\\u009f\\u200b-\\u200f\\u2028-\\u202e\\u2060\\u2066-\\u2069\\ufeff]')
const ACTOR = { objectType: 'Agent', account: { homePage: 'https://site.example.edu/', name: 'd' } }

const nasty = fc.constantFrom('__proto__', 'constructor', 'prototype', 'toString', 'hasOwnProperty', 'find-file', 'a', 'A', '', ' ', '../x', 'a[,]b', 'x'.repeat(65))
const bigString = fc.oneof(fc.string({ maxLength: 40 }), fc.string({ unit: 'binary', maxLength: 40 }), fc.nat(30000).map((n) => 'A'.repeat(n)),
  fc.constantFrom('\u0000\u001b[31m', '\u202eevil', '<img src=x onerror=alert(1)>', '\r\n', '\ud800', '😀'.repeat(3000), '\u200b\u2028'))
const hex = fc.stringMatching(/^[0-9a-f]{64}$/)
const matchAttr = fc.oneof(bigString, fc.array(fc.oneof(hex.map((h) => `sha256:${h}`), bigString), { maxLength: 30 }).map((a) => a.join(' ')))
const attrs = fc.record({ 'goal-id': fc.oneof(nasty, bigString), match: matchAttr, 'match-lab': fc.oneof(fc.constant('linux-perms'), nasty, bigString), kind: fc.constantFrom('judgement', 'JUDGEMENT', 'answer', '', 'x'), prompt: bigString }, { requiredKeys: [] })
const goalEl = fc.tuple(attrs, bigString).map(([a, t]) => el('cyber-lab-goal', a, t))
const otherEl = fc.tuple(fc.constantFrom('p', 'div', 'h3', 'details', 'CYBER-LAB-GOAL', 'script', 'iframe'), fc.record({ slot: fc.constantFrom('title', 'hint', ''), 'goal-id': nasty }, { requiredKeys: [] }), bigString).map(([t, a, x]) => el(t, a, x))
const labEl = fc.tuple(fc.oneof(nasty, bigString, fc.constant('linux-perms')), fc.array(fc.oneof(goalEl, otherEl), { maxLength: 70 })).map(([id, kids]) => el('cyber-lab', { 'lab-id': id }, ...kids))

test('hostile light DOM: readLab never throws and returns clean goals', () => {
  fc.assert(fc.property(labEl, (node) => {
    const lab = readLab(node)
    assert.ok(lab.id === '' || LAB_ID.test(lab.id))
    assert.ok(lab.goals.length <= LIMITS.goals)
    assert.equal(new Set(lab.goals.map((g) => g.id)).size, lab.goals.length)
    for (const g of lab.goals) {
      assert.ok(GOAL_ID.test(g.id) && goalIdOk(g.id), g.id)
      assert.ok(['answer', 'judgement', 'none', 'stale'].includes(g.kind))
      if (g.kind === 'stale') assert.equal(g.hashes.length, 0)
      assert.ok(g.text.length <= LIMITS.goalText && !CONTROL.test(g.text))
      assert.ok(g.prompt.length <= LIMITS.prompt && !CONTROL.test(g.prompt))
      assert.ok(g.hashes.length <= LIMITS.hashes && g.hashes.every((h) => /^[0-9a-f]{64}$/.test(h)))
    }
    assert.ok(lab.title.length <= LIMITS.title)
    assert.equal(Object.prototype.polluted, undefined)
  }), fuzzConfig(1208))
})

// evidence as it arrives over the protocol: whatever the lab sent, cleaned by hax-lab.js
const rawEvidence = fc.record({ commands: fc.array(bigString, { maxLength: 30 }), queries: fc.array(bigString, { maxLength: 10 }), notes: bigString }, { requiredKeys: [] })
const aiReply = fc.oneof(bigString, fc.jsonValue().map((v) => JSON.stringify(v)),
  fc.array(fc.record({ id: nasty, status: fc.constantFrom('met', 'partly', 'not_yet', 'MET', '__proto__', 'toString'), evidence: bigString, feedback: fc.oneof(bigString, fc.integer()) }, { requiredKeys: [] }), { maxLength: 5 }).map((goals) => JSON.stringify({ goals })))

test('hostile evidence and AI replies: checkLab gives clean results and a conforming record', async () => {
  const baseLab = readLab(el('cyber-lab', { 'lab-id': 'linux-perms' },
    el('cyber-lab-goal', { 'goal-id': 'find-file', match: `sha256:${'a'.repeat(64)}` }, 'Find it.'),
    el('cyber-lab-goal', { 'goal-id': 'explain', kind: 'judgement' }, 'Explain.'),
    el('cyber-lab-goal', { 'goal-id': 'empty' }, 'Nothing.')))
  await fc.assert(fc.asyncProperty(rawEvidence, fc.dictionary(nasty, fc.oneof(bigString, fc.integer())), fc.option(aiReply), async (raw, answers, reply) => {
    const tool = cleanEvidence(raw, { strict: false })
    const answersObj = JSON.parse(JSON.stringify(answers))
    const r = await checkLab(baseLab, { tool, answers: answersObj, complete: reply === null ? null : async () => reply })
    assert.deepEqual(Object.keys(r.results).sort(), ['empty', 'explain', 'find-file'])
    for (const res of Object.values(r.results)) {
      assert.ok(STATUSES.includes(res.status))
      assert.equal(typeof res.note, 'string')
      assert.ok(res.note.length <= 300)
    }
    assert.ok(r.met >= 0 && r.met <= r.total)
    const st = outcomeStatement({ objectId: 'https://site.example.edu/p#cyber-lab-x', lab: baseLab, check: r })
    const v = validateStatement({ actor: ACTOR, ...st }, { haxExtensions: true })
    assert.ok(v.valid, v.errors.join('; '))
    assert.equal(Object.prototype.polluted, undefined)
  }), fuzzConfig(20261208))
})

test('hostile learner records: restoreResults keeps only known goals and real statuses', () => {
  const lab = readLab(el('cyber-lab', { 'lab-id': 'x' }, el('cyber-lab-goal', { 'goal-id': 'a', kind: 'judgement' }, 'a'), el('cyber-lab-goal', { 'goal-id': 'b', kind: 'judgement' }, 'b')))
  const record = fc.oneof(fc.anything(), fc.record({ response: fc.oneof(bigString, fc.array(fc.constantFrom('a', 'b', '__proto__', 'zz'), { maxLength: 5 }).map((x) => x.join('[,]'))), done: fc.anything() }, { requiredKeys: [] }))
  const local = fc.oneof(fc.anything(), fc.record({ goals: fc.dictionary(nasty, fc.record({ status: fc.constantFrom(...STATUSES, 'toString', '__proto__'), note: fc.anything(), how: fc.anything() }, { requiredKeys: [] })) }))
  fc.assert(fc.property(record, local, (rec, loc) => {
    const r = restoreResults(lab, { record: rec, local: JSON.parse(JSON.stringify(loc ?? null)) })
    for (const [id, res] of Object.entries(r.results)) {
      assert.ok(['a', 'b'].includes(id))
      assert.ok(STATUSES.includes(res.status))
      assert.equal(typeof res.note, 'string')
    }
    assert.equal(typeof r.done, 'boolean')
    assert.equal(Object.prototype.polluted, undefined)
  }), fuzzConfig(812))
})

test('property: an AI "met" counts only with a quote of 12+ characters and 3+ words from one item the tool sent', async () => {
  const lab = readLab(el('cyber-lab', { 'lab-id': 'g' },
    el('cyber-lab-goal', { 'goal-id': 'typed', match: `sha256:${'b'.repeat(64)}` }, 'Type.'),
    el('cyber-lab-goal', { 'goal-id': 'a', kind: 'judgement' }, 'Explain.')))
  const squash = (x) => String(x).toLowerCase().replace(/\s+/g, ' ').trim()
  await fc.assert(fc.asyncProperty(rawEvidence, bigString, bigString, async (raw, quote, typed) => {
    const tool = cleanEvidence(raw, { strict: false })
    let sent = ''
    const r = await checkLab(lab, { tool, answers: { typed }, complete: async (m) => { sent = JSON.stringify(m); return JSON.stringify({ goals: [{ id: 'a', status: 'met', evidence: quote }] }) } })
    const q = squash(quote).slice(0, 300).replace(/^(?:\$ |search: )/, '')
    const ev = toolEvidence(tool)
    const inOne = [...ev.commands, ...ev.searches.map((x) => x.query), ev.notes].some((i) => i && (squash(i).includes(q) || squash(redactPersonal(i).text).includes(q)))
    const long = q.length >= QUOTE_MIN.chars && q.split(' ').length >= QUOTE_MIN.words
    if (r.results.a.status === 'met') assert.ok(long && inOne, `met without a real quote: ${JSON.stringify(quote)}`)
    if (typed.length >= 8 && !JSON.stringify(tool).includes(typed.slice(0, 8))) assert.ok(!sent.includes(JSON.stringify(typed).slice(1, -1)), 'a typed answer is never sent')
  }), fuzzConfig(2112))
})
