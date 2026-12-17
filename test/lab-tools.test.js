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
import { siteLeakProblems } from '../tools/lab-tools/site-leaks.js'
import { parseJson, plainProblem } from '../tools/lab-tools/plain-files.js'
import { labFilesMoved, webToolLink } from '../src/content/catalog-pages.js'
import { allowsEveryHttpsSite, checkToolOnline, embedVerdict, frameAncestors } from '../tools/lab-tools/tool-headers.js'
import {
  FILE_MAX_BYTES, LAB_ID, imageSourceProblem, pageTree, sectionAt, LAB_ID_MAX, PAGE_ATTRS, PAGE_HAX_ELEMENTS, fileNameProblem, registrableDomain, validateCatalog, PAGE_HTML_ELEMENTS, PAGE_SECTIONS, httpsProblem, labIdProblem, pageHtmlProblems, pageUrlProblem, readTags, toolUrlProblem,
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
const publicDns = async () => [{ address: '93.184.215.14', family: 4 }]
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
  assert.match(GUIDE, /\(result-file\.md\)/, 'links the result file format')
  assert.ok(fs.existsSync(path.join(repo, 'docs/result-file.md')), 'which is written')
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
  const lookup = publicDns
  const offline = await checkLab(root, id)
  assert.deepEqual(offline.problems, [])
  assert.match(offline.notes.join(' '), /--online/)
  assert.match(offline.notes.join(' '), /keyboard only/)
  const calls = []
  const fake = (status, headers = {}) => async (url, init) => {
    calls.push({ url, init })
    return { status, headers: new Headers(headers), body: { cancel: async () => {} } }
  }
  let r = await checkLab(root, id, { online: true, lookup, fetch: fake(200, { 'content-type': 'text/html' }) })
  assert.deepEqual(r.problems, [])
  assert.equal(calls.length, 1)
  assert.equal(calls[0].init.redirect, 'manual')
  assert.equal(calls[0].init.credentials, 'omit')
  assert.ok(calls[0].init.signal, 'a time limit')
  r = await checkLab(root, id, { online: true, lookup, fetch: fake(200, { 'x-frame-options': 'DENY' }) })
  assert.match(r.problems[0].message, /^tool_url: X-Frame-Options is DENY/)
  assert.equal(r.problems[0].file, `catalog/skills/${id}/lab.yaml`)
  r = await checkLab(root, id, { online: true, lookup, fetch: fake(302, { location: 'https://elsewhere.example.org/' }) })
  assert.match(r.problems[0].message, /redirects to another site \(https:\/\/elsewhere\.example\.org\)/)
  r = await checkLab(root, id, { online: true, lookup, fetch: fake(500) })
  assert.match(r.problems[0].message, /answered HTTP 500/)
  r = await checkLab(root, id, { online: true, lookup, fetch: async () => { throw Object.assign(new Error('t'), { name: 'TimeoutError' }) } })
  assert.match(r.problems[0].message, /did not answer within 10 seconds/)
  // same-origin redirects are followed, up to three
  let n = 0
  const hops = async (url) => (n++ < 2 ? { status: 301, headers: new Headers({ location: `/next${n}` }) } : { status: 200, headers: new Headers({}) })
  assert.deepEqual((await checkToolOnline('https://tool.example.org/', { lookup, fetch: hops })).problems, [])
  const loop = async () => ({ status: 301, headers: new Headers({ location: '/again' }) })
  assert.match((await checkToolOnline('https://tool.example.org/', { lookup, fetch: loop })).problems[0], /redirects more than 3 times/)
  // never fetched: an address that breaks the rules
  let fetched = false
  const r2 = await checkToolOnline('http://tool.example.org/', { fetch: async () => { fetched = true } })
  assert.equal(fetched, false)
  assert.match(r2.problems[0], /must start with https/)
  // never fetched: a public name that resolves to this computer or a local network
  for (const addrs of [[{ address: '127.0.0.1', family: 4 }], [{ address: '93.184.215.14', family: 4 }, { address: '10.0.0.5', family: 4 }], [{ address: '::1', family: 6 }], [{ address: 'fd00::1', family: 6 }], [{ address: '::ffff:192.168.1.1', family: 6 }]]) {
    fetched = false
    const r3 = await checkToolOnline('https://tool.example.org/', { lookup: async () => addrs, fetch: async () => { fetched = true } })
    assert.equal(fetched, false, JSON.stringify(addrs))
    assert.match(r3.problems[0], /resolves to .*local network/)
  }
  const r4 = await checkToolOnline('https://tool.example.org/', { lookup: async () => { throw new Error('ENOTFOUND') }, fetch: async () => { fetched = true } })
  assert.match(r4.problems[0], /could not be found \(DNS\)/)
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
  for (const s of ['https://a.example/', 'https://a.example/?a=1&amp;b=2', 'my-notebook', 'files/capture.pcap', '#hints', '']) assert.equal(pageUrlProblem(s), '', s)
  for (const s of ['mailto:a@b.example', 'http://a.example/', 'https://localhost/', 'https://a.example\\@evil.example/']) assert.notEqual(pageUrlProblem(s), '', s)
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

// ---------------------------------------------------------------- follow-up: what a page and a tool may point at

const pageWith = (inner, connection = 'page') => starterPageHtml({ connection }).replace('<h2>Briefing and steps</h2>', `${inner}\n<h2>Briefing and steps</h2>`)
const pageLab = { connection: 'page', needs: [] }

test('page links: entity tricks and every URL attribute of the allowed blocks are checked', () => {
  // the bypasses found in review: each is refused, in every block that takes an address
  const tricks = ['javascript&colon;alert(1)', 'java&Tab;script:alert(1)', 'javascript&#58alert(1)', 'javascript&#00000000058;alert(1)', 'javascript&#x3a;alert(1)', 'java&NewLine;script:alert(1)', '&#106avascript:alert(1)', 'javascript:alert(1)', 'data:text/html,x', 'mailto:a@b.example']
  for (const t of tricks) {
    assert.notEqual(pageUrlProblem(t), '', t)
    for (const tag of [`<a href="${t}">x</a>`, `<simple-cta link="${t}" label="Go"></simple-cta>`, `<media-image source="${t}" alt="x"></media-image>`, `<stop-note url="${t}" title="x"></stop-note>`]) {
      assert.ok(pageHtmlProblems(pageWith(tag), pageLab).some((m) => /may not|character reference|hidden character/.test(m)), `${tag}`)
    }
  }
  // every attribute an allowed block may have is listed; any other is refused
  for (const [tag, attrs] of Object.entries(PAGE_ATTRS)) {
    assert.ok(PAGE_HAX_ELEMENTS.has(tag) || PAGE_HTML_ELEMENTS.has(tag), tag)
    for (const [name, kind] of Object.entries(attrs)) assert.ok(kind === 'text' || kind === 'flag' || kind === 'url' || kind === 'image' || Array.isArray(kind), `${tag} ${name}`)
  }
  for (const tag of ['<a href="https://a.example/" ping="https://track.example/">x</a>', '<media-image source="https://a.example/x.png" full-source="javascript:alert(1)" alt="x"></media-image>', '<stop-note image="javascript:x" title="x"></stop-note>', '<p formaction="x">a</p>', '<a href="https://a.example/" style="color:red">x</a>', '<p onclick="x">a</p>', '<a href="#a" href="javascript:x">x</a>', '<stop-note status="evil" title="x"></stop-note>', '<a href="https://a.example/" target="_top">x</a>']) {
    assert.ok(pageHtmlProblems(pageWith(tag), pageLab).length > 0, tag)
  }
  // what the kit writes itself still passes
  for (const tag of ['<a href="https://a.example/" target="_blank" rel="noopener noreferrer">x</a>', '<simple-cta link="my-notebook" label="Notebook"></simple-cta>', '<stop-note status="tip" title="Note" url="https://a.example/"></stop-note>', '<media-image source="files/chart.png" alt="A chart" caption="It"></media-image>']) {
    assert.deepEqual(pageHtmlProblems(pageWith(tag), { ...pageLab, files: ['chart.png'] }), [], tag)
  }
})

test('property: an entity-encoded scheme never gets past a page link (fixed seed)', () => {
  // spell javascript: (or data:, vbscript:) with any mix of HTML character references,
  // hidden characters and case: whatever comes out, the address is refused
  const ref = (ch) => fc.constantFrom(ch, ch.toUpperCase(), `&#${ch.charCodeAt(0)};`, `&#${ch.charCodeAt(0)}`, `&#x${ch.charCodeAt(0).toString(16)};`, `&#0000${ch.charCodeAt(0)};`)
  const colon = fc.constantFrom(':', '&colon;', '&#58;', '&#58', '&#x3A;', '&#x3a', '&#0000058;')
  const junk = fc.constantFrom('', '', '&Tab;', '&NewLine;', '\t', '\n', '\u0000', '&#9;', '&#10;', ' ')
  const spelled = (word) => fc.tuple(...[...word].map((c) => fc.tuple(ref(c), junk).map(([a, b]) => a + b))).map((xs) => xs.join(''))
  const scheme = fc.oneof(spelled('javascript'), spelled('data'), spelled('vbscript'))
  fc.assert(fc.property(junk, scheme, colon, fc.string({ maxLength: 12 }), (lead, sch, c, rest) => {
    const url = `${lead}${sch}${c}${rest}`
    assert.notEqual(pageUrlProblem(url), '', JSON.stringify(url))
    assert.ok(pageHtmlProblems(pageWith(`<a href="${url.replace(/"/g, '&quot;')}">x</a>`), pageLab).length > 0, JSON.stringify(url))
  }), fuzzConfig(2210))
  // and whatever the attribute value, an allowed address has no scheme but https
  fc.assert(fc.property(fc.string({ maxLength: 40 }), (v) => {
    if (pageUrlProblem(v) !== '') return
    const plain = v.replace(/&amp;/g, '&')
    const head = /^([^:/?#]*):/.exec(plain)
    if (head) assert.equal(head[1].toLowerCase(), 'https', v)
    assert.ok(!/[&\s\u0000-\u001f\\]/.test(v.replace(/&amp;/g, '')), v)
  }), fuzzConfig(2211))
})

test('a tool lives on its own registrable domain: never the kit\'s site, nor where HAX sites live', () => {
  for (const u of ['https://cyber-hax-kit.vercel.app/labs/cyberchef/', 'https://CYBER-HAX-KIT.vercel.app./x', 'https://a.hax.cloud/', 'https://hax.cloud/', 'https://browser.hax.cloud/', 'https://oer.hax.psu.edu/site/', 'https://www.psu.edu/', 'https://courses.haxtheweb.org/']) assert.notEqual(toolUrlProblem(u), '', u)
  // vercel.app is a public suffix: another project there is another site
  for (const u of ['https://some-other-tool.vercel.app/', 'https://gchq.github.io/CyberChef/', 'https://tool.example.org/']) assert.equal(toolUrlProblem(u), '', u)
  assert.equal(registrableDomain('a.b.vercel.app'), 'b.vercel.app')
  assert.equal(registrableDomain('www.labs.example.edu'), 'example.edu')
  // a Kit on its own domain (LAB_ORIGIN): its whole registrable domain is refused
  assert.notEqual(toolUrlProblem('https://tools.labs.example.edu/', { kitOrigin: 'https://kit.example.edu' }), '')
  assert.equal(toolUrlProblem('https://cyber-hax-kit.vercel.app/x', { kitOrigin: 'https://kit.example.edu' }), '', 'with another Kit, the default host is just another site')
})

test('an outside web tool is a link in the no-code site, framed only inside an exercise\'s Start step', () => {
  const html = String(webToolLink({ tool: 'web', tool_url: 'https://tool.example.org/app/' }, ['A web browser']))
  assert.match(html, /<a href="https:\/\/tool\.example\.org\/app\/" target="_blank" rel="noopener noreferrer">Open the tool on tool\.example\.org/)
  assert.match(html, /comes from \*\*tool\.example\.org\*\*|comes from <strong>tool\.example\.org<\/strong>/)
  assert.match(html, /It needs: A web browser\./)
  assert.doesNotMatch(html, /iframe-loader|<iframe/)
  assert.equal(webToolLink({ tool: 'terminal' }), null, 'the kit\'s own tools stay as they are')
  // the exercise carries it in <cyber-lab tool>, whose Start step comes first
  assert.match(labToExercise({ id: 'x-lab', kind: 'skill', title: 'X', tool: 'web', tool_url: 'https://tool.example.org/app/', connection: 'window', goals: [{ id: 'g', title: 'G', evidence: 'answer', answer_sha256: ['0'.repeat(64)] }] }), /tool="https:\/\/tool\.example\.org\/app\/"/)
})

test('a lab\'s data file: in files/, listed, a plain file, small, and served as a download', async () => {
  for (const ok of ['capture.pcap', 'auth-log.txt', 'data_1.csv', 'trace.pcapng']) assert.equal(fileNameProblem(ok), '', ok)
  for (const bad of ['../x.pcap', 'X.pcap', 'page.html', 'run.js', 'image.svg', 'noext', '.hidden', 'a b.txt', 'a.SVG']) assert.notEqual(fileNameProblem(bad), '', bad)
  const root = await guideRoot()
  const id = 'hash-a-word-terminal'
  const dir = path.join(root, 'catalog/skills', id)
  const labFile = path.join(dir, 'lab.yaml')
  const lab = yaml.load(fs.readFileSync(labFile, 'utf8'), { schema: yaml.JSON_SCHEMA })
  const save = (l) => { fs.writeFileSync(labFile, yaml.dump(l)); fs.writeFileSync(path.join(dir, 'exercise.html'), labToExercise(l)) }
  // linked but not listed
  const page = read(root, `catalog/skills/${id}/page.html`)
  write(root, `catalog/skills/${id}/page.html`, page.replace('<h2>Briefing and steps</h2>', '<p><a href="files/words.txt">The word list</a></p>\n<h2>Briefing and steps</h2>'))
  let r = await checkLab(root, id)
  assert.ok(r.problems.some((p) => p.file.endsWith('page.html') && /links a file lab\.yaml doesn't list/.test(p.message)), messages(r))
  // listed but missing
  save({ ...lab, files: ['words.txt'] })
  r = await checkLab(root, id)
  assert.ok(r.problems.some((p) => p.file.endsWith('files/words.txt') && /isn't in the lab's files\/ folder/.test(p.message)), messages(r))
  // there, listed: fine
  fs.mkdirSync(path.join(dir, 'files'))
  fs.writeFileSync(path.join(dir, 'files/words.txt'), 'apple\nbanana\n')
  r = await checkLab(root, id)
  assert.deepEqual(r.problems, [], messages(r))
  // an unlisted extra, a link, and one too big
  fs.writeFileSync(path.join(dir, 'files/extra.txt'), 'x')
  r = await checkLab(root, id)
  assert.ok(r.problems.some((p) => /extra\.txt isn't listed/.test(p.message)), messages(r))
  fs.rmSync(path.join(dir, 'files/extra.txt'))
  fs.rmSync(path.join(dir, 'files/words.txt'))
  fs.symlinkSync('/etc/hosts', path.join(dir, 'files/words.txt'))
  r = await checkLab(root, id)
  assert.ok(r.problems.some((p) => /is a link or a folder/.test(p.message)), messages(r))
  fs.rmSync(path.join(dir, 'files/words.txt'))
  fs.writeFileSync(path.join(dir, 'files/words.txt'), Buffer.alloc(FILE_MAX_BYTES + 1))
  r = await checkLab(root, id)
  assert.ok(r.problems.some((p) => /MB at most/.test(p.message)), messages(r))
  // the site links the Kit's copy, and the Kit serves it as a download
  assert.equal(labFilesMoved('<a href="files/words.txt">w</a>', { kit: { base: 'https://kit.example.org/k/' } }, id), `<a href="https://kit.example.org/k/labs/files/${id}/words.txt">w</a>`)
  const vercel = JSON.parse(fs.readFileSync(path.join(repo, 'vercel.json'), 'utf8'))
  const rule = vercel.headers.find((h) => h.source === '/labs/files/(.*)')
  assert.deepEqual(Object.fromEntries(rule.headers.map((x) => [x.key, x.value])), { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment', 'Content-Security-Policy': "default-src 'none'; sandbox" })
  assert.ok(vercel.headers.find((h) => h.source === '/labs/(.*)').headers.some((x) => x.key === 'X-Content-Type-Options' && x.value === 'nosniff'))
  assert.match(fs.readFileSync(path.join(repo, 'scripts/build-pages.mjs'), 'utf8'), /labs\/files/)
})

test('a program lab links what the student works on, or check:lab says so', async () => {
  const root = tmp()
  assert.deepEqual((await make(root, flagsFor('no-data-lab', 'program'))).problems, [])
  const r = await checkLab(root, 'no-data-lab')
  assert.ok(r.warnings.some((w) => /links neither/.test(w.message)), JSON.stringify(r.warnings))
})

test('a symlinked page.html is refused, by check:lab and by build-catalog', async () => {
  const root = await guideRoot()
  const id = 'count-failed-sign-ins'
  const file = path.join(root, 'catalog/skills', id, 'page.html')
  const real = path.join(root, 'elsewhere.html')
  fs.renameSync(file, real)
  fs.symlinkSync(real, file)
  const r = await checkLab(root, id)
  assert.ok(r.problems.some((p) => p.file.endsWith('page.html') && /is a link/.test(p.message)), messages(r))
  fs.mkdirSync(path.join(root, 'src/data'), { recursive: true })
  const b = spawnSync(process.execPath, [path.join(repo, 'scripts/build-catalog.mjs'), '--root', root], { encoding: 'utf8' })
  assert.equal(b.status, 1)
  assert.match(b.stderr, /page\.html is a link/)
})

test('check:lab finds an answer shown in another page of a built site, in its own words', async () => {
  // a program lab whose answer is a word every site shows ("Practice", on the practice pages)
  const lab = { id: 'leaky-lab', connection: 'program', goals: [{ id: 'g-one', answer_sha256: [await (await import('../labs/shared/hash.js')).answerHash('leaky-lab', 'Start here')] }] }
  const why = siteLeakProblems(lab)
  assert.ok(why.length > 0)
  assert.match(why[0], /^the answer to goal g-one shows in .*another page of a site the Kit builds/)
  assert.deepEqual(siteLeakProblems({ id: 'quiet-lab', connection: 'program', goals: [{ id: 'g', answer_sha256: ['0'.repeat(64)] }] }), [])
})

test('goal ids use dashes like lab-schema, and weights need not sum to 100', async () => {
  const root = tmp()
  await make(root, flagsFor('dash-goals', 'page', ['--kind', 'mission']))
  const y = read(root, 'catalog/missions/dash-goals/lab.yaml')
  assert.match(y, /id: first-goal/)
  assert.doesNotMatch(y, /first_goal/)
  const r = await checkLab(root, 'dash-goals')
  assert.deepEqual(r.problems, [], messages(r))
  const guide = fs.readFileSync(path.join(repo, 'docs/add-your-lab.md'), 'utf8')
  assert.match(guide, /weight/)
  assert.match(guide, /need not\s+add up to 100/)
})

test('hash-answer: several answers are alternatives for one goal, each labelled', () => {
  const out = spawnSync(process.execPath, [path.join(repo, 'scripts/hash-answer.mjs'), 'demo-lab', 'Forty two', '42'], { encoding: 'utf8' })
  assert.equal(out.status, 0)
  assert.match(out.stdout, /^"Forty two" \(checked as "forty two"\) -> [0-9a-f]{64}$/m)
  assert.match(out.stdout, /^"42" \(checked as "42"\) -> [0-9a-f]{64}$/m)
  assert.match(out.stdout, /any of these 2 answers is right/)
  assert.match(out.stdout, /^ {4}answer_sha256: \[[0-9a-f]{64}, [0-9a-f]{64}\]$/m)
})

test('every catalog lab is the kit\'s own or marked outside, so a forgotten one fails', () => {
  // a kit-own lab is in KIT_OWN_LABS; any other library lab must use page.html (pages: html), which marks it outside
  for (const l of CATALOG) {
    if (KIT_OWN_LABS.includes(l.id)) continue
    assert.equal(l.pages, 'html', `${l.id} is not in KIT_OWN_LABS (src/kit.js) and isn't a library lab with page.html. Add it to one.`)
  }
  for (const id of KIT_OWN_LABS) assert.ok(CATALOG.some((l) => l.id === id), `KIT_OWN_LABS names ${id}, which isn't in the catalog`)
})

test('CI builds the catalog and runs check:lab, read-only, and runs no untrusted trigger', () => {
  const ci = yaml.load(fs.readFileSync(path.join(repo, '.github/workflows/ci.yml'), 'utf8'))
  const runs = ci.jobs.test.steps.map((s) => s.run || '').join('\n')
  assert.match(runs, /node scripts\/build-catalog\.mjs/)
  assert.match(runs, /git diff --exit-code -- src\/data/)
  assert.match(runs, /node scripts\/check-lab\.mjs --all/)
  const dir = path.join(repo, '.github/workflows')
  for (const f of fs.readdirSync(dir)) {
    const body = fs.readFileSync(path.join(dir, f), 'utf8')
    const w = yaml.load(body)
    // top-level permissions: contents read, or stricter (none, or {})
    assert.ok(w.permissions !== undefined, `${f}: top-level permissions are set`)
    const perms = typeof w.permissions === 'string' ? { all: w.permissions } : w.permissions
    for (const [k, v] of Object.entries(perms)) assert.ok(v === 'read' || v === 'none', `${f}: ${k}: ${v} must be read or none`)
    if (typeof w.permissions === 'string') assert.notEqual(w.permissions, 'write-all', f)
    for (const job of Object.values(w.jobs || {})) if (job.permissions) for (const v of Object.values(typeof job.permissions === 'string' ? { all: job.permissions } : job.permissions)) assert.ok(v === 'read' || v === 'none', `${f}: a job's permissions must be read or none`)
    assert.doesNotMatch(body, /\bwrite-all\b|:\s*write\b|actions\/github-script|workflow_run|pull_request_target/, `${f} runs nothing that writes, and no untrusted trigger`)
  }
})

// ---------------------------------------------------------------- second review: the page can't move the lab, links, served files

test('the lab goes before the real Briefing and steps heading, never inside an attribute or a block', () => {
  const page = starterPageHtml({ connection: 'page' })
  const moved = [
    `<a href="https://ok.example/" rel="<h2>Briefing and steps</h2>">x</a>`,
    `<a href='https://ok.example/' title='<h2>Briefing and steps</h2>'>x</a>`,
    '<template>',
    '<a11y-collapse heading="x">',
    '<p>open',
    '<div><h2>Briefing and steps</h2></div>',
    '<p/>',
    '</p>',
    '<br></br>',
    '<em><strong>x</em></strong>',
  ]
  for (const bad of moved) {
    const html = page.replace('<h2>The lab</h2>', `<h2>The lab</h2>\n${bad}`)
    assert.ok(pageHtmlProblems(html, pageLab).length > 0, bad)
  }
  // the kit finds the heading by the page's tree, not a search
  const tricky = page.replace('<h2>The lab</h2>', '<h2>The lab</h2>\n<p>See &lt;h2&gt;Briefing and steps&lt;/h2&gt; below.</p>')
  assert.deepEqual(pageHtmlProblems(tricky, pageLab), [])
  assert.equal(sectionAt(tricky, 'Briefing and steps'), tricky.indexOf('<h2>Briefing and steps</h2>'))
  assert.equal(sectionAt('<div><h2>Briefing and steps</h2></div>', 'Briefing and steps'), -1)
  assert.deepEqual(pageTree('<p>a<br>b<input type="checkbox"></p>').problems, [])
  assert.deepEqual(pageTree(page).problems, [])
})

test('property: whatever a page holds, a page that passes has its lab heading at the top level (fixed seed)', () => {
  const page = starterPageHtml({ connection: 'page' })
  const piece = fc.constantFrom('<p>', '</p>', '<template>', '</template>', '<a11y-collapse heading="x">', '</a11y-collapse>', '<h2>Briefing and steps</h2>', '<div>', '</div>', '<br/>', '<p/>', 'text', ' rel="<h2>"', '<a href="#x">', '</a>')
  fc.assert(fc.property(fc.array(piece, { maxLength: 8 }).map((a) => a.join('')), (bit) => {
    const html = page.replace('<h2>The lab</h2>', `<h2>The lab</h2>\n${bit}`)
    if (pageHtmlProblems(html, pageLab).length) return
    const at = sectionAt(html, 'Briefing and steps')
    assert.ok(at > 0)
    // everything before the cut is balanced: the lab put there sits at the top level
    assert.deepEqual(pageTree(html.slice(0, at)).problems, [], bit)
  }), fuzzConfig(2212))
})

test('images come from the lab\'s own files or the site, never another host; rel takes fixed values', () => {
  for (const ok of ['files/chart.png', 'files/a.jpg', 'files/a.webp', 'files/a.gif', 'my-notebook-image']) assert.equal(imageSourceProblem(ok), '', ok)
  for (const bad of ['https://tracker.example/p.gif?u=1', 'https://a.example/x.png', 'files/x.svg', 'files/x.txt', 'javascript:x', '#x', '']) assert.notEqual(imageSourceProblem(bad), '', bad)
  const lab = { ...pageLab, files: ['chart.png'] }
  assert.ok(pageHtmlProblems(pageWith('<media-image source="https://tracker.example/p.gif?u=1" alt="x"></media-image>'), lab).some((m) => /another site/.test(m)))
  assert.ok(pageHtmlProblems(pageWith('<media-image source="files/other.png" alt="x"></media-image>'), lab).some((m) => /doesn't list/.test(m)))
  for (const rel of ['opener', 'noopener opener', 'nofollow', '']) assert.ok(pageHtmlProblems(pageWith(`<a href="https://a.example/" rel="${rel}">x</a>`), pageLab).length > 0, rel)
  for (const rel of ['noopener noreferrer', 'noreferrer', 'noopener']) assert.deepEqual(pageHtmlProblems(pageWith(`<a href="https://a.example/" rel="${rel}">x</a>`), pageLab), [], rel)
})

test('a linked lab folder, exercise.html, lineage.json or fixture is refused, and a parse error never shows the file', async () => {
  const secret = 'SECRET-OUTSIDE-THE-REPO'
  const outside = tmp()
  fs.writeFileSync(path.join(outside, 'x.html'), `<p>${secret}</p>`)
  fs.writeFileSync(path.join(outside, 'x.json'), `{"a": "${secret}"}`)
  for (const target of ['exercise.html', 'lineage.json', 'fixtures/bad.json']) {
    const root = await guideRoot()
    const dir = path.join(root, 'catalog/skills/count-failed-sign-ins')
    if (target.startsWith('fixtures')) fs.mkdirSync(path.join(dir, 'fixtures'), { recursive: true })
    fs.rmSync(path.join(dir, target), { force: true })
    fs.symlinkSync(path.join(outside, target.endsWith('.html') ? 'x.html' : 'x.json'), path.join(dir, target))
    const r = await checkLab(root, 'count-failed-sign-ins', { siteLeaks: false })
    assert.ok(r.problems.some((p) => /is a link/.test(p.message)), `${target}: ${messages(r)}`)
    assert.ok(!messages(r).includes(secret), target)
    // build-catalog stops, writes nothing, and doesn't print the file
    fs.mkdirSync(path.join(root, 'src/data'), { recursive: true })
    const b = spawnSync(process.execPath, [path.join(repo, 'scripts/build-catalog.mjs'), '--root', root], { encoding: 'utf8' })
    assert.equal(b.status, 1, target)
    assert.match(b.stderr, /is a link/, target)
    assert.ok(!`${b.stdout}${b.stderr}`.includes(secret), target)
    assert.ok(!fs.existsSync(path.join(root, 'src/data/exercises.js')), target)
  }
  // the lab folder itself as a link
  const root = await guideRoot()
  const real = path.join(outside, 'lab')
  fs.renameSync(path.join(root, 'catalog/skills/count-failed-sign-ins'), real)
  fs.symlinkSync(real, path.join(root, 'catalog/skills/count-failed-sign-ins'))
  const r = await checkLab(root, 'count-failed-sign-ins', { siteLeaks: false })
  assert.ok(r.problems.some((p) => /is a link/.test(p.message)), messages(r))
  fs.mkdirSync(path.join(root, 'src/data'), { recursive: true })
  const b = spawnSync(process.execPath, [path.join(repo, 'scripts/build-catalog.mjs'), '--root', root], { encoding: 'utf8' })
  assert.equal(b.status, 1)
  assert.match(b.stderr, /is a link/)
  // broken JSON: where, never what
  const bad = parseJson(`{\n"a": "${secret}",,\n}`)
  assert.match(bad.problem, /^is not valid JSON near line 2$/)
  assert.ok(!bad.problem.includes(secret))
  assert.equal(plainProblem(root, path.join(root, 'catalog')), 'catalog is not a plain file')
})

test('the local server serves every labs/files path as a download, however the address is written', async () => {
  // serve.mjs serves folders inside the repository only: test-results/ is git-ignored
  const dist = path.join(repo, 'test-results', `serve-${process.pid}`)
  fs.mkdirSync(path.join(dist, 'labs/files/x'), { recursive: true })
  fs.writeFileSync(path.join(dist, 'labs/files/x/e.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')
  const { spawn } = await import('node:child_process')
  const port = 5600 + Math.floor(Math.random() * 300)
  const server = spawn(process.execPath, [path.join(repo, 'scripts/serve.mjs'), String(port), dist], { stdio: ['ignore', 'pipe', 'inherit'] })
  try {
    await new Promise((resolve, reject) => {
      server.stdout.once('data', resolve)
      server.once('exit', (code) => reject(new Error(`serve.mjs exited (${code})`)))
    })
    for (const p of ['/labs/files/x/e.svg', '/labs//files/x/e.svg', '/labs/./files/x/e.svg', '/labs/files//x/e.svg', '/labs/%66iles/x/e.svg']) {
      const res = await fetch(`http://127.0.0.1:${port}${p}`)
      assert.equal(res.status, 200, p)
      assert.equal(res.headers.get('content-type'), 'application/octet-stream', p)
      assert.equal(res.headers.get('content-disposition'), 'attachment', p)
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff', p)
      assert.match(res.headers.get('content-security-policy'), /sandbox/, p)
      await res.arrayBuffer()
    }
  } finally {
    server.kill()
    fs.rmSync(dist, { recursive: true, force: true })
  }
})

test('the build copies only listed data files with allowed names', () => {
  const src = fs.readFileSync(path.join(repo, 'scripts/build-pages.mjs'), 'utf8')
  const block = src.slice(src.indexOf("// a library lab's data files"), src.indexOf('// the practice data is generated'))
  assert.match(block, /for \(const name of lab\.files\)/)
  assert.match(block, /fileNameProblem\(name\)/)
  assert.match(block, /plainProblem\(root, from\)/)
  assert.doesNotMatch(block, /readdirSync\(filesDir\)/)
})
