// Lab updates (phase 5): the version in runner addresses, earlier versions
// kept, the rules check:lab enforces, and progress carried over.
// Property tests follow PRAW 4e5b2533 (untrusted input, fixed seeds): set
// FUZZ_SEED and FUZZ_RUNS to hunt further. Seeds 5501-5513.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import fc from 'fast-check'
import yaml from 'js-yaml'
import * as versions from '../labs/shared/lab-versions.js'
import { readRunnerAddress, runnerAddress, VERSION_PARAM } from '../labs/shared/runner-address.js'
import * as progress from '../labs/shared/progress.js'
import { goalsHash, lockEntry, lockIsBehind, readLock, readVersions, releasedProblems, versionProblems } from '../tools/lab-tools/lab-versions.js'
import { labPages } from '../src/lab-text.js'
import { execFileSync, spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import { checkLab } from '../tools/lab-tools/check-lab.js'
import { pageToText } from '../src/page-text.js'
import { CATALOG } from '../src/data/catalog.js'
import { LAB_VERSIONS } from '../src/data/lab-versions.js'
import { buildSite } from '../src/build-site.js'
import { LAB_IDS, labSlug } from '../src/kit.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const fuzzConfig = (seed) => ({ seed: Number(process.env.FUZZ_SEED || seed), numRuns: Number(process.env.FUZZ_RUNS || 200) })
const FIXTURE = path.join(root, 'test/fixtures/lab-update/catalog/skills/log-reading')
const readYaml = (f) => yaml.load(fs.readFileSync(f, 'utf8'), { schema: yaml.JSON_SCHEMA })
const V2 = readYaml(path.join(FIXTURE, 'lab.yaml'))
const V1 = readYaml(path.join(FIXTURE, 'versions/1.yaml'))
const ARCHIVE = { 'log-reading': { 1: V1 } }
const clone = (x) => JSON.parse(JSON.stringify(x))
const BASE = 'https://k.test/labs/runner/'

// ---------------------------------------------------------------- the address

test('the address: new pages carry version=v<n>; none, or a bad one, is version 1', () => {
  assert.equal(runnerAddress(BASE, 'log-reading', { version: 2 }), `${BASE}?lab=log-reading&version=v2&layout=shared`)
  assert.equal(readRunnerAddress('?lab=log-reading&version=v2&layout=shared').version, 2)
  // a site made before versions: exactly as it read before, plus version 1
  for (const old of ['?lab=crypto-basics', '?lab=suspicious-account&ai=openrouter', '?lab=crypto-basics&layout=shared', '']) {
    const a = readRunnerAddress(old)
    assert.equal(a.version, 1, old)
    const q = new URLSearchParams(old)
    assert.equal(a.lab, q.get('lab') || '')
    assert.equal(a.layout, q.get('layout') === 'shared' ? 'shared' : 'before')
  }
  // hostile values
  for (const bad of ['v0', 'v-1', '-1', '2', 'v01', 'v1e3', 'v1.5', 'v99999', 'v1001', 'V2', ' v2', 'v2 ', 'v２', 'v', '', 'NaN', 'v0x2', 'v2&version=v3']) {
    assert.equal(readRunnerAddress(`?lab=x&version=${encodeURIComponent(bad)}`).version, 1, bad)
  }
  // a repeated version is not a version
  assert.equal(readRunnerAddress('?lab=x&version=v2&version=v2').version, 1)
  assert.equal(readRunnerAddress('?lab=x&version=v2&version=v3').version, 1)
  assert.equal(readRunnerAddress('?lab=x&version=v1000').version, 1000)
  assert.throws(() => runnerAddress(BASE, 'x', { version: 0 }), RangeError)
  assert.throws(() => runnerAddress(BASE, 'x', { version: 1.5 }), RangeError)
  assert.equal(VERSION_PARAM, 'version')
})

test('the address, fuzzed: any query reads as a version from 1 to 1000, and every version round-trips', () => {
  fc.assert(fc.property(fc.string({ unit: 'binary', maxLength: 200 }), (s) => {
    const a = readRunnerAddress(s)
    assert.ok(Number.isInteger(a.version) && a.version >= 1 && a.version <= versions.VERSION_MAX)
  }), fuzzConfig(5501))
  fc.assert(fc.property(fc.array(fc.oneof(fc.string({ maxLength: 12 }), fc.integer().map((n) => `v${n}`)), { maxLength: 4 }), (values) => {
    const q = new URLSearchParams([['lab', 'x'], ...values.map((v) => [VERSION_PARAM, v])])
    const got = readRunnerAddress(`?${q}`).version
    const one = values.length === 1 && /^v[1-9][0-9]{0,3}$/.test(values[0]) && Number(values[0].slice(1)) <= 1000
    assert.equal(got, one ? Number(values[0].slice(1)) : 1)
  }), fuzzConfig(5502))
  fc.assert(fc.property(fc.integer({ min: 1, max: 1000 }), fc.constantFrom('', 'ollama', 'openrouter', 'none'), (n, ai) => {
    const a = readRunnerAddress(new URL(runnerAddress(BASE, 'log-reading', { version: n, ai })).search)
    assert.deepEqual(a, { lab: 'log-reading', ai, layout: 'shared', version: n })
  }), fuzzConfig(5503))
})

test('every site the wizard builds asks for each lab\'s own version', () => {
  const { files, siteJson } = buildSite({ labs: LAB_IDS, ai: 'ollama', memoryGb: 128 }, { siteId: 's', now: 1, kitUrl: 'https://k.test/' })
  const sources = siteJson.items.flatMap((i) => [...String(files[i.location] || '').matchAll(/<iframe-loader source="([^"]*labs\/runner\/[^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, '&')))
  assert.ok(sources.length >= LAB_IDS.length - 3)
  for (const src of sources) {
    const a = readRunnerAddress(new URL(src).search)
    assert.equal(a.version, CATALOG.find((l) => l.id === a.lab).version, src)
  }
})

// ---------------------------------------------------------------- definitions

test('definitions: the newest is the lab, earlier ones come from the archive, anything else is missing', () => {
  assert.equal(versions.definitionFor(V2, ARCHIVE, 2), V2)
  assert.equal(versions.definitionFor(V2, ARCHIVE, 1), V1)
  for (const n of [0, 3, -1, 1.5, NaN, '1']) assert.equal(versions.definitionFor(V2, ARCHIVE, n), null, String(n))
  // an archive entry that is not the same lab at that version is refused
  assert.equal(versions.definitionFor(V2, { 'log-reading': { 1: { ...V1, id: 'other' } } }, 1), null)
  assert.equal(versions.definitionFor(V2, { 'log-reading': { 1: { ...V1, version: 2 } } }, 1), null)
  assert.equal(versions.definitionFor(V2, { 'log-reading': Object.create({ 1: V1 }) }, 1), null, 'own keys only')
  assert.equal(versions.definitionFor(V2, {}, 1), null)
  // the real catalog: every lab is version 1 today, with nothing archived
  for (const lab of CATALOG) assert.equal(versions.definitionFor(lab, LAB_VERSIONS, lab.version), lab)
  assert.deepEqual(LAB_VERSIONS, {}, 'no real lab has an earlier version yet (the demo is a test fixture)')
})

test('definitions, fuzzed: a lookup never throws and returns only the lab or its own kept version', () => {
  fc.assert(fc.property(fc.anything(), fc.anything(), (archive, n) => {
    const d = versions.definitionFor(V2, archive, n)
    assert.ok(d === null || d === V2 || (d.id === V2.id && d.version === n))
  }), fuzzConfig(5504))
})

test('notes between versions, and what to run', () => {
  assert.deepEqual(versions.notesBetween(V2, 1, 2), [{ version: 2, note: V2.changes[2] }])
  assert.deepEqual(versions.notesBetween(V2, 2, 2), [])
  // the address is never moved back; Update moves it forward; Keep stops asking until a newer version
  assert.deepEqual(versions.decide(1, 2, {}), { run: 1, offer: true, tooNew: false, updated: false })
  assert.deepEqual(versions.decide(1, 2, { run: 2 }), { run: 2, offer: false, tooNew: false, updated: true })
  assert.deepEqual(versions.decide(1, 2, { keep: 2 }), { run: 1, offer: false, tooNew: false, updated: false })
  assert.deepEqual(versions.decide(1, 3, { keep: 2 }), { run: 1, offer: true, tooNew: false, updated: false }, 'asks again for a newer one')
  assert.deepEqual(versions.decide(1, 3, { run: 2 }), { run: 2, offer: true, tooNew: false, updated: true })
  assert.deepEqual(versions.decide(5, 2, {}), { run: 2, offer: false, tooNew: true, updated: false })
  assert.deepEqual(versions.decide(2, 2, { run: 1 }), { run: 2, offer: false, tooNew: false, updated: false }, 'a choice never moves an address back')
})

test('what to run, fuzzed: between the address and the newest, offered only when older, never offered after Keep', () => {
  const v = fc.integer({ min: -5, max: 1100 })
  fc.assert(fc.property(v, fc.integer({ min: 1, max: 1000 }), fc.record({ run: fc.option(v), keep: fc.option(v) }), (asked, newest, choice) => {
    const d = versions.decide(asked, newest, choice)
    assert.ok(d.run >= 1 && d.run <= newest)
    const a = Number.isInteger(asked) && asked >= 1 && asked <= 1000 ? asked : 1
    assert.ok(d.run >= Math.min(a, newest), 'never older than the address')
    assert.equal(d.offer, d.run < newest && !(Number.isInteger(choice.keep) && choice.keep >= newest && choice.keep <= 1000))
  }), fuzzConfig(5505))
})

// ---------------------------------------------------------------- goals and progress

test('the fixture: three goals kept, one changed (noted), one added', () => {
  const diff = versions.goalDiff(V1, V2, versions.notedChanges(V2, 1, 2))
  assert.deepEqual(diff, { kept: ['attacker_ip', 'first_host', 'new_account'], changed: ['exfil_destination'], added: ['signed_in_as'], removed: [] })
  // more accepted answers is not a change; one fewer is
  const g = V1.goals[0]
  assert.equal(versions.sameCheck(g, { ...g, answer_sha256: [...g.answer_sha256, 'f'.repeat(64)] }), true)
  assert.equal(versions.sameCheck(g, { ...g, answer_sha256: ['f'.repeat(64)] }), false)
  assert.equal(versions.sameCheck(g, { ...g, evidence: 'terminal' }), false)
})

const met = (at) => ({ status: 'met', at, how: 'answer', note: '' })
function v1Record() {
  let r = progress.empty()
  const check = { results: Object.fromEntries(V1.goals.map((g) => [g.id, { status: 'met', how: 'answer' }])), score: 100, complete: true }
  r = progress.recordCheck(r, V1, check, new Date('2026-12-01T10:00:00Z'))
  return progress.save(r, {})
}

test('Update: results for unchanged goals stay, changed ones are set aside (not lost), the lab is not complete until v2 is', () => {
  const before = v1Record()
  assert.equal(before.labs['log-reading'].version, undefined, 'a version 1 record is written as before')
  const r = versions.carryOver(before, V1, V2, versions.notedChanges(V2, 1, 2))
  assert.deepEqual(r.kept, ['attacker_ip', 'first_host', 'new_account'])
  assert.deepEqual(r.cleared, ['exfil_destination'])
  assert.deepEqual(r.added, ['signed_in_as'])
  const lab = progress.normalize(r.record).labs['log-reading']
  assert.equal(lab.version, 2)
  assert.deepEqual(Object.keys(lab.goals).sort(), ['attacker_ip', 'first_host', 'new_account'])
  assert.equal(lab.complete, false)
  assert.equal(lab.score, 60)
  assert.equal(lab.earlier.length, 1)
  assert.deepEqual(lab.earlier[0].goals.exfil_destination, before.labs['log-reading'].goals.exfil_destination)
  assert.equal(lab.earlier[0].complete, true)
  // it survives a download and a load (the file keeps it)
  assert.deepEqual(progress.fromFile(progress.toFile(r.record)), progress.normalize(r.record))
  // a check on v2 keeps the version and what was set aside
  const next = progress.recordCheck(r.record, V2, { results: { signed_in_as: { status: 'met', how: 'answer' } }, score: 80 }, new Date('2026-12-02T10:00:00Z'))
  assert.equal(next.labs['log-reading'].version, 2)
  assert.equal(next.labs['log-reading'].earlier.length, 1)
  // a <cyber-lab> page's check (its lab has no version) keeps the record's version
  const fromExercise = progress.recordCheck(next, { id: 'log-reading', kind: 'skill', title: 'Reading logs by eye', goals: [] }, { results: {} })
  assert.equal(fromExercise.labs['log-reading'].version, 2)
  // loading the same file twice keeps the set-aside results once
  assert.equal(progress.merge(next, next).labs['log-reading'].earlier.length, 1)
})

test('Keep my version: nothing about progress changes', () => {
  const before = v1Record()
  const keep = versions.carryOver(before, V1, V1)
  assert.deepEqual(progress.normalize(keep.record), before)
  assert.deepEqual(keep.cleared, [])
})

test('carry-over, fuzzed: no result is lost, and kept goals are untouched', () => {
  const status = fc.constantFrom('met', 'partly', 'not_yet')
  const ids = ['attacker_ip', 'first_host', 'new_account', 'exfil_destination', 'old_goal']
  fc.assert(fc.property(fc.dictionary(fc.constantFrom(...ids), status), fc.boolean(), (goals, complete) => {
    const rec = progress.normalize({ version: 1, labs: { 'log-reading': { goals: Object.fromEntries(Object.entries(goals).map(([k, s]) => [k, { ...met('2026-12-01T00:00:00.000Z'), status: s }])), complete } } })
    const r = versions.carryOver(rec, V1, V2, versions.notedChanges(V2, 1, 2))
    const lab = progress.normalize(r.record).labs['log-reading']
    const aside = lab.earlier ? lab.earlier.at(-1).goals : {}
    for (const [id, g] of Object.entries(rec.labs['log-reading'].goals)) {
      assert.deepEqual(lab.goals[id] || aside[id], g, id)
      if (r.kept.includes(id)) assert.deepEqual(lab.goals[id], g)
      else assert.equal(lab.goals[id], undefined)
    }
    assert.ok(!lab.complete)
  }), fuzzConfig(5506))
})

test('progress records: hostile version and earlier fields are cleaned, records from before read the same', () => {
  const old = { version: 1, labs: { 'log-reading': { kind: 'skill', title: 'Reading logs by eye', goals: { attacker_ip: met('2026-11-01T00:00:00.000Z') }, checks: 1 } } }
  const n = progress.normalize(old)
  assert.deepEqual(progress.normalize(JSON.parse(JSON.stringify(n))), n)
  for (const lab of Object.values(n.labs)) {
    assert.equal(lab.version, undefined)
    assert.equal(lab.earlier, undefined)
  }
  fc.assert(fc.property(fc.anything(), fc.anything(), (version, earlier) => {
    const r = progress.normalize({ version: 1, labs: { x: { goals: {}, version, earlier } } })
    const lab = r.labs.x
    assert.ok(lab.version === undefined || (Number.isInteger(lab.version) && lab.version > 1 && lab.version <= 1000))
    assert.ok(lab.earlier === undefined || (Array.isArray(lab.earlier) && lab.earlier.length <= versions.EARLIER_MAX))
    assert.equal(progress.versionOf(lab) >= 1, true)
  }), fuzzConfig(5507))
})

test('the choice store: its own key, hostile data dropped, blocked storage kept in the page', () => {
  const store = new Map()
  const win = { localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) } }
  assert.equal(versions.saveChoice('log-reading', { run: 2 }, win), true)
  assert.deepEqual(JSON.parse(store.get(versions.CHOICE_KEY)), { 'log-reading': { run: 2 } })
  assert.equal(versions.CHOICE_KEY, 'cyberkit.labversions.v1')
  assert.ok(!['cyberkit.progress.v1', 'cyberkit.cyberalfred.v1'].includes(versions.CHOICE_KEY))
  store.set(versions.CHOICE_KEY, JSON.stringify({ __proto__: { run: 2 }, 'Bad Id': { run: 2 }, ok: { run: 'v2', keep: 3 }, x: { run: -1 }, y: null }))
  assert.deepEqual({ ...versions.loadChoices(win) }, { ok: { keep: 3 } })
  store.set(versions.CHOICE_KEY, '{not json')
  assert.deepEqual({ ...versions.loadChoices(win) }, { 'log-reading': { run: 2 } }, 'broken storage: this page\'s last saved copy')
  const blocked = { get localStorage() { throw new Error('blocked') } }
  assert.equal(versions.saveChoice('log-reading', { keep: 2 }, blocked), false)
  assert.deepEqual(versions.loadChoices(blocked)['log-reading'], { keep: 2 })
  fc.assert(fc.property(fc.anything(), (raw) => {
    const c = versions.normalizeChoices(raw)
    for (const [id, v] of Object.entries(c)) {
      assert.match(id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      for (const k of Object.keys(v)) assert.ok(['run', 'keep'].includes(k) && Number.isInteger(v[k]))
    }
  }), fuzzConfig(5508))
})

// ---------------------------------------------------------------- the rules check:lab enforces

const kept1 = () => ({ archive: { 1: clone(V1) }, hashes: { 1: 'h1' } })
const released1 = () => ({ version: 1, goals: goalsHash(V1), kept: {} })

test('the rules: the fixture passes; each broken rule says what to do', () => {
  const where = 'catalog/skills/log-reading'
  assert.deepEqual(versionProblems(V2, kept1(), released1(), where), [])
  assert.deepEqual(versionProblems(V1, { archive: {}, hashes: {} }, released1(), where), [])
  const p = (lab, kept = kept1(), rel = released1()) => versionProblems(lab, kept, rel, where).join('\n')
  // a version bump needs a note
  assert.match(p({ ...V2, changes: undefined }), /version 2 has no change note/)
  assert.match(p({ ...V2, changes: { 2: 'a\nb' } }), /changes for version 2 holds a control character/)
  assert.match(p({ ...V2, changes: { 2: 'x'.repeat(281) } }), /too long/)
  assert.match(p({ ...V2, changes: { 2: 'ok', 1: 'no' } }), /note for version 1/)
  assert.match(p({ ...V1, changes: { 2: 'early' } }, { archive: {}, hashes: {} }), /note for version 2, but notes are for versions 2 to 1/)
  // an earlier version is kept, as the same lab
  assert.match(p(V2, { archive: {}, hashes: {} }), /versions\/1\.yaml is missing/)
  assert.match(p(V2, { archive: { 1: { ...V1, id: 'other' } }, hashes: { 1: 'h1' } }), /must be the same lab/)
  assert.match(p(V2, { archive: { 1: { ...V1, version: 3 } }, hashes: { 1: 'h1' } }), /must say version: 1/)
  assert.match(p(V2, { archive: { 1: clone(V1), 2: clone(V2) }, hashes: {} }), /2\.yaml is not an earlier version/)
  // a goal id keeps its meaning; a changed answer is noted
  const evid = clone(V2); evid.goals[0].evidence = 'terminal'
  assert.match(p(evid), /goal attacker_ip was checked by answer in version 1 and by terminal in version 2/)
  assert.match(p({ ...V2, changed_goals: undefined }), /goal exfil_destination: its answer or check changed in version 2.*changed_goals: \{ 2: \[exfil_destination\] \}/)
  assert.match(p({ ...V2, changed_goals: { 2: ['exfil_destination', 'signed_in_as'] } }), /names signed_in_as, which is not a goal in both/)
  assert.match(p({ ...V2, changed_goals: { 2: 'exfil_destination' } }), /must be a list of goal ids/)
  // once released: never edited, never deleted, never down, and goals don't change without a bump
  const rel2 = { version: 2, goals: goalsHash(V2), kept: { 1: 'h1' } }
  assert.deepEqual(versionProblems(V2, kept1(), rel2, where), [])
  assert.match(p(V2, { archive: { 1: clone(V1) }, hashes: { 1: 'edited' } }, rel2), /1\.yaml was released and has changed.*git checkout/)
  assert.match(p(V1, { archive: {}, hashes: {} }, rel2), /version went down, from 2/)
  assert.match(p(V1, { archive: {}, hashes: {} }, rel2), /1\.yaml was released and is gone/)
  const quiet = clone(V1); quiet.goals[0].answer_sha256 = ['f'.repeat(64)]
  assert.match(p(quiet, { archive: {}, hashes: {} }), /the goals or answers of version 1 changed, and version 1 was released\. .*Raise the version to 2/)
  const edited = clone(V1); edited.goals[1].answer_sha256 = ['e'.repeat(64)]
  assert.match(p(V2, { archive: { 1: edited }, hashes: { 1: 'h1' } }), /1\.yaml has different goals or answers from the released version 1/)
  // wording that a learner would not count as a change can be edited in place
  assert.deepEqual(versionProblems({ ...V1, summary: 'Reworded summary.' }, { archive: {}, hashes: {} }, released1(), where), [])
  // the lock
  assert.equal(lockIsBehind(V1, { archive: {}, hashes: {} }, released1()), false)
  assert.equal(lockIsBehind(V2, kept1(), released1()), true)
  assert.deepEqual(lockEntry(V2, { 1: 'h1' }), rel2)
})

test('the rules, fuzzed: any changes, changed_goals and version never throw', () => {
  fc.assert(fc.property(fc.anything(), fc.anything(), fc.integer({ min: -3, max: 1003 }), (changes, changedGoals, version) => {
    const out = versionProblems({ ...V2, changes, changed_goals: changedGoals, version }, kept1(), released1(), 'w')
    assert.ok(Array.isArray(out) && out.every((x) => typeof x === 'string'))
  }), fuzzConfig(5509))
})

test('check:lab on the fixture: it passes the rules, then asks for the lock; a released copy can\'t be edited', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lab-update-'))
  fs.cpSync(path.join(root, 'catalog'), path.join(tmp, 'catalog'), { recursive: true })
  fs.rmSync(path.join(tmp, 'catalog/skills/log-reading'), { recursive: true })
  fs.cpSync(FIXTURE, path.join(tmp, 'catalog/skills/log-reading'), { recursive: true })
  // Copy the fixtures as a fresh checkout has them: *.private.json files are git-ignored
  // (local only), so leave them out, or this test differs between CI and a maintainer's machine.
  fs.cpSync(path.join(root, 'catalog/skills/log-reading/fixtures'), path.join(tmp, 'catalog/skills/log-reading/fixtures'), { recursive: true, filter: (src) => !src.endsWith('.private.json') })
  const r = await checkLab(tmp, 'log-reading', { siteLeaks: false })
  assert.deepEqual(r.problems.map((x) => x.file), ['catalog/versions.lock.json'], JSON.stringify(r.problems))
  assert.match(r.problems[0].message, /npm run lock:versions/)
  // as if recorded: the lock now names versions/1.yaml, and editing it is refused
  const lock = readLock(tmp)
  const kept = readVersions(tmp, 'skills', 'log-reading', yaml)
  lock.labs['log-reading'] = lockEntry(V2, kept.hashes)
  fs.writeFileSync(path.join(tmp, 'catalog/versions.lock.json'), JSON.stringify(lock))
  assert.deepEqual((await checkLab(tmp, 'log-reading', { siteLeaks: false })).problems, [])
  fs.appendFileSync(path.join(tmp, 'catalog/skills/log-reading/versions/1.yaml'), '# an edit\n')
  const edited = await checkLab(tmp, 'log-reading', { siteLeaks: false })
  assert.ok(edited.problems.some((x) => x.file === 'catalog/skills/log-reading/versions/1.yaml' && /was released and has changed/.test(x.message)), JSON.stringify(edited.problems))
  fs.rmSync(path.join(tmp, 'catalog/skills/log-reading/versions'), { recursive: true })
  const gone = await checkLab(tmp, 'log-reading', { siteLeaks: false })
  assert.ok(gone.problems.some((x) => /was released and is gone/.test(x.message)))
  // a kept version must not hold a plain answer: it ships to browsers too
  fs.mkdirSync(path.join(tmp, 'catalog/skills/log-reading/versions'))
  fs.writeFileSync(path.join(tmp, 'catalog/skills/log-reading/versions/1.yaml'), fs.readFileSync(path.join(FIXTURE, 'versions/1.yaml'), 'utf8').replace('mentor:', 'answer: svc-update\nmentor:'))
  const leak = await checkLab(tmp, 'log-reading', { siteLeaks: false })
  assert.ok(leak.problems.some((x) => /versions\/1\.yaml/.test(x.file) && /plain answers are not allowed/.test(x.message)), JSON.stringify(leak.problems))
  fs.rmSync(tmp, { recursive: true, force: true })
})

test('the committed lock matches the catalog, and every real lab is in it', () => {
  const lock = readLock(root)
  assert.deepEqual(Object.keys(lock.labs).sort(), CATALOG.map((l) => l.id).sort())
  for (const lab of CATALOG) {
    const kept = readVersions(root, lab.kind === 'mission' ? 'missions' : 'skills', lab.id, yaml)
    assert.equal(lockIsBehind(lab, kept, lock.labs[lab.id]), false, lab.id)
  }
})

// ---------------------------------------------------------------- the newest page text

test('the newest page text: words and structure kept; the lab frame, questions and scripts dropped', () => {
  const html = '<h2>Hints</h2><p>Read <code>auth.log</code> &amp; <a href="https://example.org/x">this</a>, <a href="javascript:alert(1)">not this</a>, <a href="skills/x">a site link</a>.</p><iframe-loader source="https://k.test/labs/runner/?lab=x"></iframe-loader><multiple-choice question="Which?"><input type="checkbox" value="secret" data-correct="true"></multiple-choice><script>alert(1)</script><a11y-collapse heading="More"><p>inside</p></a11y-collapse><ddd-steps-list><ddd-steps-list-item step="1" title="Open"><p>go</p></ddd-steps-list-item></ddd-steps-list>'
  const out = JSON.stringify(pageToText(html))
  for (const want of ['"t":"h2"', 'auth.log', ' & ', '"href":"https://example.org/x"', 'The lab itself runs here', 'A practice question: Which?', '"t":"details"', '"More"', 'inside', '"Open"']) assert.ok(out.includes(want), want)
  for (const never of ['secret', 'alert', 'javascript', 'skills/x', 'iframe']) assert.ok(!out.includes(never), never)
  fc.assert(fc.property(fc.string({ maxLength: 400 }), (s) => { pageToText(s) }), fuzzConfig(5510))
  fc.assert(fc.property(fc.array(fc.constantFrom('<p>', '</p>', '<a href="https://a.test">', '</a>', '<script>', '</script>', 'x', '<stop-note title="t">', '</stop-note>', '<br>', '<template>', '</template>'), { maxLength: 40 }), (parts) => {
    const walk = (nodes) => { for (const n of nodes) if (typeof n !== 'string') { assert.ok(['a', 'blockquote', 'p', 'strong', 'br', 'em'].includes(n.t), n.t); walk(n.kids) } }
    walk(pageToText(parts.join('')))
  }), fuzzConfig(5511))
})

test('the newest page text for every lab the wizard builds has its words, and no frame or answer markup', () => {
  for (const id of LAB_IDS) {
    const { files, siteJson } = buildSite({ labs: [id], ai: 'ollama', os: 'macos', memoryGb: 128, appleSilicon: true, title: 't' }, { siteId: 'text', now: 0, kitUrl: 'https://k.test/' })
    const items = siteJson.items.filter((i) => i.slug === labSlug(id) || i.slug.startsWith(`${labSlug(id)}/`))
    assert.ok(items.length, id)
    const text = JSON.stringify(items.map((i) => pageToText(files[i.location])))
    assert.ok(text.includes('What you need'), id)
    assert.ok(!/data-correct|iframe-loader|<input/.test(text), id)
  }
  // the page: no network or storage, text set with textContent only
  const js = fs.readFileSync(path.join(root, 'labs/text/text.js'), 'utf8')
  assert.doesNotMatch(js, /fetch\(|localStorage|sessionStorage|innerHTML|insertAdjacentHTML|eval\(/)
})

test('the runner: never switches by itself, and the notice holds what it must', () => {
  const js = fs.readFileSync(path.join(root, 'labs/runner/runner.js'), 'utf8')
  // a stored choice is written only from the two buttons
  assert.equal(js.match(/versions\.saveChoice\(/g).length, 2)
  assert.match(js, /onclick: \(\) => update\(def\)/)
  assert.match(js, /onclick: \(\) => keepMine\(def\)/)
  for (const words of ['Update this lab', 'Keep my version', 'What changed', 'The page around it in your HAX site', 'Read the newest page text', 'Nothing changes until you choose']) assert.ok(js.includes(words), words)
  // native buttons, a live region, focus moved to the outcome
  assert.match(js, /el\('button', \{ type: 'button', class: 'primary', id: 'update-now'/)
  const html = fs.readFileSync(path.join(root, 'labs/runner/index.html'), 'utf8')
  assert.match(html, /id="version-status"[^>]*role="status"[^>]*aria-live="polite"[^>]*tabindex="-1"/)
  assert.match(html, /<section id="update" class="update-notice" aria-labelledby="update-h" hidden>/)
  assert.match(js, /\{ focus: true \}/)
  // the site's files are never touched: no messages to the page around the frame
  assert.doesNotMatch(js, /postMessage|parent\.|top\./)
})

// ---------------------------------------------------------------- review fixes

test('progress never goes back a version; a check on an older version skips the goals that differ', () => {
  const upd = versions.carryOver(v1Record(), V1, V2, versions.notedChanges(V2, 1, 2)).record
  const ignore = versions.differingGoals(V1, V2, versions.notedChanges(V2, 1, 2))
  assert.deepEqual([...ignore], ['exfil_destination'])
  // another site still on version 1 checks: exfil_destination "met" there means v1's answer, not v2's
  const after = progress.recordCheck(upd, V1, { results: { exfil_destination: { status: 'met', how: 'answer' }, attacker_ip: { status: 'met', how: 'answer' } }, score: 100, complete: true }, new Date('2026-12-03T00:00:00Z'), { ignore })
  const lab = after.labs['log-reading']
  assert.equal(lab.version, 2, 'never lowered')
  assert.equal(lab.goals.exfil_destination, undefined, 'not recorded into the v2 record')
  assert.equal(lab.complete, false, 'a v1 check does not complete v2')
  assert.equal(lab.score, upd.labs['log-reading'].score)
  // without the option the version still never goes down
  assert.equal(progress.recordCheck(upd, V1, { results: {} }).labs['log-reading'].version, 2)
  fc.assert(fc.property(fc.integer({ min: 1, max: 5 }), fc.integer({ min: 1, max: 5 }), (recV, labV) => {
    const r = progress.normalize({ version: 1, labs: { x: { goals: {}, version: recV } } })
    const out = progress.recordCheck(r, { id: 'x', kind: 'skill', title: 'x', version: labV }, { results: {} })
    assert.equal(progress.versionOf(out.labs.x), Math.max(recV, labV))
  }), fuzzConfig(5512))
})

test('merge: results of two versions never mix; the older is carried forward first', () => {
  const v1 = v1Record()
  const v2 = versions.carryOver(v1Record(), V1, V2, versions.notedChanges(V2, 1, 2)).record
  // without definitions: every v1 result is set aside, none counted as v2
  const plain = progress.merge(v2, v1).labs['log-reading']
  assert.equal(plain.version, 2)
  assert.equal(plain.goals.exfil_destination, undefined)
  assert.ok(plain.earlier.some((e) => e.goals.exfil_destination))
  // with them (My progress): unchanged goals carry over, the changed one is set aside
  const carry = (id, rec, to) => versions.carryLabRecord(V2, ARCHIVE, rec, to) || progress.setAside(rec, to)
  for (const [a, b] of [[v2, v1], [v1, v2]]) {
    const m = progress.merge(a, b, { carry }).labs['log-reading']
    assert.equal(m.version, 2)
    assert.deepEqual(Object.keys(m.goals).sort(), ['attacker_ip', 'first_host', 'new_account'])
  }
  const js = fs.readFileSync(path.join(root, 'labs/progress/progress.js'), 'utf8')
  assert.match(js, /progress\.merge\(progress\.load\(\), progress\.normalize\(data\), \{ carry \}\)/)
})

test('two tabs: Keep never undoes an Update; a choice made elsewhere is followed', () => {
  const store = new Map()
  const win = { localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) } }
  versions.saveChoice('log-reading', { run: 2 }, win)
  versions.saveChoice('log-reading', { keep: 2 }, win)
  const c = versions.loadChoices(win)['log-reading']
  assert.equal(c.run, 2)
  assert.deepEqual(versions.decide(1, 2, c), { run: 2, offer: false, tooNew: false, updated: true })
  versions.saveChoice('log-reading', { run: 1 }, win)
  assert.equal(versions.loadChoices(win)['log-reading'].run, 2, 'run is never lowered')
  fc.assert(fc.property(fc.array(fc.record({ run: fc.option(fc.integer({ min: -2, max: 1002 })), keep: fc.option(fc.integer({ min: -2, max: 1002 })) }), { maxLength: 6 }), (choices) => {
    let m = {}
    let top = 0
    for (const x of choices) {
      m = versions.mergeChoice(m, x)
      if (Number.isInteger(x.run) && x.run >= 1 && x.run <= 1000) top = Math.max(top, x.run)
    }
    assert.equal(m.run || 0, top)
  }), fuzzConfig(5513))
  const js = fs.readFileSync(path.join(root, 'labs/runner/runner.js'), 'utf8')
  assert.match(js, /e\.key === versions\.CHOICE_KEY\) reconsider\(\)/)
  assert.match(js, /updated to version \$\{d\.run\} earlier in this browser/)
  // the live region stays in the page, empty, so what is put in it is announced
  const html = fs.readFileSync(path.join(root, 'labs/runner/index.html'), 'utf8')
  assert.match(html, /<p id="version-status"[^>]*><\/p>/)
  assert.doesNotMatch(html, /id="version-status"[^>]*hidden/)
  assert.doesNotMatch(js, /status\.hidden/)
})

test('a goal id taken out is never used again', () => {
  const v3 = { ...clone(V2), version: 3, changes: { ...V2.changes, 3: 'Took out a goal.' } }
  v3.goals = v3.goals.filter((g) => g.id !== 'new_account')
  const v4 = { ...clone(V2), version: 4, changes: { ...v3.changes, 4: 'Put it back.' } }
  const kept = { archive: { 1: clone(V1), 2: clone(V2), 3: v3 }, hashes: {} }
  assert.match(versionProblems(v4, kept, undefined, 'w').join('\n'), /goal new_account was taken out in version 3 and is back in version 4/)
  assert.deepEqual(versionProblems(v3, { archive: { 1: clone(V1), 2: clone(V2) }, hashes: {} }, undefined, 'w'), [])
})

const shaOf = (t) => crypto.createHash('sha256').update(t, 'utf8').digest('hex')
test('against the base branch: a pull request can\'t rewrite what was released, even with its own lock', () => {
  const v1Text = fs.readFileSync(path.join(FIXTURE, 'versions/1.yaml'), 'utf8')
  const baseLock = { labs: { 'log-reading': { version: 1, goals: goalsHash(V1), kept: {} } } }
  const baseFile = (rel) => (rel === 'catalog/skills/log-reading/lab.yaml' ? v1Text : null)
  const here = (lab, archive = {}, hashes = {}) => ({ 'log-reading': { lab, group: 'skills', kept: { archive, hashes } } })
  // fine: the same version, or a bump that keeps the released text exactly
  assert.deepEqual(releasedProblems(baseLock, baseFile, here(V1)), [])
  assert.deepEqual(releasedProblems(baseLock, baseFile, here(V2, { 1: V1 }, { 1: shaOf(v1Text) })), [])
  // an answer changed at the same version (whatever the PR's own lock says)
  const quiet = clone(V1); quiet.goals[0].answer_sha256 = ['f'.repeat(64)]
  assert.match(releasedProblems(baseLock, baseFile, here(quiet)).join(), /goals or answers of released version 1 changed/)
  // the lab removed, the version lowered
  assert.match(releasedProblems(baseLock, baseFile, {}).join(), /released and is gone/)
  const base2 = { labs: { 'log-reading': { version: 2, goals: goalsHash(V2), kept: { 1: shaOf(v1Text) } } } }
  assert.match(releasedProblems(base2, baseFile, here(V1)).join(), /version went down, from 2/)
  // a released kept version edited or deleted
  assert.match(releasedProblems(base2, baseFile, here(V2, { 1: V1 }, { 1: shaOf(`${v1Text}#\n`) })).join(), /1\.yaml was released and has changed/)
  assert.match(releasedProblems(base2, baseFile, here(V2)).join(), /1\.yaml was released and is gone/)
  // a new versions/1.yaml that is not the base's lab.yaml exactly, even with the same goals
  assert.match(releasedProblems(baseLock, baseFile, here(V2, { 1: V1 }, { 1: shaOf(v1Text.replace('Reading logs by eye', 'Reading logs')) })).join(), /is not the released lab\.yaml of version 1/)
  // the script: usage, an unknown ref, and a base with no lock yet
  const run = (...a) => spawnSync(process.execPath, [path.join(root, 'scripts/check-versions.mjs'), ...a], { cwd: root, encoding: 'utf8' })
  assert.equal(run().status, 2)
  assert.equal(run('--base', 'no-such-ref-here').status, 2)
  // in a scratch git repository: a base with no lock passes; a pull request that edits a released answer and rewrites its own lock fails
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'check-versions-'))
  const g = (...a) => execFileSync('git', ['-c', 'user.email=t@example.org', '-c', 'user.name=t', ...a], { cwd: tmp, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  g('init', '-q')
  fs.mkdirSync(path.join(tmp, 'catalog/skills/log-reading'), { recursive: true })
  fs.writeFileSync(path.join(tmp, 'catalog/skills/log-reading/lab.yaml'), v1Text)
  g('add', '-A'); g('commit', '-qm', 'no lock yet')
  let r = run('--base', 'HEAD', '--root', tmp)
  assert.ok(r.status === 0 && /has no catalog\/versions\.lock\.json yet/.test(r.stdout), r.stdout + r.stderr)
  fs.writeFileSync(path.join(tmp, 'catalog/versions.lock.json'), JSON.stringify(baseLock))
  g('add', '-A'); g('commit', '-qm', 'released')
  assert.equal(run('--base', 'HEAD', '--root', tmp).status, 0)
  fs.writeFileSync(path.join(tmp, 'catalog/skills/log-reading/lab.yaml'), v1Text.replace("'706061e647be3ba3551f24bf3ae1804bc2d09242c07d3105fb4d5ab980ec188f'", `'${'f'.repeat(64)}'`))
  fs.writeFileSync(path.join(tmp, 'catalog/versions.lock.json'), JSON.stringify({ labs: {} }))
  r = run('--base', 'HEAD', '--root', tmp)
  assert.ok(r.status === 1 && /goals or answers of released version 1 changed/.test(r.stderr), r.stdout + r.stderr)
  fs.rmSync(tmp, { recursive: true, force: true })
  // CI runs it against the pull request's base branch
  const ci = fs.readFileSync(path.join(root, '.github/workflows/ci.yml'), 'utf8')
  assert.match(ci, /BASE: \$\{\{ github\.base_ref \|\| 'main' \}\}/)
  assert.match(ci, /node scripts\/check-versions\.mjs --base "\$REF"/)
  assert.match(fs.readFileSync(path.join(root, '.github/pull_request_template.md'), 'utf8'), /versions\.lock\.json/)
})

test('the newest page text: every lab in the library has one (both Kits)', () => {
  for (const lab of CATALOG) {
    const pages = labPages(lab.id, 'https://k.test/')
    assert.ok(pages.length, lab.id)
    assert.ok(pages.some((p) => /What you need/.test(p.html)), lab.id)
  }
  assert.deepEqual(labPages('no-such-lab', 'https://k.test/'), [])
})
