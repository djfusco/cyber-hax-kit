// No lab finding is readable in a generated site.
//
// Lab answers are checked only by the runner, against hashes. So nothing the
// wizard writes into a site (questions, hints, sorting items, marked words,
// prose, tables) may contain a lab's answer or a mission's indicator.
//
// Two tests:
// 1. Hash test, runs everywhere. Every token and short phrase of every
//    generated page is hashed the way the runner hashes answers, and must
//    not match any answer_sha256 or indicator hash in the catalog.
// 2. Plain test, runs only where the git-ignored real-answer fixtures
//    (catalog/**/fixtures/*.private.json) exist: no fixture value appears.
//
// One thing is allowed on purpose: the log extract on the Reading logs page.
// It is the evidence the learner reads to find the answers, so it must
// contain them. It is cut out before scanning, and only it.
//
// Scope: on a lab's own page every match fails. On other pages only
// structured tokens fail (with . : / @ - or a space, such as an IP, host or
// account): a plain word or number that happens to be an answer elsewhere
// (a common English word, a count) is not a leak on an unrelated page.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { GOALS, LAB_IDS, labSlug } from '../src/kit.js'
import { buildSite } from '../src/build-site.js'
import { buildLabKitSite } from '../src/lab-kit/build.js'
import { LEVELS } from '../src/lab-kit/lab-kit.js'
import { CATALOG } from '../src/data/catalog.js'
import { LOG_LINES, NORMAL } from '../src/data/log-extract.js'
import { HASHES_TEXT, INJECTS_TEXT, PHISHING_EMAILS, TABLETOP_BRIEFING, WORDLIST_TEXT } from '../src/data/lab-kit-evidence.js'
import { answerForms, normalizeAnswer, tokens } from '../labs/shared/hash.js'
import { decodeFixture } from '../labs/shared/fixture.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", nbsp: ' ' }
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)))
  return ENTITIES[e.toLowerCase()] ?? m
})
// Text a reader (or view-source) sees: tags removed, attribute values kept,
// because answers have leaked through attributes (value=, data-*) before.
const visible = (html) => decode(html.replace(/<[^>]*?\s([a-z-]+)="([^"]*)"[^>]*>/gi, (m) => ` ${[...m.matchAll(/="([^"]*)"/g)].map((x) => x[1]).join(' ')} `).replace(/<[^>]+>/g, ' '))
// and the evidence in the Cybersecurity Lab Kit's written labs (the emails,
// the leaked hashes and wordlist, the incident briefing and updates), for the
// same reason: the learner finds the answers in it
const EVIDENCE = [...LOG_LINES.map((l) => `${l.id}  ${l.line}`), NORMAL, ...PHISHING_EMAILS.map((m) => m.text), HASHES_TEXT, WORDLIST_TEXT, TABLETOP_BRIEFING, ...INJECTS_TEXT]
const withoutEvidence = (text) => EVIDENCE.reduce((t, e) => t.split(e).join(' '), text)

/** Every generated file, for both outputs, every goal and AI choice, with all labs, keyed by path, plus which lab page it is. */
function generated() {
  const pages = new Map()
  for (const embedsOnly of [true, false]) for (const ai of ['openrouter', 'ollama', 'none']) {
    for (const g of GOALS) {
      const answers = { os: 'macos', memoryGb: 128, appleSilicon: true, ai, goal: g.id, labs: LAB_IDS, docker: true, title: 'Scan', embedsOnly }
      const { files, siteJson } = buildSite(answers, { siteId: 'scan', now: 1796000000 })
      const owner = {}
      for (const item of siteJson.items) {
        const lab = CATALOG.find((l) => item.slug === labSlug(l.id) || item.slug.startsWith(`${labSlug(l.id)}/`))
        if (lab) owner[item.location] = lab.id
      }
      for (const [file, body] of Object.entries(files)) {
        if (typeof body !== 'string') continue
        const key = `${embedsOnly ? 'embeds' : 'exercises'}/${ai}/${g.id}/${file}`
        const text = withoutEvidence(file.endsWith('.html') ? visible(body) : body)
        pages.set(key, { file, lab: owner[file] || null, text })
      }
    }
  }
  // the Cybersecurity Lab Kit's sites, every level, with every lab; its
  // lab templates (_config/templates/cyber-lab-<id>.html) are lab pages too
  for (const levels of [['beginner'], ['intermediate'], LEVELS.map((l) => l.id)]) {
    const { files, siteJson } = buildLabKitSite({ title: 'Scan', levels }, { siteId: 'scan', now: 1796000000 })
    const owner = {}
    for (const item of siteJson.items) {
      const lab = CATALOG.find((l) => item.slug === labSlug(l.id) || item.slug.startsWith(`${labSlug(l.id)}/`))
      if (lab) owner[item.location] = lab.id
    }
    for (const lab of CATALOG) owner[`_config/templates/cyber-lab-${lab.id}.html`] = lab.id
    for (const [file, body] of Object.entries(files)) {
      const key = `lab-kit/${levels.join('+')}/${file}`
      const text = withoutEvidence(file.endsWith('.html') ? visible(body) : body)
      pages.set(key, { file, lab: owner[file] || null, text })
    }
  }
  return pages
}

const structured = (t) => /[.:/@\-\s]/.test(t)

// What a lab tells the learner on purpose. The mission's briefing (lab.yaml)
// names the account the alert flagged, so the learner starts from it; it is
// one of the scope indicators, and the milestone needs two.
const GIVEN = { 'suspicious-account': new Set(['m.okafor']) }
const given = (labId, t) => Boolean(GIVEN[labId] && GIVEN[labId].has(t))

/**
 * The words inside regex-like text: escapes such as \b \s \d \w dropped, then
 * split on anything not a letter or digit. "\bxz\s+-[a-zA-Z]*d" -> xz, a, za, z, d.
 * A command pattern is in the page source, so a word in it counts as shown.
 */
export function regexRuns(text) {
  return String(text || '').replace(/\\[bBsSdDwWntr]/g, ' ').split(/[^A-Za-z0-9]+/).map((w) => normalizeAnswer(w)).filter(Boolean)
}

/** Tokens the runner would try, every 1- to 5-word phrase, and the words inside regex-like text. */
// Each candidate in every form the checker accepts too (hash.js answerForms):
// "three packets" on a page gives away "3".
function candidates(text) {
  const out = new Set([...tokens(text), ...regexRuns(text)])
  const words = text.split(/\s+/).filter(Boolean)
  for (let n = 1; n <= 5; n++) {
    for (let i = 0; i + n <= words.length; i++) {
      const t = normalizeAnswer(words.slice(i, i + n).join(' '))
      if (t) out.add(t)
    }
  }
  for (const t of [...out]) for (const f of answerForms(t)) out.add(f)
  return out
}

const sha = (s) => createHash('sha256').update(s).digest('hex')

const wantedHashes = () => CATALOG.map((lab) => ({
  id: lab.id,
  hashes: new Map((lab.goals || lab.milestones || []).flatMap((g) => [
    ...(g.answer_sha256 || []).map((h) => [h, g.id]),
    ...((g.indicators && g.indicators.sha256) || []).map((h) => [h, g.id]),
  ])),
})).filter((l) => l.hashes.size)

// The catalog's own <cyber-lab> HTML (catalog/**/exercise.html), which is
// what authors now edit in HAX and what the wizard copies into sites.
function exercises() {
  const out = new Map()
  for (const lab of CATALOG) {
    const file = path.join('catalog', lab.kind === 'mission' ? 'missions' : 'skills', lab.id, 'exercise.html')
    out.set(file, { file, lab: lab.id, text: visible(fs.readFileSync(path.join(root, file), 'utf8')) })
  }
  return out
}

function leaksIn(pages, wanted) {
  const leaks = []
  const seen = new Map()
  for (const { file, lab: owner, text } of pages.values()) {
    for (const t of candidates(text)) {
      for (const lab of wanted) {
        const k = `${lab.id}:${t}`
        let h = seen.get(k)
        if (!h) { h = sha(k); seen.set(k, h) }
        const goal = lab.hashes.get(h)
        if (!goal || given(lab.id, t)) continue
        if (owner === lab.id || structured(t)) leaks.push(`${file} (${owner || 'not a lab page'}): a token matches ${lab.id} goal ${goal}`)
      }
    }
  }
  return [...new Set(leaks)]
}

test('no catalog exercise (<cyber-lab> HTML) holds a token that hashes to its answers, in text or attributes', () => {
  const pages = exercises()
  assert.equal(pages.size, CATALOG.length)
  for (const { text } of pages.values()) assert.ok(/sha256|kind|judgement|command/.test(text), 'attribute values are scanned too')
  assert.deepEqual(leaksIn(pages, wantedHashes()), [], 'an exercise keeps only hashes, never an answer')
})

test('no generated page holds a token that hashes to a lab answer or indicator', () => {
  const pages = generated()
  assert.ok(pages.size > 50, 'built the sites')
  const wanted = CATALOG.map((lab) => ({
    id: lab.id,
    hashes: new Map((lab.goals || lab.milestones || []).flatMap((g) => [
      ...(g.answer_sha256 || []).map((h) => [h, g.id]),
      ...((g.indicators && g.indicators.sha256) || []).map((h) => [h, g.id]),
    ])),
  })).filter((l) => l.hashes.size)
  assert.ok(wanted.length >= 4, 'the catalog has hashed labs')
  const leaks = []
  const seen = new Map()
  for (const { file, lab: owner, text } of pages.values()) {
    for (const t of candidates(text)) {
      for (const lab of wanted) {
        const k = `${lab.id}:${t}`
        let h = seen.get(k)
        if (!h) { h = sha(k); seen.set(k, h) }
        const goal = lab.hashes.get(h)
        if (!goal || given(lab.id, t)) continue
        if (owner === lab.id || structured(t)) leaks.push(`${file} (${owner || 'not a lab page'}): a token matches ${lab.id} goal ${goal}`)
      }
    }
  }
  assert.deepEqual([...new Set(leaks)], [], 'lab answers must be checked by the runner only, never shown in the site')
})

// Every piece of text a lab carries, per lab, against that lab's own hashes:
// command patterns, hints, rubrics, prompts and goal text in exercise.html,
// and every text field of lab.yaml (the old runner ships it, regexes too).
// A pattern says how, never an answer: one that names an answer gives it away.
// Fields that are identifiers, not text a learner reads: an SPDX licence id
// (Apache-2.0) or a version is not a lab's answer, even when one of its
// parts is a small number.
const IDENTIFIERS = new Set(['license', 'version', 'connection', 'kind', 'level', 'tool', 'pages', 'order', 'minutes', 'pass_score', 'weight'])
function labTexts(lab) {
  const file = path.join(root, 'catalog', lab.kind === 'mission' ? 'missions' : 'skills', lab.id, 'exercise.html')
  const html = fs.readFileSync(file, 'utf8')
  const parts = []
  for (const m of html.matchAll(/\s(pattern|rubric|prompt)="([^"]*)"/g)) parts.push({ where: `exercise ${m[1]}`, text: decode(m[2]) })
  for (const m of html.matchAll(/<cyber-lab-goal\b[^>]*>([\s\S]*?)<\/cyber-lab-goal>/g)) parts.push({ where: 'exercise goal text', text: decode(m[1].replace(/<[^>]+>/g, ' ')) })
  for (const m of html.matchAll(/<details slot="hint">([\s\S]*?)<\/details>/g)) parts.push({ where: 'exercise hint', text: decode(m[1].replace(/<[^>]+>/g, ' ')) })
  const walk = (v, where) => {
    if (typeof v === 'string') parts.push({ where, text: v })
    else if (Array.isArray(v)) v.forEach((x) => walk(x, where))
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (!/sha256$/.test(k) && !IDENTIFIERS.has(k)) walk(x, `lab.yaml ${k}`)
  }
  walk(lab, 'lab.yaml')
  return parts
}
const exerciseHashes = (lab) => {
  const file = path.join(root, 'catalog', lab.kind === 'mission' ? 'missions' : 'skills', lab.id, 'exercise.html')
  return new Set([...fs.readFileSync(file, 'utf8').matchAll(/sha256:([0-9a-f]{64})/g)].map((m) => m[1]))
}
function labLeaks(lab, parts = labTexts(lab)) {
  const own = new Set([...exerciseHashes(lab), ...((wantedHashes().find((l) => l.id === lab.id) || { hashes: new Map() }).hashes.keys())])
  const leaks = []
  for (const { where, text } of parts) {
    for (const t of candidates(text)) if (own.has(sha(`${lab.id}:${t}`)) && !given(lab.id, t)) leaks.push(`${lab.id}: ${where} names an answer`)
  }
  return [...new Set(leaks)]
}

test('no pattern, hint, rubric or goal text names one of its own lab\'s answers (exercise.html and lab.yaml)', () => {
  assert.deepEqual(regexRuns(String.raw`\b(unxz|xzcat)\b|\bxz\s+-[a-zA-Z]*d`), ['unxz', 'xzcat', 'xz', 'a', 'za', 'z', 'd'])
  const leaks = CATALOG.flatMap((lab) => labLeaks(lab))
  assert.deepEqual(leaks, [])
})

test('the per-lab check catches an answer hidden in a pattern', () => {
  // the dispatch-bin format answer, planted as a word inside a regex: taken
  // from the old pattern's own shape, so the answer is not written here
  const lab = CATALOG.find((l) => l.id === 'dispatch-bin')
  const planted = String.raw`\b(un` + 'x' + String.raw`z)\b|\b` + 'x' + String.raw`z\s+-[a-zA-Z]*d`
  assert.ok(labLeaks(lab, [{ where: 'planted pattern', text: planted }]).length > 0)
})

test('small-number answers are caught inside other text, and in the forms the checker accepts', () => {
  // the Wireshark lab's answers are a packet count and a packet number; the
  // dispatch-bin row count is a number too. Built here, not written out.
  const ws = CATALOG.find((l) => l.id === 'tcp-handshake-wireshark')
  const count = String(1 + 2)
  const synAck = String(1 + 1)
  for (const planted of [`No.${synAck}`, `the ${count}-way handshake`, `${count === '3' ? 'three' : count} packets`, `packet #${synAck}`, `(${count})`]) {
    assert.ok(labLeaks(ws, [{ where: 'planted', text: planted }]).length > 0, planted)
  }
  const db = CATALOG.find((l) => l.id === 'dispatch-bin')
  assert.ok(labLeaks(db, [{ where: 'planted', text: `rows:${5 * 5}` }]).length > 0, 'a row count inside a token')
  assert.ok(labLeaks(db, [{ where: 'planted', text: `\\d{${5 * 5}}` }]).length > 0, 'a row count inside a pattern')
  // an SPDX licence id is an identifier, not text: lab.yaml's license is not scanned
  assert.ok(!labTexts(ws).some((x) => x.where === 'lab.yaml license'))
})

// The committed fixtures (fixtures/*.json, not *.private.json) are public
// too: a correct session in the clear is a walkthrough. A command that would
// name an answer is stored as command_base64 and decoded at test time
// (labs/shared/fixture.js), so every value of the raw file, as stored, is
// scanned here. Keys are left out: they are the fixture format ("evidence"
// is a key, and also an answer of the crypto lab).
function committedFixtures() {
  const out = []
  for (const lab of CATALOG) {
    const dir = path.join(root, 'catalog', lab.kind === 'mission' ? 'missions' : 'skills', lab.id, 'fixtures')
    for (const f of fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => n.endsWith('.json') && !n.endsWith('.private.json')) : []) {
      const values = []
      const walk = (v) => {
        if (typeof v === 'string') values.push(v)
        else if (Array.isArray(v)) v.forEach(walk)
        else if (v && typeof v === 'object') Object.values(v).forEach(walk)
      }
      walk(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')))
      out.push({ lab, file: `${lab.id}/fixtures/${f}`, parts: values.map((text) => ({ where: `${lab.id}/fixtures/${f}`, text })) })
    }
  }
  return out
}

test('no committed fixture (fixtures/*.json) names one of its lab\'s answers in the clear', () => {
  const all = committedFixtures()
  assert.ok(all.length >= 6, `${all.length} fixtures read`)
  const leaks = all.flatMap(({ lab, parts }) => labLeaks(lab, parts))
  assert.deepEqual(leaks, [])
})

test('the fixture scan catches a plain command that names an answer', () => {
  const lab = CATALOG.find((l) => l.id === 'dispatch-bin')
  const fx = JSON.parse(fs.readFileSync(path.join(root, 'catalog/skills/dispatch-bin/fixtures/pass.json'), 'utf8'))
  const enc = fx.evidence.commands.find((c) => c.command_base64)
  assert.ok(enc, 'the answer-naming command is stored encoded')
  const plain = JSON.stringify({ evidence: { commands: [{ command: decodeFixture(fx).evidence.commands.find((c) => c.command.endsWith('dispatch.tsv') && c.command.includes('>')).command }] } })
  assert.ok(labLeaks(lab, [{ where: 'planted fixture', text: plain }]).length > 0)
})

const fixtures = []
for (const kind of ['skills', 'missions']) {
  const dir = path.join(root, 'catalog', kind)
  for (const id of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
    const f = path.join(dir, id, 'fixtures', 'pass.private.json')
    if (fs.existsSync(f)) fixtures.push({ id, data: JSON.parse(fs.readFileSync(f, 'utf8')) })
  }
}

test('no real answer from the private fixtures appears in a generated page or a catalog exercise', { skip: fixtures.length ? false : 'no catalog/**/fixtures/*.private.json here (they are git-ignored; this runs on a machine that has them)' }, () => {
  const pages = new Map([...generated(), ...exercises()])
  const values = []
  for (const { id, data } of fixtures) {
    for (const v of Object.values((data.evidence && data.evidence.answers) || {})) values.push({ id, v: normalizeAnswer(v) })
    // free-text notes: the structured findings in them (IPs, hosts, accounts, sizes)
    const notes = (data.evidence && data.evidence.notes) || ''
    for (const t of tokens(notes)) if (structured(t) && /\d|-|@/.test(t) && !given(id, t)) values.push({ id, v: t })
    for (const m of notes.matchAll(/\b\d+\s?(?:MB|GB|KB)\b/gi)) values.push({ id, v: normalizeAnswer(m[0]) })
  }
  assert.ok(values.length >= 12, 'read the fixtures')
  const leaks = []
  for (const { file, lab: owner, text } of pages.values()) {
    const low = ` ${normalizeAnswer(text).replace(/[^\p{L}\p{N}.:/@\- ]+/gu, ' ').replace(/\s+/g, ' ')} `
    for (const { id, v } of values) {
      if (owner !== id && !structured(v)) continue
      const esc = v.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
      if (new RegExp(`(^|[^\\p{L}\\p{N}])${esc}($|[^\\p{L}\\p{N}])`, 'u').test(low)) leaks.push(`${file} (${owner || 'not a lab page'}): contains a ${id} answer`)
    }
  }
  assert.deepEqual([...new Set(leaks)], [])
})

test('the scan does catch an answer planted in an exercise attribute', () => {
  // the crypto lab's first challenge is Base64; decoding its prompt gives
  // the answer, so this test plants it without writing it here
  const lab = CATALOG.find((l) => l.id === 'crypto-basics')
  const prompt = lab.goals.find((g) => g.id === 'base64').prompt
  const planted = Buffer.from(prompt.split(': ')[1].split(' ')[0], 'base64').toString('utf8')
  const html = `<cyber-lab lab-id="crypto-basics"><cyber-lab-goal goal-id="base64" prompt="Type ${planted}">x</cyber-lab-goal></cyber-lab>`
  const pages = new Map([['planted', { file: 'planted.html', lab: 'crypto-basics', text: visible(html) }]])
  assert.ok(leaksIn(pages, wantedHashes()).length > 0)
})
