// Phase 2, make it easy to add a lab: npm run new:lab, npm run check:lab, the
// web tool header check, the guide's worked examples, and the review rules
// (docs/add-your-lab.md). Every lab here is made in a temporary folder: no
// sample lab is left in catalog/.
//
// Property tests follow PRAW 4e5b2533 (untrusted input, fixed seeds): set
// FUZZ_SEED / FUZZ_RUNS to hunt.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import yaml from 'js-yaml'
import fc from 'fast-check'
import { askMissing, createLab, existingIds, FLAGS, newLabProblems, parseNewLabArgs, starterPageHtml } from '../tools/lab-tools/new-lab.js'
import { checkAll, checkLab, report } from '../tools/lab-tools/check-lab.js'
import { allowsEveryHttpsSite, checkToolOnline, embedVerdict, frameAncestors } from '../tools/lab-tools/tool-headers.js'
import {
  LAB_ID, LAB_ID_MAX, PAGE_HAX_ELEMENTS, PAGE_HTML_ELEMENTS, PAGE_SECTIONS, httpsProblem, labIdProblem, pageHtmlProblems, pageUrlProblem, readTags, toolUrlProblem,
} from '../labs/shared/catalog-validate.js'
import { labToExercise, toolAddress } from '../src/convert-lab.js'
import { CATALOG } from '../src/data/catalog.js'
import { LAB_PAGES } from '../src/data/lab-pages.js'
import { KIT_OWN_LABS, LAB_IDS, PRESETS, labsForGoal } from '../src/kit.js'
import { defaultLabs } from '../src/lab-kit/lab-kit.js'
import { labPageTemplateHtml } from '../src/lab-page-template.js'
import { HAX_ELEMENTS, HTML_ELEMENTS } from './_helpers.js'

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const fuzzConfig = (seed) => ({ seed: Number(process.env.FUZZ_SEED || seed), numRuns: Number(process.env.FUZZ_RUNS || 200) })
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'lab-tools-'))
const TODAY = '2026-12-17'
const flagsFor = (id, connection, extra = []) => ['--id', id, '--title', 'A practice lab', '--connection', connection, '--author', 'Ada Lovelace', '--license-apache', ...(connection === 'window' ? ['--tool-url', 'https://tool.example.org/'] : []), ...extra]
const make = (root, argv) => createLab(root, parseNewLabArgs(argv).values, { yaml, today: TODAY })
const read = (root, rel) => fs.readFileSync(path.join(root, rel), 'utf8')
const write = (root, rel, body) => fs.writeFileSync(path.join(root, rel), body)
const messages = (r) => r.problems.map((p) => `${p.file}: ${p.message}`).join('\n')

// ---------------------------------------------------------------- the guide's worked examples

const GUIDE = fs.readFileSync(path.join(repo, 'docs/add-your-lab.md'), 'utf8')
/** The new:lab command and the files of each worked example in the guide. */
function guideExamples() {
  const files = {}
  for (const m of GUIDE.matchAll(/\*\*`(catalog\/[^`]+)`\*\*\n\n```[a-z]*\n([\s\S]*?)\n```/g)) files[m[1]] = `${m[2]}\n`
  const commands = [...GUIDE.matchAll(/^npm run new:lab -- (.+)$/gm)].map((m) => [...m[1].matchAll(/"([^"]*)"|(\S+)/g)].map((x) => x[1] ?? x[2]))
  return { files, commands }
}
/** A temp repository with the guide's examples made the way the guide says. */
async function guideRoot() {
  const root = tmp()
  const { files, commands } = guideExamples()
  for (const argv of commands) {
    const id = argv[argv.indexOf('--id') + 1]
    if (existingIds(root).has(id)) continue // step 1 and the page example are the same lab
    const made = await make(root, argv)
    assert.deepEqual(made.problems, [], argv.join(' '))
  }
  for (const [rel, body] of Object.entries(files)) write(root, rel, body)
  // node scripts/convert-catalog.mjs
  for (const rel of Object.keys(files).filter((f) => f.endsWith('lab.yaml'))) write(root, rel.replace('lab.yaml', 'exercise.html'), labToExercise(yaml.load(read(root, rel), { schema: yaml.JSON_SCHEMA })))
  return root
}

test('the guide: one worked example per connection, and each passes check:lab --all as written', async () => {
  const { files, commands } = guideExamples()
  const labs = Object.keys(files).filter((f) => f.endsWith('lab.yaml')).map((f) => yaml.load(files[f], { schema: yaml.JSON_SCHEMA }))
  assert.deepEqual(labs.map((l) => l.connection).sort(), ['page', 'program', 'window'])
  assert.equal(Object.keys(files).filter((f) => f.endsWith('page.html')).length, 3, 'each example shows its page.html')
  assert.ok(commands.length >= 3)
  const root = await guideRoot()
  const results = await checkAll(root, { strict: true })
  assert.equal(results.length, 3)
  for (const r of results) assert.deepEqual(r.problems, [], `${r.id}:\n${messages(r)}`)
  // no sample lab is left in the library
  for (const l of labs) assert.ok(!CATALOG.some((c) => c.id === l.id), `${l.id} is one of the guide's examples, and it is in catalog/. Examples are not library labs: give your lab its own id.`)
})

test('the guide covers what it must, and README links it', () => {
  for (const h of ['## What a lab is', '## From nothing to a pull request', '## The least a lab must do', '## Example: a page lab', '## Example: a window lab', '## Example: a program lab', '## How a lab is reviewed']) assert.ok(GUIDE.includes(h), h)
  assert.match(GUIDE, /https:\/\/github\.com\/haxtheweb\/lab-schema\/blob\/main\/SPEC\.md/, 'links the merged lab spec')
  assert.match(GUIDE, /\/\.well-known\/lab-supplier\.json/)
  assert.match(GUIDE, /hax-lab-protocol\.md/)
  assert.match(GUIDE, /docs\/result-file\.md/, 'points at where the result file will be documented')
  assert.match(fs.readFileSync(path.join(repo, 'README.md'), 'utf8'), /docs\/add-your-lab\.md/)
  assert.match(fs.readFileSync(path.join(repo, 'docs/adding-a-lab.md'), 'utf8'), /add-your-lab\.md/, 'the old page points to the guide')
  for (const h of ['## The library entry', '## The lab page', '## A program lab', '## 1. Write the lab in HAX', '## 2. Copy it into the catalog', '## 3. Check it', '## A new tool', '## A lab for one Kit only']) assert.ok(fs.readFileSync(path.join(repo, 'docs/adding-a-lab.md'), 'utf8').includes(h), `old anchor kept: ${h}`)
})

// ---------------------------------------------------------------- new:lab

test('new:lab flags: --name value and --name=value; unknown, repeated, empty and stray ones are problems', () => {
  assert.deepEqual(parseNewLabArgs(['--id', 'a-b', '--title=A lab', '--license-apache']), { values: { id: 'a-b', title: 'A lab', 'license-apache': true }, problems: [] })
  const one = (argv, re) => {
    const { problems } = parseNewLabArgs(argv)
    assert.equal(problems.length, 1, `${argv.join(' ')}: ${problems.join(' | ')}`)
    assert.match(problems[0], re)
  }
  one(['--colour', 'red'], /^--colour is not a flag new:lab knows/)
  one(['--id', 'a', '--id', 'b'], /^--id is given twice/)
  one(['--id'], /^--id needs a value/)
  one(['--id', '--title', 'x'], /^--id needs a value/)
  one(['--help=yes'], /^--help takes no value/)
  one(['lonely'], /is not a flag/)
  one(['--title='], /^--title is empty/)
})

test('new:lab says what is missing or wrong, in plain words', () => {
  const ok = parseNewLabArgs(flagsFor('a-lab', 'page')).values
  assert.deepEqual(newLabProblems(ok), [])
  const one = (patch, re) => {
    const p = newLabProblems({ ...ok, ...patch })
    assert.ok(p.some((x) => re.test(x)), `${JSON.stringify(patch)}: ${p.join(' | ')}`)
  }
  one({ id: undefined }, /^--id is missing/)
  one({ id: 'Bad_Id' }, /^--id must be lower case letters/)
  one({ id: 'a'.repeat(65) }, /^--id is too long/)
  one({ title: undefined }, /^--title is missing/)
  one({ title: 'two\nlines' }, /^--title holds a control character/)
  one({ connection: 'iframe' }, /^--connection must be page, window or program/)
  one({ kind: 'quest' }, /^--kind must be skill or mission/)
  one({ author: undefined }, /^--author is missing/)
  one({ 'license-apache': undefined }, /^Say the lab's licence/)
  one({ license: 'GPL-3.0' }, /^Give --license or --license-apache, not both/)
  one({ 'license-apache': undefined, license: 'CC-BY-ND-4.0' }, /is not one the library takes/)
  one({ 'tool-url': 'https://x.example.org/' }, /^--tool-url is only for a window lab/)
  one({ connection: 'window' }, /^--tool-url is missing/)
  for (const [u, re] of [['http://x.example.org/', /must start with https/], ['https://localhost/', /this computer or a local network/], ['https://a:b@x.example.org/', /user name or password/], ['https://x.example.org/.well-known/lab-supplier.json', /a \.well-known file/], ['notanaddress', /is not a web address/]]) one({ connection: 'window', 'tool-url': u }, re)
  // the licence is never assumed: no flag, no licence
  assert.ok(newLabProblems({ ...ok, 'license-apache': undefined }).length === 1)
})

test('new:lab writes a lab that passes check:lab, for every connection and kind', async () => {
  const root = tmp()
  for (const [id, connection, extra] of [['a-page', 'page', []], ['a-window', 'window', []], ['a-program', 'program', []], ['a-mission', 'page', ['--kind', 'mission']], ['a-licensed', 'page', ['--license', 'CC-BY-4.0']]]) {
    const argv = flagsFor(id, connection, extra).filter((x) => !(extra.includes('--license') && x === '--license-apache'))
    const made = await make(root, argv)
    assert.deepEqual(made.problems, [], id)
    const group = extra.includes('mission') ? 'missions' : 'skills'
    assert.deepEqual(made.written.sort(), ['exercise.html', 'lab.yaml', 'lineage.json', 'page.html'].map((f) => `catalog/${group}/${id}/${f}`))
    const lab = yaml.load(read(root, `catalog/${group}/${id}/lab.yaml`), { schema: yaml.JSON_SCHEMA })
    for (const k of ['id', 'kind', 'title', 'summary', 'level', 'minutes', 'tool', 'connection', 'needs', 'version', 'author', 'license', 'pages', 'instructions']) assert.ok(Object.hasOwn(lab, k), `${id}: ${k}`)
    assert.equal(lab.version, 1)
    assert.equal(lab.pages, 'html')
    assert.equal(lab.license, extra.includes('--license') ? 'CC-BY-4.0' : 'Apache-2.0')
    assert.equal(lab.tool, connection === 'window' ? 'web' : 'none')
    const r = await checkLab(root, id)
    assert.deepEqual(r.problems, [], `${id}:\n${messages(r)}`)
    assert.ok(r.warnings.length > 0, `${id}: the starter text is flagged`)
    // with --all (strict), starter text is the only thing left to do
    const strict = await checkLab(root, id, { strict: true })
    assert.ok(strict.problems.length > 0 && strict.problems.every((p) => /starter text/.test(p.message)), `${id}:\n${messages(strict)}`)
  }
  const program = read(root, 'catalog/skills/a-program/page.html')
  assert.match(program, /<h3>Set it up<\/h3>/)
  assert.match(program, /<h3>Open the lab<\/h3>/)
  assert.doesNotMatch(read(root, 'catalog/skills/a-page/page.html'), /Set it up/)
})

test('new:lab refuses an existing or invalid id, and never overwrites', async () => {
  const root = tmp()
  assert.deepEqual((await make(root, flagsFor('taken', 'page'))).problems, [])
  const before = read(root, 'catalog/skills/taken/lab.yaml')
  const again = await make(root, flagsFor('taken', 'program', ['--kind', 'mission']))
  assert.match(again.problems[0], /^A lab with the id taken already exists/)
  assert.deepEqual(again.written, [])
  assert.ok(!fs.existsSync(path.join(root, 'catalog/missions/taken')), 'not made as a mission either')
  assert.equal(read(root, 'catalog/skills/taken/lab.yaml'), before)
  // a folder someone left there, without a lab.yaml: still refused, untouched
  fs.mkdirSync(path.join(root, 'catalog/skills/left-over'), { recursive: true })
  write(root, 'catalog/skills/left-over/notes.txt', 'mine')
  assert.match((await make(root, flagsFor('left-over', 'page'))).problems[0], /already exists/)
  assert.deepEqual(fs.readdirSync(path.join(root, 'catalog/skills/left-over')), ['notes.txt'])
  for (const bad of ['Upper', 'under_score', '-lead', 'trail-', 'double--dash', 'a'.repeat(LAB_ID_MAX + 1), '../escape', 'a/b', '']) {
    const r = await make(root, flagsFor(bad || 'x', 'page').map((x) => (x === 'x' ? '' : x)))
    assert.ok(r.problems.length > 0, bad)
    assert.deepEqual(r.written, [], bad)
  }
  assert.ok(!fs.existsSync(path.join(root, 'escape')) && !fs.existsSync(path.join(root, 'catalog/escape')))
})

test('new:lab in a terminal asks for what is missing, and never assumes a licence', async () => {
  const answers = ['', 'asked-lab', 'Asked lab', 'window', 'https://tool.example.org/', 'Ada', '', '  ', 'MIT']
  const asked = []
  const values = await askMissing({}, async (q) => { asked.push(q); return answers.shift() })
  assert.deepEqual(values, { id: 'asked-lab', title: 'Asked lab', connection: 'window', 'tool-url': 'https://tool.example.org/', author: 'Ada', license: 'MIT' })
  assert.equal(asked.filter((q) => /^Licence/.test(q)).length, 3, 'an empty licence asks again')
  const given = await askMissing({ id: 'x', title: 't', connection: 'page', author: 'a', 'license-apache': true }, async () => assert.fail('nothing to ask'))
  assert.equal(given.license, undefined)
})

test('new:lab and check:lab from the command line: exit codes, and no terminal means flags', () => {
  const root = tmp()
  const run = (script, args) => spawnSync(process.execPath, [path.join(repo, 'scripts', script), ...args], { encoding: 'utf8', input: '' })
  let r = run('new-lab.mjs', ['--root', root, '--id', 'cli-lab'])
  assert.equal(r.status, 2)
  assert.match(r.stderr, /--title is missing/)
  assert.match(r.stderr, /Say the lab's licence/)
  r = run('new-lab.mjs', ['--root', root, ...flagsFor('cli-lab', 'page')])
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /wrote catalog\/skills\/cli-lab\/lab\.yaml/)
  assert.equal(run('new-lab.mjs', ['--root', root, ...flagsFor('cli-lab', 'page')]).status, 1)
  assert.equal(run('new-lab.mjs', ['--nope']).status, 2)
  r = run('check-lab.mjs', ['--root', root, 'cli-lab'])
  assert.equal(r.status, 0, r.stdout)
  assert.match(r.stdout, /Before you open a pull request/)
  r = run('check-lab.mjs', ['--root', root, '--all'])
  assert.equal(r.status, 1, 'starter text fails --all')
  assert.match(r.stdout, /starter text/)
  assert.equal(run('check-lab.mjs', ['--root', root, 'no-such-lab']).status, 1)
  assert.equal(run('check-lab.mjs', ['--root', root]).status, 2)
  assert.equal(run('check-lab.mjs', ['--root', root, '--bogus', 'cli-lab']).status, 2)
})

test('property: new:lab flags round-trip, and parsing never throws or invents a flag', () => {
  const value = fc.string({ minLength: 1, maxLength: 40 }).filter((s) => s.trim() && !s.startsWith('--'))
  const flags = fc.record({ id: value, title: value, connection: value, kind: value, author: value, license: value, 'tool-url': value }, { requiredKeys: [] })
  fc.assert(fc.property(flags, fc.array(fc.boolean(), { minLength: 7, maxLength: 7 }), (v, eqs) => {
    const argv = Object.entries(v).flatMap(([k, x], i) => (eqs[i] ? [`--${k}=${x}`] : [`--${k}`, x]))
    assert.deepEqual(parseNewLabArgs(argv), { values: { ...v }, problems: [] })
  }), fuzzConfig(2201))
  fc.assert(fc.property(fc.array(fc.oneof(fc.string(), fc.constantFrom(...Object.keys(FLAGS).map((f) => `--${f}`), '--', '--=', '---x')), { maxLength: 12 }), (argv) => {
    const { values, problems } = parseNewLabArgs(argv)
    assert.ok(Array.isArray(problems))
    for (const k of Object.keys(values)) assert.ok(Object.hasOwn(FLAGS, k), k)
  }), fuzzConfig(2202))
})

test('property: lab ids are lower case words joined by single dashes, inside lab-schema\'s id rule', () => {
  const LAB_SCHEMA_ID = /^[a-z0-9][a-z0-9-]{0,63}$/
  const word = fc.stringMatching(/^[a-z0-9]{1,8}$/)
  const good = fc.array(word, { minLength: 1, maxLength: 6 }).map((w) => w.join('-')).filter((s) => s.length <= LAB_ID_MAX)
  fc.assert(fc.property(good, (id) => {
    assert.equal(labIdProblem(id), '', id)
    assert.match(id, LAB_SCHEMA_ID)
  }), fuzzConfig(2203))
  const bad = fc.oneof(
    good.map((s) => `${s}-`), good.map((s) => `-${s}`), good.map((s) => s.replace(/^./, (c) => c.toUpperCase())).filter((s) => /[A-Z]/.test(s)),
    fc.tuple(good, good).map(([a, b]) => `${a}--${b}`), fc.tuple(good, good).map(([a, b]) => `${a}_${b}`), fc.tuple(good, good).map(([a, b]) => `${a}/${b}`),
    fc.string({ minLength: LAB_ID_MAX + 1, maxLength: 90 }).map((s) => s.replace(/[^a-z]/g, 'a')),
    fc.string().filter((s) => !LAB_ID.test(s) || s.length > LAB_ID_MAX),
  )
  fc.assert(fc.property(bad, (id) => assert.notEqual(labIdProblem(id), '', id)), fuzzConfig(2204))
})

// ---------------------------------------------------------------- check:lab, each message

test('check:lab: each problem names its file and says what to do', async () => {
  const fresh = async () => {
    const root = await guideRoot()
    return { root, at: (f) => `catalog/skills/count-failed-sign-ins/${f}` }
  }
  const expect = async (mutate, file, re, opts = {}) => {
    const { root, at } = await fresh()
    const id = (await mutate(root, at)) || 'count-failed-sign-ins'
    const r = await checkLab(root, id, opts)
    const hit = r.problems.find((p) => re.test(p.message))
    assert.ok(hit, `${re}:\n${messages(r)}`)
    if (file) assert.equal(hit.file, typeof file === 'function' ? file(at) : file, `${re}: file`)
    assert.match(report(r), /^FAIL /)
  }
  const edit = (root, rel, fn) => write(root, rel, fn(read(root, rel)))
  // where it lives
  await expect(() => 'Not_An_Id', '(the id you gave)', /^The lab id must be lower case letters/)
  await expect(() => 'no-such-lab', 'catalog/skills/no-such-lab/lab.yaml', /^There is no lab no-such-lab/)
  await expect((root, at) => edit(root, at('lab.yaml'), (s) => s.replace('kind: skill', 'kind: [skill')), (at) => at('lab.yaml'), /^lab\.yaml is not valid YAML near line \d+/)
  await expect((root, at) => edit(root, at('lab.yaml'), (s) => s.replace('id: count-failed-sign-ins', 'id: other-id')), (at) => at('lab.yaml'), /^id in lab\.yaml is "other-id", but the folder is count-failed-sign-ins/)
  await expect((root, at) => edit(root, at('lab.yaml'), (s) => s.replace('kind: skill', 'kind: mission')), (at) => at('lab.yaml'), /belongs in catalog\/missions\/count-failed-sign-ins/)
  // the library rules, from catalog-validate
  await expect((root, at) => edit(root, at('lab.yaml'), (s) => s.replace('connection: page\n', '')), (at) => at('lab.yaml'), /^connection is missing\. Say how/)
  await expect((root, at) => edit(root, at('lab.yaml'), (s) => s.replace("answer_sha256: ['7d91", "answer_sha256: ['xx")), (at) => at('lab.yaml'), /answer_sha256 must be sha256 hex\. Make one per accepted answer: node scripts\/hash-answer\.mjs count-failed-sign-ins/)
  await expect((root, at) => edit(root, at('lab.yaml'), (s) => s.replace('tool: none', 'tool: web\ntool_url: "http://tool.example.org/"').replace('connection: page', 'connection: window')), (at) => at('lab.yaml'), /^tool_url must start with https:\/\//)
  await expect((root, at) => edit(root, at('lab.yaml'), (s) => s.replace('tool: none', 'tool: web').replace('connection: page', 'connection: window')), (at) => at('lab.yaml'), /^tool_url is missing/)
  await expect((root, at) => edit(root, at('lab.yaml'), (s) => s.replace('tool: none', 'tool: none\ntool_url: "https://tool.example.org/"')), (at) => at('lab.yaml'), /^tool_url is only for a web tool/)
  await expect((root, at) => edit(root, at('lab.yaml'), (s) => s.replace('title: Count the failed attempts', 'title: Count the <b>failed</b> attempts')), (at) => at('lab.yaml'), /holds HTML/)
  await expect((root, at) => edit(root, at('lab.yaml'), (s) => s.replace('connection: page', 'connection: program').replace('needs: []', 'needs: ["A terminal"]').replace('pages: html', 'pages: generated')), (at) => at('lab.yaml'), /a generated page can't/)
  await expect((root, at) => edit(root, at('lab.yaml'), (s) => s.replace('evidence: answer\n    prompt: How many sign-in attempts failed?', 'evidence: terminal\n    match: "grep"').replace('connection: page', 'connection: program').replace('needs: []', 'needs: ["A terminal"]')), (at) => at('lab.yaml'), /a program lab takes back typed answers/)
  // lineage.json
  await expect((root, at) => fs.rmSync(path.join(root, at('lineage.json'))), (at) => at('lineage.json'), /^lineage\.json is missing/)
  await expect((root, at) => write(root, at('lineage.json'), '[{'), (at) => at('lineage.json'), /^lineage\.json is not valid JSON/)
  await expect((root, at) => edit(root, at('lineage.json'), (s) => s.replace(/\s*"date": "[^"]*",/, '')), (at) => at('lineage.json'), /^lineage\.json does not fit kit-schema's lineage/)
  await expect((root, at) => edit(root, at('lineage.json'), (s) => s.replace('"name": "Ada Lovelace"', '"name": "Someone Else"')), (at) => at('lineage.json'), /^author in lab\.yaml \(Ada Lovelace\) differs from lineage\.json/)
  // exercise.html
  await expect((root, at) => fs.rmSync(path.join(root, at('exercise.html'))), (at) => at('exercise.html'), /^exercise\.html is missing\. Make it from lab\.yaml: node scripts\/convert-catalog\.mjs/)
  await expect((root, at) => edit(root, at('lab.yaml'), (s) => s.replace('title: Count the failed attempts', 'title: Count the failures')), (at) => at('exercise.html'), /^exercise\.html is out of step with lab\.yaml/)
  await expect((root, at) => edit(root, at('exercise.html'), (s) => s.replace('</cyber-lab>', '<script>x()</script></cyber-lab>')), (at) => at('exercise.html'), /^exercise\.html holds <script>/)
  // fixtures
  await expect((root, at) => { fs.mkdirSync(path.join(root, at('fixtures'))); write(root, at('fixtures/fail.json'), '{') }, (at) => at('fixtures/fail.json'), /^is not valid JSON/)
  await expect((root, at) => { fs.mkdirSync(path.join(root, at('fixtures'))); write(root, at('fixtures/pass.json'), JSON.stringify({ evidence: { answers: { 'failed-count': '9' } }, expect: { met: ['failed-count'] } })) }, (at) => at('fixtures/pass.json'), /^expected failed-count met, got not_yet\. Fix the fixture/)
  // page.html
  await expect((root, at) => fs.rmSync(path.join(root, at('page.html'))), (at) => at('page.html'), /^page\.html is missing, and lab\.yaml says pages: html/)
  await expect((root, at) => edit(root, at('page.html'), (s) => s.replace('<h2>Hints</h2>', '<h2>Tips</h2>')), (at) => at('page.html'), /^page\.html has no "Hints" section/)
  await expect((root, at) => edit(root, at('page.html'), (s) => s.replace('<h2>Look back</h2>', '<h2>Look back</h2><h2>Look back</h2>')), (at) => at('page.html'), /^page\.html has the "Look back" heading 2 times/)
  await expect((root, at) => edit(root, at('page.html'), (s) => s.replace('<h2>Hints</h2>', '<h2>Hold</h2>').replace('<h2>What you need</h2>', '<h2>Hints</h2><h2>What you need</h2>')), (at) => at('page.html'), /^page\.html has its sections out of order/)
  await expect((root, at) => edit(root, at('page.html'), (s) => s.replace('<strong>In the page.</strong>', '<strong>A program on your computer.</strong>')), (at) => at('page.html'), /^page\.html "What you need" must say "In the page\."/)
  await expect((root, at) => edit(root, at('lab.yaml'), (s) => s.replace('needs: []', 'needs: ["A pen and paper"]')), (at) => at('page.html'), /^page\.html "What you need" must list "A pen and paper"/)
  await expect((root, at) => edit(root, at('page.html'), (s) => s.replace('<h2>Look back</h2>', '<p>That makes four.</p><h2>Look back</h2>')), (at) => at('page.html'), /^page\.html holds the answer to goal failed-count/)
  await expect((root, at) => edit(root, at('page.html'), (s) => s.replace('<h2>Look back</h2>', '<iframe-loader source="https://x.example.org/"></iframe-loader><h2>Look back</h2>')), (at) => at('page.html'), /^page\.html holds <iframe-loader>\. A lab page has no frame of its own/)
  await expect((root, at) => edit(root, at('page.html'), (s) => s.replace('<h2>Look back</h2>', '<video-player></video-player><h2>Look back</h2>')), (at) => at('page.html'), /^page\.html holds <video-player>, which a lab page may not use/)
  await expect((root, at) => edit(root, at('page.html'), (s) => s.replace('<h2>Look back</h2>', '<a href="javascript:alert(1)">x</a><h2>Look back</h2>')), (at) => at('page.html'), /uses javascript:, which a lab page may not/)
  await expect((root, at) => edit(root, at('page.html'), (s) => s.replace('<h2>Look back</h2>', '<p onmouseover="x()">x</p><h2>Look back</h2>')), (at) => at('page.html'), /has onmouseover=, an event handler/)
  await expect((root, at) => edit(root, at('page.html'), (s) => s.replace('<h2>Look back</h2>', '<p style="color:red">x</p><h2>Look back</h2>')), (at) => at('page.html'), /has style=\. Remove it/)
  await expect((root, at) => edit(root, at('page.html'), (s) => s.replace('<h2>Look back</h2>', '<!-- note --><h2>Look back</h2>')), (at) => at('page.html'), /holds an HTML comment/)
  await expect((root, at) => edit(root, at('page.html'), (s) => s.replace('<h2>Look back</h2>', '<p title="x>y</p><h2>Look back</h2>')), (at) => at('page.html'), /has a tag that can't be read/)
  // a program lab says how to open it, as steps
  {
    const root = await guideRoot()
    const at = 'catalog/skills/hash-a-word-terminal/page.html'
    edit(root, at, (s) => s.replace(/<ol>[\s\S]*?<\/ol>/g, '<p>Open it.</p>'))
    const r = await checkLab(root, 'hash-a-word-terminal')
    assert.ok(r.problems.some((p) => p.file === at && /"The lab" must say, as numbered steps/.test(p.message)), messages(r))
  }
  // starter text: a warning for one lab, a problem with --all
  {
    const root = await guideRoot()
    edit(root, 'catalog/skills/count-failed-sign-ins/page.html', (s) => s.replace('<h2>Look back</h2>', '<p>Replace with more.</p><h2>Look back</h2>'))
    const loose = await checkLab(root, 'count-failed-sign-ins')
    assert.deepEqual(loose.problems, [])
    assert.match(loose.warnings[0].message, /starter text/)
    assert.match(report(loose), /Before you open a pull request/)
    const strict = await checkLab(root, 'count-failed-sign-ins', { strict: true })
    assert.match(strict.problems[0].message, /starter text/)
  }
})

test('check:lab --online: one request, headers only, and a plain verdict', async () => {
  const root = await guideRoot()
  const id = 'decode-base64-cyberchef'
  const offline = await checkLab(root, id)
  assert.deepEqual(offline.problems, [])
  assert.match(offline.notes.join(' '), /--online/)
  assert.match(offline.notes.join(' '), /keyboard only/)
  const calls = []
  const fake = (status, headers = {}) => async (url, init) => {
    calls.push({ url, init })
    return { status, headers: new Headers(headers), body: { cancel: async () => {} } }
  }
  let r = await checkLab(root, id, { online: true, fetch: fake(200, { 'content-type': 'text/html' }) })
  assert.deepEqual(r.problems, [])
  assert.equal(calls.length, 1)
  assert.equal(calls[0].init.redirect, 'manual')
  assert.equal(calls[0].init.credentials, 'omit')
  assert.ok(calls[0].init.signal, 'a time limit')
  r = await checkLab(root, id, { online: true, fetch: fake(200, { 'x-frame-options': 'DENY' }) })
  assert.match(r.problems[0].message, /^tool_url: X-Frame-Options is DENY/)
  assert.equal(r.problems[0].file, `catalog/skills/${id}/lab.yaml`)
  r = await checkLab(root, id, { online: true, fetch: fake(302, { location: 'https://elsewhere.example.org/' }) })
  assert.match(r.problems[0].message, /redirects to another site \(https:\/\/elsewhere\.example\.org\)/)
  r = await checkLab(root, id, { online: true, fetch: fake(500) })
  assert.match(r.problems[0].message, /answered HTTP 500/)
  r = await checkLab(root, id, { online: true, fetch: async () => { throw Object.assign(new Error('t'), { name: 'TimeoutError' }) } })
  assert.match(r.problems[0].message, /did not answer within 10 seconds/)
  // same-origin redirects are followed, up to three
  let n = 0
  const hops = async (url) => (n++ < 2 ? { status: 301, headers: new Headers({ location: `/next${n}` }) } : { status: 200, headers: new Headers({}) })
  assert.deepEqual((await checkToolOnline('https://tool.example.org/', { fetch: hops })).problems, [])
  const loop = async () => ({ status: 301, headers: new Headers({ location: '/again' }) })
  assert.match((await checkToolOnline('https://tool.example.org/', { fetch: loop })).problems[0], /redirects more than 3 times/)
  // never fetched: an address that breaks the rules
  let fetched = false
  const r2 = await checkToolOnline('http://tool.example.org/', { fetch: async () => { fetched = true } })
  assert.equal(fetched, false)
  assert.match(r2.problems[0], /must start with https/)
})

// ---------------------------------------------------------------- the frame headers

test('frame headers: what blocks a frame on a HAX site, and what does not', () => {
  const v = (h) => embedVerdict(h)
  assert.equal(v({}).ok, true, 'no headers: any site may frame it')
  assert.equal(v({ 'x-frame-options': 'DENY' }).ok, false)
  assert.equal(v({ 'x-frame-options': 'sameorigin' }).ok, false)
  assert.equal(v({ 'x-frame-options': 'DENY, SAMEORIGIN' }).ok, false, 'contradicting values block')
  assert.equal(v({ 'x-frame-options': 'ALLOWALL' }).ok, true)
  assert.equal(v({ 'x-frame-options': 'ALLOW-FROM https://a.example' }).ok, true)
  assert.match(v({ 'x-frame-options': 'ALLOW-FROM https://a.example' }).notes[0], /ignored by browsers/)
  assert.equal(v({ 'content-security-policy': "frame-ancestors 'none'" }).ok, false)
  assert.equal(v({ 'content-security-policy': "frame-ancestors 'self'" }).ok, false)
  assert.equal(v({ 'content-security-policy': 'frame-ancestors https://school.example.edu' }).ok, false)
  assert.equal(v({ 'content-security-policy': 'frame-ancestors https:' }).ok, true)
  assert.equal(v({ 'content-security-policy': "default-src 'self'; frame-ancestors *" }).ok, true)
  assert.equal(v({ 'content-security-policy': "frame-ancestors https:; frame-ancestors 'none'" }).ok, true, 'only the first of a name counts')
  assert.equal(v({ 'content-security-policy': "frame-ancestors https:, frame-ancestors 'self'" }).ok, false, 'every policy is enforced')
  assert.equal(v({ 'content-security-policy': 'frame-ancestors https:', 'x-frame-options': 'DENY' }).ok, true, 'frame-ancestors overrides X-Frame-Options')
  assert.equal(v({ 'content-security-policy-report-only': "frame-ancestors 'none'" }).ok, true, 'report-only blocks nothing')
  assert.equal(v(new Headers({ 'X-Frame-Options': 'DENY' })).ok, false, 'a Headers object works too')
  assert.deepEqual(frameAncestors("script-src 'self'; FRAME-ANCESTORS HTTPS: 'self'"), [['https:', "'self'"]])
})

test('property: the header check never throws, and its verdict follows the specs', () => {
  const token = fc.constantFrom("'none'", "'self'", '*', 'https:', 'http:', 'https://*', 'https://a.example', "'unsafe-inline'", 'data:')
  const directive = fc.oneof(fc.tuple(fc.constantFrom('frame-ancestors', 'FRAME-ANCESTORS', 'default-src', 'script-src'), fc.array(token, { maxLength: 4 })).map(([n, s]) => [n, ...s].join(' ')), fc.string({ maxLength: 20 }))
  const policy = fc.array(directive, { maxLength: 4 }).map((d) => d.join('; '))
  const csp = fc.array(policy, { maxLength: 3 }).map((p) => p.join(', '))
  const xfo = fc.oneof(fc.constantFrom('', 'DENY', 'deny', 'SAMEORIGIN', 'ALLOWALL', 'DENY, SAMEORIGIN', 'ALLOW-FROM https://a.example'), fc.string({ maxLength: 20 }))
  fc.assert(fc.property(csp, xfo, fc.string({ maxLength: 30 }), (c, x, junk) => {
    const r = embedVerdict({ 'content-security-policy': c, 'x-frame-options': x, 'content-security-policy-report-only': junk })
    assert.equal(typeof r.ok, 'boolean')
    assert.equal(r.ok, r.problems.length === 0)
    const lists = frameAncestors(c)
    if (lists.length) {
      // X-Frame-Options is ignored; the verdict is every policy's frame-ancestors
      assert.equal(r.ok, lists.every(allowsEveryHttpsSite), `${c} | ${x}`)
    } else {
      const set = new Set(x.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean))
      const blocks = (set.size === 1 && (set.has('deny') || set.has('sameorigin'))) || (set.size > 1 && ['deny', 'sameorigin', 'allowall'].some((k) => set.has(k)))
      assert.equal(r.ok, !blocks, `${x}`)
    }
  }), fuzzConfig(2205))
  // a policy whose frame-ancestors is 'none' alone always blocks, whatever else is sent
  fc.assert(fc.property(csp, xfo, (c, x) => assert.equal(embedVerdict({ 'content-security-policy': `frame-ancestors 'none'${c ? `, ${c}` : ''}`, 'x-frame-options': x }).ok, false)), fuzzConfig(2206))
})

test('property: tool and page addresses: only public https, or a page in the same site', () => {
  const host = fc.domain()
  fc.assert(fc.property(host, fc.webPath(), (h, p) => {
    fc.pre(!/(^|\.)(localhost|local)$/.test(h))
    assert.equal(httpsProblem(`https://${h}${p}`), '')
    assert.notEqual(httpsProblem(`http://${h}${p}`), '')
    assert.notEqual(httpsProblem(`https://user:pw@${h}${p}`), '')
  }), fuzzConfig(2207))
  fc.assert(fc.property(fc.string({ maxLength: 60 }), (s) => {
    const why = pageUrlProblem(s)
    assert.equal(typeof why, 'string')
    // whatever the spelling, a javascript: or data: address is never let through
    if (/^\s*(j\s*a\s*v\s*a\s*s\s*c\s*r\s*i\s*p\s*t|data)\s*:/i.test(s.replace(/[\u0000-\u0020\u007f]/g, ''))) assert.notEqual(why, '', s)
  }), fuzzConfig(2208))
  for (const s of ['javascript:alert(1)', 'JaVaScRiPt:x', ' java\tscript:x', 'java&#x09;script:x', '&#106;avascript:x', 'data:text/html,x', 'vbscript:x', '//evil.example/']) assert.notEqual(pageUrlProblem(s), '', s)
  for (const s of ['https://a.example/', 'my-notebook', '#hints', 'mailto:a@b.example', '']) assert.equal(pageUrlProblem(s), '', s)
  assert.equal(toolUrlProblem('https://gchq.github.io/CyberChef/'), '')
  assert.equal(toolAddress({ tool: 'web', tool_url: 'https://gchq.github.io/CyberChef/' }), 'https://gchq.github.io/CyberChef/', 'a web tool keeps its own address')
})

test('property: reading a page\'s tags never throws, and whatever it can\'t read is a problem', () => {
  const piece = fc.oneof(fc.constantFrom('<p>', '</p>', '<a href="x">', '<a href=\'y\'>', '<br/>', '<h2>The lab</h2>', '<!--', '<!doctype html>', '<p title="a>b">', '<p "x">', '< p>', '3 < 4', '<', '>'), fc.string({ maxLength: 12 }))
  fc.assert(fc.property(fc.array(piece, { maxLength: 20 }).map((a) => a.join('')), (html) => {
    const r = readTags(html)
    assert.ok(Array.isArray(r.tags) && Array.isArray(r.problems))
    const p = pageHtmlProblems(html, { connection: 'page', needs: [] })
    assert.ok(Array.isArray(p) && p.every((x) => typeof x === 'string'))
  }), fuzzConfig(2209))
})

// ---------------------------------------------------------------- the library and its review

test('every catalog lab passes check:lab --all (precheck runs it too)', async () => {
  const results = await checkAll(repo, { strict: true })
  assert.equal(results.length, CATALOG.length)
  for (const r of results) assert.deepEqual(r.problems, [], `${r.id}:\n${messages(r)}`)
})

test('the compiled pages are the page.html files, as checked (CI runs no build)', () => {
  const html = CATALOG.filter((l) => l.pages === 'html')
  assert.deepEqual(Object.keys(LAB_PAGES).sort(), html.map((l) => l.id).sort())
  for (const l of html) {
    const file = path.join(repo, 'catalog', l.kind === 'mission' ? 'missions' : 'skills', l.id, 'page.html')
    assert.equal(LAB_PAGES[l.id], fs.readFileSync(file, 'utf8'), `${l.id}: run npm run build:catalog`)
    assert.deepEqual(pageHtmlProblems(LAB_PAGES[l.id], l), [], l.id)
  }
})

test('a page uses only the HAX blocks the kit writes, all in the pinned registry, and never a frame', () => {
  const registry = JSON.parse(fs.readFileSync(path.join(repo, 'vendor/hax-registry/wc-registry.json'), 'utf8'))
  for (const t of PAGE_HAX_ELEMENTS) {
    assert.ok(Object.hasOwn(registry, t), `${t} is in the pinned registry`)
    assert.ok(HAX_ELEMENTS.has(t), `${t} is one the kit writes`)
  }
  for (const t of PAGE_HTML_ELEMENTS) assert.ok(HTML_ELEMENTS.has(t), t)
  assert.ok(!PAGE_HAX_ELEMENTS.has('iframe-loader'))
  // the starter page is the shared layout's sections, in its order
  const order = (html) => PAGE_SECTIONS.map((s) => html.indexOf(`<h2>${s}</h2>`))
  for (const c of ['page', 'window', 'program']) {
    const html = starterPageHtml({ connection: c })
    assert.deepEqual(pageHtmlProblems(html, { connection: c, needs: c === 'program' ? ['Replace with the program, and where it comes from'] : [] }), [], c)
    assert.ok(order(html).every((x, i, a) => x > 0 && (i === 0 || x > a[i - 1])), c)
  }
  assert.ok(order(labPageTemplateHtml()).every((x, i, a) => x > 0 && (i === 0 || x > a[i - 1])), 'the same order as the template')
})

test('a new lab never changes what people get by default: only the kit\'s own labs are ticked', () => {
  for (const id of KIT_OWN_LABS) assert.ok(CATALOG.some((l) => l.id === id), `${id} is a catalog lab`)
  const ticked = [...PRESETS.flatMap((p) => p.labs), ...['linux', 'soc', 'crypto', 'everything'].flatMap(labsForGoal), ...defaultLabs(['beginner', 'intermediate', 'advanced'])]
  for (const id of ticked) assert.ok(KIT_OWN_LABS.includes(id), `${id} may be ticked`)
  assert.ok(LAB_IDS.every((id) => CATALOG.some((l) => l.id === id)))
})

test('outside labs arrive as pull requests: a review checklist, and no workflow that merges or publishes', () => {
  const tpl = fs.readFileSync(path.join(repo, '.github/pull_request_template.md'), 'utf8')
  for (const item of ['**Licence.**', '**No answers in pages.**', '**Needs are honest.**', '**Tool headers**', '**Accessibility.**']) assert.ok(tpl.includes(`- [ ] ${item}`), item)
  assert.match(fs.readFileSync(path.join(repo, 'CONTRIBUTING.md'), 'utf8'), /a person reviews each one/i)
  const dir = path.join(repo, '.github/workflows')
  for (const f of fs.readdirSync(dir)) {
    const body = fs.readFileSync(path.join(dir, f), 'utf8')
    assert.doesNotMatch(body, /pull_request_target|gh pr merge|auto-merge|automerge|enable-pull-request-automerge|git push|contents:\s*write|pull-requests:\s*write|vercel deploy|npm publish/i, `${f} only reads and tests`)
  }
})
