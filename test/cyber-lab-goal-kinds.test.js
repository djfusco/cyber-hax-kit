// Goal kinds from Dave's answers (2026-12-08): "any N of these", command
// patterns, and a hidden rubric for judgement goals. Also: the AI settings
// live in one place for the site, not in each lab.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import fc from 'fast-check'
import { answerHash } from '../labs/shared/hash.js'
import { needIsValid, parseNeed, readLab, toAssessLab } from '../elements/cyber-lab/lib/model.js'
import { NAMED_LIMITS, checkLab, namedCap, namedCount } from '../elements/cyber-lab/lib/check.js'
import { restoreResults } from '../elements/cyber-lab/lib/outcome.js'
import { GOAL_STRINGS, LAB_STRINGS, SETTINGS_STRINGS } from '../elements/cyber-lab/lib/strings.js'
import { el } from './_dom-fakes.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SEED = Number(process.env.FC_SEED) || 4242
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8')

const hosts = ['web-01', '203.0.113.77', 'svc update']
async function anyLab(need = '2') {
  const hs = await Promise.all(hosts.map((h) => answerHash('soc-x', h)))
  return el('cyber-lab', { 'lab-id': 'soc-x' },
    el('cyber-lab-goal', { 'goal-id': 'scope', match: hs.map((h) => `sha256:${h}`).join(' '), need, 'match-lab': 'soc-x', prompt: 'Which hosts?' }, 'Name two of the hosts involved.'),
  )
}

// ------------------------------------------------------------ any N of these

test('need: a whole number from 1 to 20, anything else is 1', () => {
  assert.equal(parseNeed('2'), 2)
  assert.equal(parseNeed(' 3 '), 3)
  for (const v of ['', null, undefined, '0', '-2', '1.5', 'two', '1e3', '9999']) assert.ok([1, 20].includes(parseNeed(v)), String(v))
  assert.equal(parseNeed('999'), 20)
  assert.equal(parseNeed('0'), 1)
})

test('any N: met with N different accepted answers, partly with fewer, not yet with none', async () => {
  const lab = readLab(await anyLab('2'))
  assert.equal(lab.goals[0].need, 2)
  assert.deepEqual(lab.problems, [])
  const check = async (typed) => (await checkLab(lab, { answers: { scope: typed } })).results.scope
  let r = await check('web-01, 203.0.113.77')
  assert.equal(r.status, 'met')
  assert.equal(r.noteKey, 'namedAll')
  assert.deepEqual(r.noteValues, { found: 2, need: 2 })
  r = await check('WEB-01; 203.0.113.77.')
  assert.equal(r.status, 'met', 'case, spaces and end punctuation are normalized')
  r = await check('WEB-01; the attacker came from 203.0.113.77.')
  assert.equal(r.status, 'partly', 'an item matches only as a whole, never a word inside a sentence')
  r = await check('svc update\nweb-01')
  assert.equal(r.status, 'met', 'a multi-word answer counts as a whole item')
  r = await check('web-01, web-01, WEB-01')
  assert.equal(r.status, 'partly', 'the same answer three times is one answer')
  assert.deepEqual(r.noteValues, { found: 1, need: 2 })
  r = await check('db-02, 10.0.0.5')
  assert.equal(r.status, 'not_yet')
  assert.equal(r.noteKey, 'namedNone')
  r = await check('')
  assert.equal(r.noteKey, 'answerMissing')
})

test('any N: never sent to the AI, and need above the number of answers is reported', async () => {
  const lab = readLab(await anyLab('4'))
  assert.deepEqual(lab.problems, [{ code: 'goal-need', goal: 'scope', was: '4' }])
  assert.equal(toAssessLab(lab).goals.length, 0, 'decided here, never in assess.js or by the AI')
  let called = false
  const r = await checkLab(lab, { answers: { scope: 'web-01, 203.0.113.77, svc update' }, complete: async () => { called = true; return '{}' } })
  assert.equal(r.results.scope.status, 'partly')
  assert.equal(called, false)
})

test('without need, the old rule: the whole answer must be one accepted answer', async () => {
  const lab = readLab(await anyLab(''))
  assert.equal(lab.goals[0].need, 1)
  assert.equal(lab.goals[0].named, false)
  assert.equal(toAssessLab(lab).goals.length, 1)
  assert.equal((await checkLab(lab, { answers: { scope: 'web-01' } })).results.scope.status, 'met')
  assert.equal((await checkLab(lab, { answers: { scope: 'web-01, db-02' } })).results.scope.status, 'not_yet')
})

test('need="1": any one of these, as an item of its own (the old mission indicators)', async () => {
  const lab = readLab(await anyLab('1'))
  assert.equal(lab.goals[0].named, true)
  assert.equal(toAssessLab(lab).goals.length, 0)
  assert.equal((await checkLab(lab, { answers: { scope: 'nightly, web-01' } })).results.scope.status, 'met')
  assert.equal((await checkLab(lab, { answers: { scope: ' WEB-01 ' } })).results.scope.status, 'met', 'normalized')
  // an item is matched only as a whole, never word by word
  const r = (await checkLab(lab, { answers: { scope: 'It went out from web-01 at night' } })).results.scope
  assert.equal(r.status, 'not_yet')
})

test('namedCount is bounded: long or many-item answers stop at the caps', async () => {
  const h = await answerHash('x', 'late')
  const many = Array.from({ length: 300 }, (_, i) => `item${i}`).join(',') + ',late'
  assert.deepEqual(await namedCount('x', many, [h], 20), { found: 0, tooMany: true }, 'far past the cap: none read')
  assert.ok(NAMED_LIMITS.items <= 50)
  assert.deepEqual(await namedCount('x', 'late', [h]), { found: 1, tooMany: false })
})

test('any N can not be won by pasting guesses: over the cap nothing is checked', async () => {
  for (const [need, cap] of [[1, 3], [2, 6], [3, 9], [20, 60]]) assert.equal(namedCap(need), cap)
  const hs = await Promise.all(['web-01', '203.0.113.77', 'db-02'].map((a) => answerHash('x', a)))
  // at the cap: checked
  assert.deepEqual(await namedCount('x', 'web-01, guess, 203.0.113.77, nope, other, more', hs, 2), { found: 2, tooMany: false })
  // one past the cap, right answers included: nothing counts
  assert.deepEqual(await namedCount('x', 'web-01, guess, 203.0.113.77, nope, other, more, db-02', hs, 2), { found: 0, tooMany: true })
  // need 1: three answers at most
  assert.deepEqual(await namedCount('x', 'a, b, web-01', hs, 1), { found: 1, tooMany: false })
  assert.deepEqual(await namedCount('x', 'a, b, c, web-01', hs, 1), { found: 0, tooMany: true })
  // a pile of guesses in one item matches nothing: items match only as a whole
  assert.deepEqual(await namedCount('x', 'web-01 203.0.113.77 db-02 and more', hs, 2), { found: 0, tooMany: false })
  assert.deepEqual(await namedCount('x', 'web-01 203.0.113.77, db-02 g1', hs, 2), { found: 0, tooMany: false })
  // empty items (",,,") are not answers
  assert.deepEqual(await namedCount('x', 'web-01,,,,,,,,, 203.0.113.77', hs, 2), { found: 2, tooMany: false })
  // and the learner is told why
  const lab = readLab(await anyLab('2'))
  const r = (await checkLab(lab, { answers: { scope: 'a, b, c, d, e, f, web-01, 203.0.113.77' } })).results.scope
  assert.equal(r.status, 'not_yet')
  assert.equal(r.noteKey, 'namedTooMany')
  assert.match(GOAL_STRINGS.namedTooMany, /Too many answers at once: give your best \{need\}/)
})

test('property: guesses past the cap never count, whatever they are', async () => {
  const hs = await Promise.all(['web-01', '203.0.113.77', 'db-02'].map((a) => answerHash('x', a)))
  await fc.assert(fc.asyncProperty(fc.integer({ min: 1, max: 4 }), fc.array(fc.constantFrom('web-01', '203.0.113.77', 'db-02', 'g1', 'g2', 'g3 g4'), { minLength: 1, maxLength: 20 }), async (need, items) => {
    const r = await namedCount('x', items.join(', '), hs, need)
    if (items.length > namedCap(need)) return r.tooMany && r.found === 0
    return !r.tooMany && r.found <= Math.min(items.length, 3)
  }), { numRuns: 200 })
})

test('any N can not be won by repeating a guess list', async () => {
  const hs = await Promise.all(['web-01', '203.0.113.77', 'db-02'].map((a) => answerHash('x', a)))
  // five guesses in one item, then the same five again: the review's attack
  const five = 'web-01 203.0.113.77 db-02 g1 g2'
  assert.deepEqual(await namedCount('x', `${five}, ${five}`, hs, 2), { found: 0, tooMany: false })
  // the same right answer twice is one answer
  assert.deepEqual(await namedCount('x', 'web-01, web-01, WEB-01 ', hs, 2), { found: 1, tooMany: false })
  // the old token-by-token reading would have found two here
  assert.deepEqual(await namedCount('x', 'from web-01, to 203.0.113.77 ok', hs, 2), { found: 0, tooMany: false })
})

test('property: found >= need only with need distinct right answers, each its own item', async () => {
  const right = ['web-01', '203.0.113.77', 'db-02']
  const hs = await Promise.all(right.map((a) => answerHash('x', a)))
  const word = fc.constantFrom(...right, 'WEB-01', ' db-02 ', 'g1', 'g2', 'from', '')
  const item = fc.array(word, { minLength: 1, maxLength: 4 }).map((ws) => ws.join(' '))
  await fc.assert(fc.asyncProperty(fc.integer({ min: 1, max: 3 }), fc.array(item, { minLength: 1, maxLength: 12 }), fc.constantFrom(', ', '; ', '\n', ','), async (need, items, sep) => {
    const r = await namedCount('x', items.join(sep), hs, need)
    const given = items.filter((i) => i.trim())
    if (given.length > namedCap(need)) return r.tooMany && r.found === 0
    // the items that are, as a whole, a right answer
    const whole = new Set(given.map((i) => i.trim().toLowerCase()).filter((i) => right.includes(i)))
    assert.equal(r.found, whole.size, JSON.stringify(items))
    if (r.found >= need) assert.ok(whole.size >= need)
    return true
  }), { seed: SEED, numRuns: 400 })
})

test('need must be a whole number from 1 to 20, or the author is told', async () => {
  for (const v of ['', '1', '2', '20', ' 3 ']) assert.equal(needIsValid(v), true, v)
  for (const v of ['abc', '0', '21', '999', '1.5', '-2', 'two', '1e3']) assert.equal(needIsValid(v), false, v)
  for (const v of ['abc', '0', '1.5']) {
    const lab = readLab(await anyLab(v))
    const p = lab.problems.find((x) => x.code === 'goal-need')
    assert.ok(p, `need="${v}" is reported`)
    assert.equal(p.reason, 'number')
    assert.equal(p.was, v)
  }
  assert.ok(!readLab(await anyLab('2')).problems.some((x) => x.code === 'goal-need'))
})

test('property: any N never counts more than N different accepted answers it was given', async () => {
  await fc.assert(fc.asyncProperty(fc.array(fc.constantFrom('web-01', '203.0.113.77', 'svc update', 'db-02', 'x', ''), { maxLength: 8 }), fc.constantFrom(', ', '; ', '\n'), async (items, sep) => {
    const lab = readLab(await anyLab('2'))
    const r = (await checkLab(lab, { answers: { scope: items.join(sep) } })).results.scope
    const real = new Set(items.map((i) => i.toLowerCase()).filter((i) => hosts.includes(i))).size
    // more answers than the cap (6 for need 2) is guessing: none counted
    const given = items.filter((i) => i.trim()).length
    const want = given > namedCap(2) ? 'not_yet' : real >= 2 ? 'met' : real === 1 ? 'partly' : 'not_yet'
    assert.equal(r.status, want, JSON.stringify(items))
    if (given > namedCap(2)) assert.equal(r.noteKey, 'namedTooMany')
  }), { seed: SEED, numRuns: 150 })
})

// ------------------------------------------------------------ command patterns

function cmdLab(pattern = '\\bchmod\\s+(0?600|u=rw,go=)\\b[^\\n]*secrets\\.txt') {
  return readLab(el('cyber-lab', { 'lab-id': 'perms' },
    el('cyber-lab-goal', { 'goal-id': 'mode', kind: 'command', pattern }, 'Make it readable by its owner only.'),
    el('cyber-lab-goal', { 'goal-id': 'why', kind: 'judgement' }, 'Explain.'),
  ))
}

test('command goals: met only by a command the tool sent, never by typed text', async () => {
  const lab = cmdLab()
  assert.equal(lab.goals[0].kind, 'command')
  let r = await checkLab(lab, { tool: { commands: ['cd ~/secure-data', 'CHMOD 600 secrets.txt'] } })
  assert.equal(r.results.mode.status, 'met')
  assert.equal(r.results.mode.how, 'match')
  assert.equal(r.results.mode.noteKey, 'commandSeen')
  r = await checkLab(lab, { tool: { commands: ['chmod 777 secrets.txt'], notes: 'chmod 600 secrets.txt', queries: ['chmod 600 secrets.txt'] }, answers: { mode: 'chmod 600 secrets.txt' } })
  assert.equal(r.results.mode.status, 'not_yet', 'notes, queries and typed answers never count')
  assert.equal(r.results.mode.noteKey, 'commandNotYet')
  r = await checkLab(lab, { tool: null, answers: { mode: 'chmod 600 secrets.txt' } })
  assert.equal(r.results.mode.noteKey, 'commandNoTool')
})

test('command goals: never sent to the AI; the AI still sees the commands for judgement goals', async () => {
  const lab = cmdLab()
  assert.deepEqual(toAssessLab(lab).goals.map((g) => g.id), ['why'])
  let sent = ''
  await checkLab(lab, { tool: { commands: ['chmod 600 secrets.txt'] }, complete: async (m) => { sent = JSON.stringify(m); return '{"goals":[]}' } })
  assert.ok(!sent.includes('"mode"') && !sent.includes('readable by its owner'), 'the command goal is not in the AI request')
  assert.ok(!sent.includes('0?600'), 'nor is its pattern')
})

test('a bad command pattern is reported to the author and never checked', async () => {
  for (const [p, code] of [['(a+)+', 'nested'], ['(?=x)', 'unsupported'], ['', 'empty']]) {
    const lab = cmdLab(p)
    assert.equal(lab.goals[0].kind, 'none')
    assert.deepEqual(lab.problems, [{ code: 'goal-pattern', goal: 'mode', was: code }])
    const r = await checkLab(lab, { tool: { commands: ['aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa!'] } })
    assert.equal(r.results.mode.status, 'not_yet')
  }
})

test('restore keeps how a command goal was decided', async () => {
  const lab = cmdLab()
  const r = restoreResults(lab, { local: { goals: { mode: { status: 'met', how: 'match', note: '' } } } })
  assert.equal(r.results.mode.how, 'match')
})

// ------------------------------------------------------------ hidden rubric

test('a judgement goal sends its hidden rubric to the AI as what counts; it is never shown', async () => {
  const rubric = 'Met when the learner says the file is world-writable and that any account can change it.'
  const lab = readLab(el('cyber-lab', { 'lab-id': 'r' },
    el('cyber-lab-goal', { 'goal-id': 'why', kind: 'judgement', rubric }, 'Explain why it is a risk.'),
  ))
  assert.equal(lab.goals[0].rubric, rubric)
  assert.equal(lab.goals[0].text, 'Explain why it is a risk.', 'the rubric is not part of the goal text learners see')
  let sent = null
  const tool = { commands: ['find / -perm -o+w -type f'], notes: 'any account on the box can change this file' }
  const r = await checkLab(lab, { tool, complete: async (m) => { sent = m; return JSON.stringify({ goals: [{ id: 'why', status: 'met', evidence: 'any account on the box can change', feedback: '' }] }) } })
  const user = sent[1].content
  assert.ok(user.includes(rubric), 'the rubric goes to the AI')
  assert.ok(user.includes('Explain why it is a risk.'))
  assert.equal(r.results.why.status, 'met')
  // grounding still applies: a met with no real quote becomes partly
  const r2 = await checkLab(lab, { tool, complete: async () => JSON.stringify({ goals: [{ id: 'why', status: 'met', evidence: rubric, feedback: '' }] }) })
  assert.equal(r2.results.why.status, 'partly', 'quoting the rubric back is not evidence')
})

test('the rubric is capped, stripped of control characters, and ignored on other kinds', async () => {
  const long = `a\u0000b${'x'.repeat(5000)}`
  const lab = readLab(el('cyber-lab', { 'lab-id': 'r' },
    el('cyber-lab-goal', { 'goal-id': 'why', kind: 'judgement', rubric: long }, 'Explain.'),
    el('cyber-lab-goal', { 'goal-id': 'cmd', kind: 'command', pattern: 'ls', rubric: 'secret' }, 'List.'),
  ))
  assert.ok(lab.goals[0].rubric.length <= 2000 && !lab.goals[0].rubric.includes('\u0000'))
  assert.equal(lab.goals[1].rubric, '')
})

test('the goal element renders the rubric nowhere a learner sees, and says in edit mode it is not secret', () => {
  const s = read('elements/cyber-lab/lib/cyber-lab-goal.js')
  const render = s.slice(s.indexOf('  render() {'), s.indexOf('  renderAuthorNotes('))
  assert.ok(!/rubric/.test(render), 'the learner view never reads the rubric')
  assert.ok(/editRubric/.test(s))
  assert.match(GOAL_STRINGS.editRubric, /not secret/)
  const props = JSON.parse(read('elements/cyber-lab/lib/cyber-lab-goal.haxProperties.json'))
  const field = (p) => props.settings.configure.find((x) => x.property === p)
  assert.match(field('rubric').description, /not secret/)
  assert.match(field('rubric').description, /never put an answer/)
  assert.match(field('pattern').description, /page source/)
  assert.match(field('pattern').description, /how, not an answer/)
  assert.deepEqual(Object.keys(field('kind').options), ['', 'command', 'judgement'])
  assert.equal(field('need').inputMethod, 'number')
})

// ------------------------------------------------------------ one place for AI settings

test('the AI settings are one element for the site: no lab renders its own provider or key fields', () => {
  const lab = read('elements/cyber-lab/cyber-lab.js')
  assert.ok(!/id="ai-key"|id="ai-provider"|type="password"/.test(lab), 'the key field is not in <cyber-lab>')
  assert.ok(/openAiSettings\(/.test(lab), 'each lab opens the shared settings')
  const settings = read('elements/cyber-lab/lib/cyber-lab-settings.js').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '')
  assert.ok(/type="password"/.test(settings))
  assert.ok(/document\.body\.appendChild|doc\.body\.appendChild/.test(settings), 'the dialog lives outside the page content, so HAX never saves it')
  assert.ok(!/sessionStorage|localStorage/.test(settings), 'the element never touches storage itself: lib/ai-store.js decides')
  assert.ok(LAB_STRINGS.aiButton && SETTINGS_STRINGS.aiKey && SETTINGS_STRINGS.aiRememberHelp)
  assert.ok(!('aiKey' in LAB_STRINGS), 'the lab no longer carries the key field strings')
})

test('the old runner and its settings page are unchanged and still share labs/shared/ai-settings.js', () => {
  const settings = read('labs/settings/settings.js')
  assert.ok(/shared\/ai-settings\.js/.test(settings))
  assert.ok(fs.existsSync(path.join(root, 'labs/settings/index.html')))
})

test('property: hostile need, pattern, rubric and kind attributes never throw and never leak into the AI request', async () => {
  await fc.assert(fc.asyncProperty(
    fc.record({ kind: fc.oneof(fc.constantFrom('command', 'judgement', 'COMMAND', ''), fc.string()), need: fc.string({ maxLength: 8 }), pattern: fc.string({ maxLength: 80 }), rubric: fc.string({ maxLength: 300 }) }),
    fc.array(fc.string({ maxLength: 120 }), { maxLength: 6 }),
    async (a, commands) => {
      const lab = readLab(el('cyber-lab', { 'lab-id': 'fuzz' }, el('cyber-lab-goal', { 'goal-id': 'g', ...a }, 'Goal text.')))
      let sent = ''
      const r = await checkLab(lab, { tool: { commands, queries: [], notes: '' }, answers: { g: 'x' }, complete: async (m) => { sent = JSON.stringify(m); return '{"goals":[]}' } })
      assert.ok(['met', 'partly', 'not_yet'].includes(r.results.g.status))
      if (lab.goals[0].kind !== 'judgement') assert.equal(sent, '', 'only judgement goals reach the AI')
      return true
    },
  ), { seed: SEED, numRuns: 300 })
})
