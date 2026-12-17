// Property tests for untrusted input in labs/shared (PRAW 4e5b2533,
// "Property Tests For Untrusted Input"): a loaded progress file, the AI's
// reply, the tool's evidence and catalog labs. Each states what must always
// hold. Fixed seed so CI is repeatable; set FUZZ_SEED / FUZZ_RUNS to hunt.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fc from 'fast-check'
import { CATALOG } from '../src/data/catalog.js'
import * as progress from '../labs/shared/progress.js'
import { STATUSES, commandsOf, evidenceText, goalsOf, parseAssessment } from '../labs/shared/assess.js'
import { validateCatalog } from '../labs/shared/catalog-validate.js'

const fuzzConfig = (seed) => ({ seed: Number(process.env.FUZZ_SEED || seed), numRuns: Number(process.env.FUZZ_RUNS || 100) })
const KNOWN = { builtinPages: ['dispatch-bin'], datasets: ['suspicious-account'] }

// JSON text with chosen keys, so "__proto__" arrives as an own key the way
// JSON.parse makes it (a JS object literal would set the prototype instead).
const obj = (pairs) => `{${pairs.map(([k, v]) => `${JSON.stringify(k)}:${v}`).join(',')}}`
const nasty = fc.constantFrom('__proto__', 'constructor', 'prototype', 'toString', 'hasOwnProperty', 'valueOf')
const json = fc.jsonValue().map((v) => JSON.stringify(v))
const key = (ok) => fc.oneof(nasty, ok, fc.string({ maxLength: 70 }))
const status = fc.oneof(fc.constantFrom('met', 'partly', 'not_yet', 'toString', '__proto__', 'constructor'), fc.string()).map((s) => JSON.stringify(s))
const goalJson = fc.tuple(status, json, json, json).map(([s, at, how, note]) => obj([['status', s], ['at', at], ['how', how], ['note', note]]))
const goalsJson = fc.array(fc.tuple(key(fc.constantFrom('a_goal', 'b_goal')), fc.oneof(goalJson, json)), { maxLength: 6 }).map(obj)
const labJson = fc.tuple(goalsJson, json, json, json, json).map(([goals, kind, score, checks, at]) => obj([['goals', goals], ['kind', kind], ['score', score], ['checks', checks], ['updated', at], ['title', '"t"']]))
const labsJson = fc.array(fc.tuple(key(fc.constantFrom('log-reading', 'ok-lab')), fc.oneof(labJson, json)), { maxLength: 5 }).map(obj)
const fileText = fc.oneof(
  fc.tuple(fc.constantFrom('1', '2', '"1"', 'null'), labsJson).map(([version, labs]) => obj([['version', version], ['labs', labs]])),
  json,
  fc.string(),
)

function assertCleanRecord(r) {
  assert.equal(r.version, 1)
  assert.equal(Object.getPrototypeOf(r.labs), Object.prototype)
  for (const [id, lab] of Object.entries(r.labs)) {
    assert.match(id, /^[a-z0-9-]{1,64}$/)
    assert.ok(Number.isInteger(lab.score) && lab.score >= 0 && lab.score <= 100)
    assert.equal(Object.getPrototypeOf(lab.goals), Object.prototype, 'a goal id cannot replace the goals prototype')
    for (const [gid, g] of Object.entries(lab.goals)) {
      assert.match(gid, /^[a-z0-9_-]{1,64}$/)
      assert.ok(STATUSES.includes(g.status), `status ${String(g.status)}`)
      assert.ok(g.note.length <= 300)
    }
  }
}

test('a loaded progress file never throws (except bad JSON), never pollutes, and comes back clean', () => {
  fc.assert(fc.property(fileText, (text) => {
    let r
    try {
      r = progress.fromFile(text)
    } catch (e) {
      assert.ok(e instanceof SyntaxError, `only bad JSON may throw, got ${e}`)
      return
    }
    assert.equal(Object.prototype.status, undefined, 'Object.prototype is untouched')
    assertCleanRecord(r)
    // stable: cleaning a clean record changes nothing, and it survives its own file
    assert.deepEqual(progress.normalize(JSON.parse(JSON.stringify(r))), r)
    assert.deepEqual(progress.fromFile(progress.toFile(r)), r)
    // merging into it keeps it clean
    assertCleanRecord(progress.merge(r, progress.fromFile(progress.toFile(r))))
  }), fuzzConfig(20261204))
})

const skill = () => structuredClone(CATALOG.find((l) => l.kind === 'skill'))
const reply = fc.oneof(
  fc.string(),
  fc.constantFrom('null', '5', '"x"', '[]', '{}', '{"goals":null}', '{"goals":[null,1,"x"]}', '```json\n{"goals":[]}\n```', '{', '}{'),
  fc.array(fc.record({ id: fc.oneof(fc.constantFrom(...goalsOf(skill()).map((g) => g.id), '__proto__'), fc.string()), status: fc.oneof(fc.constantFrom(...STATUSES), fc.string(), fc.anything()), evidence: fc.oneof(fc.string(), fc.anything()), feedback: fc.oneof(fc.string({ maxLength: 1000 }), fc.anything()) }, { requiredKeys: [] }))
    .map((goals) => JSON.stringify({ goals })),
)

test('any AI reply gives every pending goal a known status, and "met" only with a real quote', () => {
  const lab = skill()
  const pending = goalsOf(lab)
  fc.assert(fc.property(reply, fc.string(), (text, notes) => {
    const ev = { notes }
    const out = parseAssessment(text, pending, ev)
    assert.deepEqual(Object.keys(out).sort(), pending.map((g) => g.id).sort())
    const all = evidenceText(ev).toLowerCase().replace(/\s+/g, ' ')
    for (const r of Object.values(out)) {
      assert.ok(STATUSES.includes(r.status))
      assert.equal(r.how, 'ai')
      assert.equal(typeof r.note, 'string')
      assert.ok(r.note.length <= 400)
    }
    for (const [id, r] of Object.entries(out)) {
      if (r.status !== 'met') continue
      let quote = ''
      try { quote = JSON.parse(text).goals.find((g) => g && g.id === id).evidence } catch { quote = '' }
      assert.ok(String(quote).trim(), 'a met goal has a quote')
      assert.ok(all.includes(String(quote).toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 300)), 'and the quote is in the evidence')
    }
  }), fuzzConfig(20261205))
})

const chars = fc.constantFrom('a', 'b', ' ', '#', '$', '@', ':', '~', '/', '[', ']', '\b', '\r', '\n', '\u001b[0m', '\u001b[?2004h', 'bash-5.2# ', 'root@host:~# ', '[a b]$ ')
const transcript = fc.array(chars, { maxLength: 200 }).map((a) => a.join(''))
const commands = fc.oneof(fc.constant(undefined), fc.array(fc.oneof(fc.record({ command: fc.anything() }), fc.string(), fc.constant(null), fc.anything()), { maxLength: 5 }), fc.anything())
const evidence = fc.oneof(
  fc.record({ transcript: fc.oneof(transcript, fc.anything()), commands, chat: fc.anything(), searches: fc.anything(), audit: fc.anything(), answers: fc.anything(), finals: fc.anything(), notes: fc.anything() }, { requiredKeys: [] }),
  fc.anything(),
)

test('the tool\'s evidence, whatever its shape, never breaks reading commands or evidence', () => {
  fc.assert(fc.property(evidence, (ev) => {
    const cs = commandsOf(ev)
    assert.ok(Array.isArray(cs))
    for (const c of cs) {
      assert.equal(typeof c, 'string')
      assert.ok(c.length > 0)
    }
    assert.equal(typeof evidenceText(ev), 'string')
  }), fuzzConfig(20261206))
})

test('commands read from a transcript are single, trimmed lines', () => {
  fc.assert(fc.property(transcript, (t) => {
    for (const c of commandsOf({ transcript: t })) {
      assert.ok(!/[\n\r]/.test(c))
      assert.equal(c, c.trim())
    }
  }), fuzzConfig(20261207))
})

// a real lab with one field replaced by anything, or anything at all
const mutated = fc.oneof(
  fc.tuple(fc.constantFrom(...CATALOG.map((l) => l.id)), fc.constantFrom('id', 'kind', 'tool', 'pages', 'goals', 'milestones', 'hints', 'builds_on', 'final_questions', 'indicators', 'minutes', 'ai_part'), fc.anything())
    .map(([id, k, v]) => ({ ...structuredClone(CATALOG.find((l) => l.id === id)), [k]: v })),
  fc.tuple(fc.constantFrom(...CATALOG.filter((l) => l.goals).map((l) => l.id)), fc.nat(5), fc.anything())
    .map(([id, i, v]) => { const l = structuredClone(CATALOG.find((x) => x.id === id)); l.goals[i % l.goals.length] = v; return l }),
  fc.anything(),
)

test('the catalog validator reports problems; it never throws', async () => {
  await fc.assert(fc.asyncProperty(fc.array(mutated, { maxLength: 4 }), async (labs) => {
    const problems = await validateCatalog(labs, KNOWN)
    assert.ok(Array.isArray(problems))
    for (const p of problems) assert.equal(typeof p.problem, 'string')
  }), fuzzConfig(20261208))
})

// Counterexamples the properties above found (seeds 20261204, 20261206,
// 20261208), pinned so the fixed-seed run always guards them.
test('found by fuzzing: inherited names, null replies and odd evidence shapes', async () => {
  const r = progress.fromFile('{"version":1,"labs":{"log-reading":{"goals":{"a_goal":{"status":"constructor"},"__proto__":{"status":"met"},"b_goal":{"status":"met"}}}}}')
  assert.deepEqual(Object.keys(r.labs['log-reading'].goals), ['b_goal'])
  assert.equal(Object.getPrototypeOf(r.labs['log-reading'].goals), Object.prototype)
  const pending = goalsOf(skill())
  for (const t of ['null', '5', '"x"']) assert.equal(Object.values(parseAssessment(t, pending, {}))[0].status, 'not_yet')
  for (const ev of [null, { audit: {} }, { commands: 'ls' }, { commands: [null, { command: 'id' }] }, { chat: [null] }]) assert.equal(typeof evidenceText(ev), 'string')
  assert.deepEqual(commandsOf({ commands: [null, { command: 'id' }, 'ls'] }), ['id', 'ls'])
  const base = structuredClone(CATALOG.find((l) => l.id === 'crypto-basics'))
  for (const patch of [{ goals: 5 }, { goals: [null] }, { hints: 5 }, { hints: [null] }, { builds_on: 5 }]) {
    assert.ok((await validateCatalog([{ ...base, ...patch }], KNOWN)).length > 0, JSON.stringify(patch))
  }
  assert.ok((await validateCatalog([null], KNOWN)).length > 0)
})
