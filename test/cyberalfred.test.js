// Phase 3: cyberAlfred as an optional companion for program labs
// (docs/result-file.md). The public exercise file, the "Start in cyberAlfred"
// link and its narrow exception to the page link rules, the result file
// My progress loads as untrusted input, and where that is kept.
//
// Property tests follow PRAW 4e5b2533 (untrusted input, fixed seeds): set
// FUZZ_SEED / FUZZ_RUNS to hunt.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import yaml from 'js-yaml'
import fc from 'fast-check'
import {
  COMPANION, EXERCISE_FIELDS, OUTCOME_FIELDS, OUTCOME_TYPES, RESULTS, RESULT_FIELDS, RESULT_GOAL_FIELDS, RESULT_MAX_BYTES, START_URL,
  exerciseAddressProblem, exercisePath, exerciseUrl, parseStrictJson, readResultFile, rfc3339UtcProblem, startLink, startLinkProblem,
} from '../labs/shared/cyberalfred.js'
import * as store from '../labs/shared/cyberalfred-store.js'
import * as progress from '../labs/shared/progress.js'
import { exerciseFileCheck, libraryProblems, pageHtmlProblems, readTags, validateCatalog } from '../labs/shared/catalog-validate.js'
import { HANDSHAKE, handshakePcap, readHandshakePcap } from '../labs/programs/tcp-handshake-wireshark/pcap.js'
import { checkLab } from '../tools/lab-tools/check-lab.js'
import { CATALOG } from '../src/data/catalog.js'
import { buildSite } from '../src/build-site.js'
import { LAB_IDS, labSlug } from '../src/kit.js'
import { starterPageHtml } from '../tools/lab-tools/new-lab.js'

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const fuzzConfig = (seed) => ({ seed: Number(process.env.FUZZ_SEED || seed), numRuns: Number(process.env.FUZZ_RUNS || 200) })
const ID = 'tcp-handshake-wireshark'
const LAB = CATALOG.find((l) => l.id === ID)
const GOALS = LAB.goals.map((g) => g.id)
const SOURCE = path.join(repo, 'catalog/skills', ID, 'cyberalfred.yaml')
const TEXT = fs.readFileSync(SOURCE, 'utf8')
const FILE = yaml.load(TEXT, { schema: yaml.JSON_SCHEMA })
const NOW = Date.parse('2026-12-18T00:00:00Z')
const pageOf = (kitUrl, labs = [ID]) => {
  const s = buildSite({ labs }, { siteId: 's', now: 1, kitUrl })
  return s.files[s.siteJson.items.find((i) => i.slug === labSlug(labs[0])).location]
}

// ---------------------------------------------------------------- the public exercise file

test('the exercise file: only the fields cyberAlfred takes from the web, the lab\'s ids, and no answers', async () => {
  assert.equal(LAB.companion, COMPANION)
  assert.deepEqual(await exerciseFileCheck(TEXT, LAB, yaml), [])
  assert.deepEqual([FILE.id, FILE.version, FILE.title], [ID, 1, LAB.title])
  assert.deepEqual(FILE.expected_outcomes.map((o) => o.id), ['open-capture', 'syn-ack-packet', 'client-port', 'server-address'])
  for (const o of FILE.expected_outcomes) {
    assert.ok(OUTCOME_TYPES.includes(o.type), o.id)
    for (const k of Object.keys(o)) assert.ok(OUTCOME_FIELDS.includes(k), `${o.id}: ${k}`)
  }
  for (const k of Object.keys(FILE)) assert.ok(EXERCISE_FIELDS.includes(k), k)
  // nothing private, nothing that checks files, nothing signed
  const all = JSON.stringify(FILE)
  for (const k of ['check', 'signing_key', 'sources', 'hax_source', 'answer', 'answers', 'truth', 'solution']) assert.ok(!new RegExp(`"${k}"`).test(all), k)
  // no answer: the capture's own values, in any form, are nowhere in the file
  const pk = readHandshakePcap(handshakePcap())
  const plain = TEXT.toLowerCase()
  for (const v of [HANDSHAKE.server.ip.join('.'), HANDSHAKE.client.ip.join('.'), String(HANDSHAKE.client.port), String(HANDSHAKE.server.port)]) assert.ok(!plain.includes(v), v)
  assert.ok(!/\bthree\b|\b3\b/.test(plain.replace(/^#.*$/gm, '')), 'no packet count')
  assert.equal(pk.length, 3)
  assert.equal(new TextEncoder().encode(TEXT).length < 65536, true)
})

test('the exercise file check refuses what must never be published', async () => {
  const bad = async (mut, re) => {
    const f = structuredClone(FILE)
    mut(f)
    const problems = await exerciseFileCheck(yaml.dump(f), LAB, yaml)
    assert.ok(problems.some((p) => re.test(p)), `${re}: ${problems.join(' | ')}`)
  }
  await bad((f) => { f.signing_key = 'x' }, /signing_key/)
  await bad((f) => { f.sources = ['a'] }, /sources/)
  await bad((f) => { f.hax_source = 'a' }, /hax_source/)
  await bad((f) => { f.expected_outcomes[0].check = { type: 'file_exists' } }, /check/)
  await bad((f) => { f.expected_outcomes[1].type = 'file_check' }, /type must be/)
  await bad((f) => { f.expected_outcomes.pop() }, /in order/)
  await bad((f) => { f.version = 2 }, /version must be 1/)
  await bad((f) => { f.id = 'other-lab' }, /id must be/)
  await bad((f) => { f.mentor.reveal_answer = true }, /reveal_answer/)
  await bad((f) => { f.instructions = 'two\nlines' }, /control character/)
  // the answers, as words or numbers
  await bad((f) => { f.description = 'The capture holds three packets.' }, /answer to goal open-capture/)
  await bad((f) => { f.expected_outcomes[2].success_criteria = [`The source port is ${HANDSHAKE.client.port}`] }, /answer to goal client-port/)
  await bad((f) => { f.acceptable_methods = [`Filter on ip.dst == ${HANDSHAKE.server.ip.join('.')}`] }, /answer to goal server-address/)
  await bad((f) => { f.expected_outcomes[1].description = 'The SYN-ACK is packet #2' }, /answer to goal syn-ack-packet/)
  // YAML features cyberAlfred's loader refuses
  assert.ok((await exerciseFileCheck(`${TEXT}\nextra: &a x\n`, LAB, yaml)).some((p) => /anchor/.test(p)))
  assert.ok((await exerciseFileCheck(`\ufeff${TEXT}`, LAB, yaml)).some((p) => /byte order mark/.test(p)))
})

test('the build serves the exercise file under /labs/, as YAML, UTF-8 and uncompressed', async () => {
  assert.equal(exercisePath(ID), 'labs/programs/tcp-handshake-wireshark/cyberalfred.yaml')
  const vercel = JSON.parse(fs.readFileSync(path.join(repo, 'vercel.json'), 'utf8'))
  const rule = vercel.headers.find((h) => h.source === '/labs/programs/(.*)/cyberalfred\\.yaml')
  assert.ok(rule, 'a header rule for the exercise file')
  assert.ok(rule.headers.some((x) => x.key === 'Content-Type' && /^application\/yaml; charset=utf-8$/.test(x.value)))
  assert.ok(!rule.headers.some((x) => /encoding/i.test(x.key)))
  assert.match(fs.readFileSync(path.join(repo, 'scripts/build-pages.mjs'), 'utf8'), /labs\/programs', id, 'cyberalfred\.yaml'/)
  // serve.mjs, for real: a folder inside the repo (out/ is ignored)
  fs.mkdirSync(path.join(repo, 'out'), { recursive: true })
  const dir = fs.mkdtempSync(path.join(repo, 'out', 'serve-'))
  try {
    fs.mkdirSync(path.join(dir, 'labs/programs', ID), { recursive: true })
    fs.copyFileSync(SOURCE, path.join(dir, exercisePath(ID)))
    const port = 20000 + Math.floor(Math.random() * 20000)
    const child = spawn(process.execPath, [path.join(repo, 'scripts/serve.mjs'), String(port), path.relative(repo, dir)], { stdio: ['ignore', 'pipe', 'inherit'] })
    try {
      await new Promise((resolve, reject) => { child.stdout.once('data', resolve); child.once('exit', reject) })
      const r = await fetch(`http://127.0.0.1:${port}/${exercisePath(ID)}`, { headers: { 'accept-encoding': 'gzip, br' }, redirect: 'manual' })
      assert.equal(r.status, 200)
      assert.equal(r.headers.get('content-type'), 'application/yaml; charset=utf-8')
      assert.equal(r.headers.get('content-encoding'), null)
      assert.equal(await r.text(), TEXT)
    } finally {
      child.kill()
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('check:lab: a companion needs its file, the file needs the companion, and problems name the file', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cyberalfred-'))
  const dir = path.join(root, 'catalog/skills', ID)
  fs.cpSync(path.join(repo, 'catalog/skills', ID), dir, { recursive: true })
  for (const f of fs.readdirSync(path.join(dir, 'fixtures'))) if (f.endsWith('.private.json')) fs.rmSync(path.join(dir, 'fixtures', f))
  const run = () => checkLab(root, ID, { siteLeaks: false })
  assert.deepEqual((await run()).problems, [])
  fs.writeFileSync(path.join(dir, 'cyberalfred.yaml'), TEXT.replace('weight: 25\n    objective_ids: [open-a-capture]', 'weight: 25\n    check: { type: file_exists }\n    objective_ids: [open-a-capture]'))
  const r = await run()
  assert.ok(r.problems.some((p) => p.file.endsWith('cyberalfred.yaml') && /check:/.test(p.message)), JSON.stringify(r.problems))
  fs.rmSync(path.join(dir, 'cyberalfred.yaml'))
  assert.ok((await run()).problems.some((p) => /cyberalfred\.yaml is missing/.test(p.message)))
  // a link is never followed
  fs.symlinkSync(SOURCE, path.join(dir, 'cyberalfred.yaml'))
  assert.ok((await run()).problems.some((p) => p.file.endsWith('cyberalfred.yaml') && /link/.test(p.message)))
  fs.rmSync(path.join(dir, 'cyberalfred.yaml'))
  fs.writeFileSync(path.join(dir, 'cyberalfred.yaml'), TEXT)
  fs.writeFileSync(path.join(dir, 'lab.yaml'), fs.readFileSync(path.join(dir, 'lab.yaml'), 'utf8').replace(/^companion: cyberalfred\n/m, ''))
  assert.ok((await run()).problems.some((p) => /no companion: cyberalfred/.test(p.message)))
})

test('companion: only cyberalfred, only on a program lab', () => {
  const base = { connection: 'program', tool: 'none', needs: ['x'], version: 1, author: 'a', license: 'Apache-2.0' }
  assert.deepEqual(libraryProblems({ ...base, companion: 'cyberalfred' }), [])
  assert.ok(libraryProblems({ ...base, companion: 'other' }).some((p) => /only one is cyberalfred/.test(p)))
  assert.ok(libraryProblems({ ...base, connection: 'page', companion: 'cyberalfred' }).some((p) => /only for a program lab/.test(p)))
})

// ---------------------------------------------------------------- the start link

test('the Wireshark page: one native Start in cyberAlfred link, top level, built from the https exercise file', () => {
  const html = pageOf('https://k.test/')
  const address = `https://k.test/${exercisePath(ID)}`
  const link = `${START_URL}?lab=${encodeURIComponent(address)}`
  assert.equal(startLink(address, ID), link)
  assert.equal(exerciseUrl('https://k.test/', ID), address)
  const { tags } = readTags(html)
  const local = tags.filter((t) => t.attrs.some(([k, v]) => /^(href|src|source|link|url)$/.test(k) && /127\.0\.0\.1:8080/.test(v)))
  assert.equal(local.length, 1, 'exactly one address of cyberAlfred')
  assert.equal(local[0].name, 'a', 'a plain link, never a frame, image or script')
  assert.deepEqual(local[0].attrs.find(([k]) => k === 'href'), ['href', link])
  assert.equal(startLinkProblem(link, LAB, 'https://k.test'), '')
  assert.notEqual(startLinkProblem(link, LAB), '', 'only on the Kit that made it')
  // not inside a frame: the runner frame closes before it
  const at = html.indexOf(link)
  assert.ok(html.lastIndexOf('<iframe-loader', at) < html.lastIndexOf('</iframe-loader>', at))
  // the notice and the note, and that the lab works without it
  for (const s of ['Start in cyberAlfred', 'Not working? Start cyberAlfred first', 'What cyberAlfred records, and where it goes', 'This lab works without it.', 'records your screen', 'kept on your computer', 'practice, not a grade', 'Load a result file']) assert.ok(html.includes(s), s)
  // the runner, the goals and the typed answers are as before (old addresses keep working)
  assert.ok(html.includes(`<iframe-loader source="https://k.test/labs/runner/?lab=${ID}&amp;version=v1&amp;layout=shared"`))
})

test('no start link from a Kit cyberAlfred can\'t load from, and none on other labs', () => {
  for (const kit of ['http://127.0.0.1:5199/', 'https://k.test/sub/path/']) {
    const html = pageOf(kit)
    assert.ok(!html.includes('127.0.0.1:8080'), kit)
    assert.ok(html.includes('has no Start in cyberAlfred link'), kit)
  }
  for (const l of CATALOG.filter((x) => x.id !== ID && LAB_IDS.includes(x.id))) {
    const html = pageOf('https://k.test/', [l.id])
    assert.ok(!html.includes('cyberAlfred') && !html.includes('127.0.0.1:8080'), l.id)
  }
})

test('the page.html exception is exactly the start link, for a program lab that declares companion', () => {
  const lab = { id: 'my-lab', connection: 'program', companion: 'cyberalfred', needs: ['Replace with the program, and where it comes from'], version: 1 }
  const address = `https://cyber-hax-kit.vercel.app/${exercisePath('my-lab')}`
  const good = `${START_URL}?lab=${encodeURIComponent(address)}`
  const page = (href) => starterPageHtml({ ...lab, title: 'T', summary: 'S', level: 'beginner', minutes: 10 }).replace('<h2>Briefing and steps</h2>', `<p><a href="${href}">Start in cyberAlfred</a></p>\n<h2>Briefing and steps</h2>`)
  const linkProblems = (href, l = lab) => pageHtmlProblems(page(href), l).filter((p) => p.startsWith('<a> href='))
  assert.deepEqual(linkProblems(good), [])
  // as the kit writes it: a new tab, noopener noreferrer; the whole page passes
  const full = page(good).replace(`<a href="${good}">`, `<a href="${good}" target="_blank" rel="noopener noreferrer">`)
  assert.deepEqual(pageHtmlProblems(full, lab), [])
  // only a lab that declares it
  assert.ok(linkProblems(good, { ...lab, companion: undefined }).length)
  assert.ok(linkProblems(good, { ...lab, connection: 'window' }).length)
  // nothing else on loopback, and no variant of the link
  const variants = [
    'http://127.0.0.1:8080/', 'http://127.0.0.1:8080/start', `http://127.0.0.1:8080/start?lab=${encodeURIComponent(address)}&amp;x=1`, `${good}#x`,
    `http://127.0.0.1:8080/start/?lab=${encodeURIComponent(address)}`, `http://127.0.0.1:8080/other?lab=${encodeURIComponent(address)}`,
    `http://127.0.0.1:8080/start?lab=${address}`, `http://127.0.0.1:8080/start?lab=${encodeURIComponent(encodeURIComponent(address))}`,
    good.replace(/%2F/g, '%2f'), `http://127.0.0.1:8080/start?lab=${encodeURIComponent(address.replace('https:', 'http:'))}`,
    `http://127.0.0.1:8080/start?lab=${encodeURIComponent(address.replace('my-lab', 'other-lab'))}`,
    `http://127.0.0.1:8080/start?lab=${encodeURIComponent(`${address}?x=1`)}`, `http://127.0.0.1:8080/start?lab=${encodeURIComponent('https://127.0.0.1/labs/programs/my-lab/cyberalfred.yaml')}`,
    `http://127.0.0.1:8080/start?lab=${encodeURIComponent('https://u:p@k.example/labs/programs/my-lab/cyberalfred.yaml')}`,
    `http://127.0.0.1:8080/start?lab=${encodeURIComponent('https://k.example/labs/programs/my-lab/%2e%2e/cyberalfred.yaml')}`,
    `http://127.0.0.1:8080/start?lab=${encodeURIComponent('https://k.example/x/labs/programs/my-lab/cyberalfred.yaml')}`,
    // only the Kit's own origin: no other host, no port, no trailing dot
    `http://127.0.0.1:8080/start?lab=${encodeURIComponent('https://evil.example/labs/programs/my-lab/cyberalfred.yaml')}`,
    `http://127.0.0.1:8080/start?lab=${encodeURIComponent('https://cyber-hax-kit.vercel.app:444/labs/programs/my-lab/cyberalfred.yaml')}`,
    `http://127.0.0.1:8080/start?lab=${encodeURIComponent('https://cyber-hax-kit.vercel.app./labs/programs/my-lab/cyberalfred.yaml')}`,
    `http://127.0.0.1:8080/start?lab=${encodeURIComponent('https://evil.cyber-hax-kit.vercel.app/labs/programs/my-lab/cyberalfred.yaml')}`,
  ]
  for (const v of variants) assert.ok(pageHtmlProblems(page(v), lab).some((p) => p.startsWith('<a> href=')), v)
  for (const v of ['http://127.0.0.1:8081/start', 'http://localhost:8080/start', 'https://127.0.0.1:8080/start', 'HTTP://127.0.0.1:8080/start?lab=x']) assert.ok(pageHtmlProblems(page(`${v}?lab=${encodeURIComponent(address)}`), lab).some((p) => /<a> href=/.test(p)), v)
  // a Kit at another https origin (LAB_ORIGIN) allows its own address, and only that
  const other = `${START_URL}?lab=${encodeURIComponent(`https://kit.example.org/${exercisePath('my-lab')}`)}`
  assert.deepEqual(pageHtmlProblems(page(other), lab, { kitOrigin: 'https://kit.example.org' }).filter((p) => p.startsWith('<a> href=')), [])
  assert.ok(pageHtmlProblems(page(other), lab).some((p) => p.startsWith('<a> href=')), 'not with the default Kit')
  assert.ok(pageHtmlProblems(page(good), lab, { kitOrigin: 'https://kit.example.org' }).some((p) => p.startsWith('<a> href=')))
  // an http Kit (a local build) falls back to the default Kit's address
  assert.deepEqual(pageHtmlProblems(page(good), lab, { kitOrigin: 'http://127.0.0.1:5173' }).filter((p) => p.startsWith('<a> href=')), [])
  // a start link anywhere else (an image, a call to action) is refused by the general rule
  assert.ok(pageHtmlProblems(page(good).replace(`<a href="${good}">Start in cyberAlfred</a>`, `<simple-cta link="${good}" label="Go"></simple-cta>`), lab).some((p) => /simple-cta/.test(p)))
})

test('fuzz: only the exact start link passes (seed 3301)', () => {
  const lab = { id: 'my-lab', connection: 'program', companion: 'cyberalfred' }
  const address = `https://cyber-hax-kit.vercel.app/${exercisePath('my-lab')}`
  const good = `${START_URL}?lab=${encodeURIComponent(address)}`
  fc.assert(fc.property(fc.string({ maxLength: 120 }), fc.string({ maxLength: 20 }), (tail, head) => {
    const v = `${START_URL}?lab=${head}${tail}`
    if (startLinkProblem(v, lab) !== '') return
    // if it passed, it is a canonical link to some lab's https exercise file on my-lab's path
    const decoded = decodeURIComponent(v.slice(`${START_URL}?lab=`.length))
    assert.equal(exerciseAddressProblem(decoded, 'my-lab'), '')
    assert.equal(startLink(decoded, 'my-lab'), v)
  }), fuzzConfig(3301))
  fc.assert(fc.property(fc.integer({ min: 0, max: good.length - 1 }), fc.string({ minLength: 1, maxLength: 3 }), (at, ins) => {
    const v = good.slice(0, at) + ins + good.slice(at)
    const ok = startLinkProblem(v, lab) === ''
    if (ok) assert.equal(exerciseAddressProblem(decodeURIComponent(v.slice(`${START_URL}?lab=`.length)), 'my-lab'), '')
  }), fuzzConfig(3302))
})

// ---------------------------------------------------------------- the result file

const sample = (over = {}) => ({ haxLabResult: 1, reportedBy: 'cyberAlfred', lab: ID, version: 1, date: '2026-12-17T20:00:00Z', goals: [{ id: 'open-capture', result: 'met', feedback: 'You opened the capture.' }, { id: 'client-port', result: 'not_checked' }], feedback: 'Short overall feedback.', ...over })
const read = (v, opts = { now: NOW }) => readResultFile(typeof v === 'string' ? v : JSON.stringify(v), CATALOG, opts)

test('a result file in the documented shape is read, not_checked kept as not_checked', () => {
  const r = read(sample())
  assert.deepEqual(r.problems, [])
  assert.deepEqual(r.result, { lab: ID, version: 1, date: '2026-12-17T20:00:00Z', goals: [{ id: 'open-capture', result: 'met', feedback: 'You opened the capture.' }, { id: 'client-port', result: 'not_checked', feedback: '' }], feedback: 'Short overall feedback.' })
  // the example in the docs is exactly this format
  const doc = fs.readFileSync(path.join(repo, 'docs/result-file.md'), 'utf8')
  const example = JSON.parse(doc.match(/```json\n([\s\S]*?)\n```/)[1])
  assert.deepEqual(read(example).problems, [])
  // feedback may be missing
  const { feedback, ...noFeedback } = sample()
  assert.deepEqual(read(noFeedback).problems, [])
  assert.deepEqual(RESULTS, ['met', 'partly', 'not_yet', 'not_checked'])
})

test('a result file is refused when it breaks any rule', () => {
  const refused = (v, re) => {
    const r = read(v)
    assert.equal(r.result, null, JSON.stringify(v).slice(0, 120))
    if (re) assert.ok(r.problems.some((p) => re.test(p)), `${re}: ${r.problems.join(' | ')}`)
  }
  refused({ ...sample(), screenshot: 'x' }, /field this format doesn't have/)
  refused({ ...sample(), studentName: 'Ada' }, /field/)
  refused(sample({ goals: [{ id: 'open-capture', result: 'met', evidence: 'saw it' }] }), /field/)
  refused(sample({ haxLabResult: 2 }), /haxLabResult/)
  refused(sample({ reportedBy: 'someone' }), /reportedBy/)
  refused(sample({ lab: 'not-a-lab' }), /isn't in this Kit's library/)
  refused(sample({ lab: '../x' }), /id rules/)
  refused(sample({ lab: 'a'.repeat(65) }), /id rules/)
  refused(sample({ goals: [{ id: 'not-a-goal', result: 'met' }] }), /not a goal of/)
  refused(sample({ goals: [{ id: 'open-capture', result: 'met' }, { id: 'open-capture', result: 'met' }] }), /repeats/)
  refused(sample({ goals: [{ id: 'open-capture', result: 'passed' }] }), /result/)
  refused(sample({ goals: [{ id: 'open-capture', result: 'not_met' }] }), /result/)
  refused(sample({ goals: [] }), /1 to 50 goals/)
  refused(sample({ goals: Array.from({ length: 51 }, () => ({ id: 'open-capture', result: 'met' })) }), /1 to 50 goals/)
  refused(sample({ version: 1.5 }), /plain whole number/)
  refused(sample({ version: '1' }), /version/)
  refused(sample({ version: 0 }), /version/)
  refused(sample({ version: 2 }), /version 2 of the lab, but this Kit has version 1/)
  refused(JSON.stringify(sample()).replace('"version":1', '"version":1.0'), /plain whole number/)
  refused(JSON.stringify(sample()).replace('"version":1', '"version":1e0'), /plain whole number/)
  // a key shown in a message carries no hidden characters
  const shown = read({ ...sample(), ['x\u202ey\u200b']: 1 }).problems.join(' ')
  assert.ok(shown.includes('"xy"') && !/[\u202e\u200b]/.test(shown), shown)
  for (const d of ['2026-12-17', '2026-12-17T20:00:00+01:00', '2026-12-17t20:00:00z', '2026-02-30T00:00:00Z', '2026-12-17T24:00:00Z', '2027-06-01T00:00:00Z', '1999-12-31T23:59:59Z', 1797000000]) refused(sample({ date: d }), /date/)
  for (const f of ['two\nlines', 'tab\there', 'bidi \u202e text', 'zero\u200bwidth', 'line\u2028sep', ' padded ', '', 'x'.repeat(501)]) refused(sample({ feedback: f }), /feedback/)
  refused(sample({ goals: [{ id: 'open-capture', result: 'met', feedback: 'x'.repeat(281) }] }), /feedback/)
  refused(sample({ goals: [{ id: 'open-capture', result: 'met', feedback: 7 }] }), /feedback/)
  // not JSON, or JSON that isn't strict
  refused('{"haxLabResult":1,"haxLabResult":1}', /twice/)
  refused(`${JSON.stringify(sample()).slice(0, -1)},"lab":"log-reading"}`, /twice/)
  refused("{'a':1}", /JSON/)
  refused('[]', /one JSON object/)
  refused('null', /one JSON object/)
  refused(`\ufeff${JSON.stringify(sample())}`, /byte order mark/)
  refused(JSON.stringify(sample()) + ' x', /JSON/)
  // too big, or not UTF-8
  refused(JSON.stringify(sample({ feedback: 'x'.repeat(RESULT_MAX_BYTES) })), /bigger than 16 KB/)
  assert.ok(/UTF-8/.test(readResultFile(new Uint8Array([0x7b, 0xff, 0x7d]), CATALOG).problems[0]))
  assert.equal(readResultFile(null, CATALOG).result, null)
})

test('the date rule', () => {
  assert.equal(rfc3339UtcProblem('2026-12-17T20:00:00Z', NOW), '')
  assert.equal(rfc3339UtcProblem('2026-12-17T20:00:00.123Z', NOW), '')
  assert.equal(rfc3339UtcProblem('2024-02-29T00:00:00Z', NOW), '')
  assert.notEqual(rfc3339UtcProblem('2025-02-29T00:00:00Z', NOW), '')
  assert.notEqual(rfc3339UtcProblem('2026-12-17T20:00:60Z', NOW), '')
})

// a valid result file for any library lab, with any of its goals
const libraryLab = fc.constantFrom(...CATALOG.filter((l) => (l.kind === 'mission' ? l.milestones : l.goals).length))
const plainLine = (max) => fc.string({ minLength: 1, maxLength: max, unit: fc.constantFrom(...'abc XYZ 019.,:!?é—'.split('')) }).filter((s) => s.trim() === s && s.trim().length > 0)
const validFile = libraryLab.chain((l) => {
  const ids = (l.kind === 'mission' ? l.milestones : l.goals).map((g) => g.id)
  return fc.record({
    goals: fc.uniqueArray(fc.constantFrom(...ids), { minLength: 1, maxLength: ids.length }).chain((gs) => fc.tuple(...gs.map((id) => fc.record({ id: fc.constant(id), result: fc.constantFrom(...RESULTS), feedback: plainLine(280) }, { requiredKeys: ['id', 'result'] })))),
    feedback: fc.option(plainLine(500), { nil: undefined }),
    version: fc.integer({ min: 1, max: Number.isInteger(l.version) ? l.version : 1 }),
    date: fc.date({ min: new Date('2000-01-01T00:00:00Z'), max: new Date(NOW), noInvalidDate: true }).map((d) => d.toISOString().replace(/\.000Z$/, 'Z')),
  }).map((x) => ({ haxLabResult: 1, reportedBy: 'cyberAlfred', lab: l.id, version: x.version, date: x.date, goals: x.goals, ...(x.feedback === undefined ? {} : { feedback: x.feedback }) }))
})

test('fuzz: every valid file is read back as it was (seed 3310)', () => {
  fc.assert(fc.property(validFile, (f) => {
    const r = read(f)
    assert.deepEqual(r.problems, [])
    assert.equal(r.result.lab, f.lab)
    assert.deepEqual(r.result.goals, f.goals.map((g) => ({ id: g.id, result: g.result, feedback: g.feedback || '' })))
    // not_checked stays not_checked: never turned into not_yet
    for (const [i, g] of f.goals.entries()) if (g.result === 'not_checked') assert.equal(r.result.goals[i].result, 'not_checked')
  }), fuzzConfig(3310))
})

test('fuzz: an unknown field anywhere is refused (seed 3311)', () => {
  const key = fc.string({ minLength: 1, maxLength: 12 })
  fc.assert(fc.property(validFile, key, fc.jsonValue({ maxDepth: 2 }), fc.boolean(), (f, k, v, inGoal) => {
    const allowed = inGoal ? RESULT_GOAL_FIELDS : RESULT_FIELDS
    fc.pre(!allowed.includes(k))
    const g = structuredClone(f)
    if (inGoal) g.goals[0][k] = v
    else g[k] = v
    assert.equal(read(g).result, null)
  }), fuzzConfig(3311))
})

test('fuzz: any value in any field never throws, and passes only if it fits (seed 3312)', () => {
  const path = fc.constantFrom(...RESULT_FIELDS.map((k) => [k]), ['goals', 0, 'id'], ['goals', 0, 'result'], ['goals', 0, 'feedback'])
  fc.assert(fc.property(validFile, path, fc.jsonValue({ maxDepth: 3 }), (f, p, v) => {
    const g = structuredClone(f)
    let o = g
    for (const k of p.slice(0, -1)) o = o[k]
    o[p[p.length - 1]] = v
    const r = read(g)
    if (r.result) {
      assert.ok(RESULTS.includes(r.result.goals[0].result))
      assert.ok(CATALOG.some((l) => l.id === r.result.lab))
      assert.ok(Number.isInteger(r.result.version))
      assert.equal(rfc3339UtcProblem(r.result.date, NOW), '')
    }
  }), fuzzConfig(3312))
})

test('fuzz: any bytes or text never throw (seed 3313)', () => {
  fc.assert(fc.property(fc.uint8Array({ maxLength: 400 }), (b) => { readResultFile(b, CATALOG) }), fuzzConfig(3313))
  fc.assert(fc.property(fc.string({ maxLength: 400 }), (s) => { readResultFile(s, CATALOG) }), fuzzConfig(3314))
  fc.assert(fc.property(validFile, fc.integer({ min: 0, max: 400 }), fc.string({ maxLength: 4 }), (f, at, ins) => {
    const t = JSON.stringify(f)
    readResultFile(t.slice(0, at) + ins + t.slice(at), CATALOG, { now: NOW })
  }), fuzzConfig(3315))
})

test('fuzz: the strict JSON parser agrees with JSON.parse, and refuses repeated keys (seed 3320)', () => {
  const same = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b))
  fc.assert(fc.property(fc.jsonValue({ maxDepth: 4 }), fc.boolean(), (v, pretty) => {
    const t = JSON.stringify(v, null, pretty ? 2 : 0)
    same(parseStrictJson(t, 8), JSON.parse(t))
  }), fuzzConfig(3320))
  fc.assert(fc.property(fc.string({ maxLength: 60 }), (s) => {
    let mine
    try { mine = parseStrictJson(s) } catch { return }
    same(mine, JSON.parse(s))
  }), fuzzConfig(3321))
  fc.assert(fc.property(fc.string({ maxLength: 8 }), fc.jsonValue({ maxDepth: 1 }), fc.jsonValue({ maxDepth: 1 }), (k, a, b) => {
    const t = `{${JSON.stringify(k)}:${JSON.stringify(a)},${JSON.stringify(k)}:${JSON.stringify(b)}}`
    assert.throws(() => parseStrictJson(t), SyntaxError)
  }), fuzzConfig(3322))
  // no prototype: __proto__ is only a key
  const o = parseStrictJson('{"__proto__":{"x":1}}')
  assert.equal(Object.getPrototypeOf(o), null)
  assert.equal(({}).x, undefined)
  assert.throws(() => parseStrictJson('[[[[[[[[[[1]]]]]]]]]]', 8), /deep/)
})

// ---------------------------------------------------------------- kept in the browser, apart from the kit's own results

function fakeWindow() {
  const data = new Map()
  return { data, localStorage: { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) } }
}

test('a report is kept under its own key, and never changes the kit\'s checked results', () => {
  const win = fakeWindow()
  // the kit's own progress first: nothing answered yet
  progress.save(progress.recordCheck(progress.empty(), LAB, { results: { 'open-capture': { status: 'not_yet', how: 'answer' } }, score: 0 }), win)
  const before = win.data.get(progress.PROGRESS_KEY)
  const all = sample({ goals: GOALS.map((id) => ({ id, result: 'met', feedback: 'cyberAlfred saw this goal done in your recording.' })) })
  const r = read(all).result
  const { labs: saved, kept } = store.add(r, CATALOG, win, new Date('2026-12-17T21:00:00Z'))
  assert.equal(kept, true)
  assert.deepEqual(Object.keys(saved), [ID])
  assert.equal(saved[ID].added, '2026-12-17T21:00:00.000Z')
  assert.ok(win.data.has(store.CYBERALFRED_KEY))
  assert.notEqual(store.CYBERALFRED_KEY, progress.PROGRESS_KEY)
  // the kit's record is byte for byte the same: a cyberAlfred "met" answers nothing
  assert.equal(win.data.get(progress.PROGRESS_KEY), before)
  assert.equal(progress.load(win).labs[ID].goals['open-capture'].status, 'not_yet')
  for (const id of GOALS.slice(1)) assert.equal(progress.load(win).labs[ID].goals[id], undefined)
  // a newer file replaces the lab's report; remove and clear
  store.add(read(sample()).result, CATALOG, win)
  assert.equal(store.load(CATALOG, win)[ID].goals.length, 2)
  assert.deepEqual(Object.keys(store.remove(ID, CATALOG, win)), [])
  store.add(r, CATALOG, win)
  store.clear(win)
  assert.deepEqual(store.load(CATALOG, win), {})
})

test('what is stored is checked again when read: tampered reports are dropped', () => {
  const win = fakeWindow()
  store.add(read(sample()).result, CATALOG, win)
  const raw = JSON.parse(win.data.get(store.CYBERALFRED_KEY))
  for (const bad of [
    (x) => { x.labs[ID].goals[0].result = 'passed' },
    (x) => { x.labs[ID].lab = 'log-reading' },
    (x) => { x.labs[ID].goals.push({ id: 'nope', result: 'met' }) },
    (x) => { x.labs[ID].feedback = '<img src=x onerror=alert(1)>\n' },
    (x) => { x.labs['not-a-lab'] = { ...x.labs[ID], lab: 'not-a-lab' }; delete x.labs[ID] },
    (x) => { x.version = 2 },
  ]) {
    const y = structuredClone(raw)
    bad(y)
    win.data.set(store.CYBERALFRED_KEY, JSON.stringify(y))
    assert.deepEqual(store.load(CATALOG, win), {})
  }
  const fresh = fakeWindow()
  fresh.data.set(store.CYBERALFRED_KEY, '{not json')
  assert.deepEqual(store.load(CATALOG, fresh), {})
  // blocked storage: the page's own copy
  const blocked = { get localStorage() { throw new Error('blocked') } }
  assert.equal(store.add(read(sample()).result, CATALOG, blocked).kept, false, 'the page says it is kept only while it is open')
  const full = fakeWindow()
  full.localStorage.setItem = () => { throw new Error('QuotaExceededError') }
  assert.equal(store.add(read(sample()).result, CATALOG, full).kept, false)
  assert.deepEqual(Object.keys(store.load(CATALOG, blocked)), [ID])
})

test('My progress shows the file as text only, labelled, with a preview before anything is added', () => {
  const js = fs.readFileSync(path.join(repo, 'labs/progress/progress.js'), 'utf8')
  const html = fs.readFileSync(path.join(repo, 'labs/progress/index.html'), 'utf8')
  assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/.test(js), 'text only')
  assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon|WebSocket/.test(js), 'nothing is uploaded')
  for (const s of ['Add to my progress', 'Cancel', 'Reported by cyberAlfred', 'Practice, not a grade', 'Not checked', 'RESULT_MAX_BYTES', 'readResultFile']) assert.ok(js.includes(s), s)
  assert.ok(/never uploaded/.test(html) && /Load a result file/.test(html) && /practice, not a grade/.test(html))
  assert.match(html, /<label class="secondary file-button">Load a result file<input type="file" id="ca-file"/)
})
