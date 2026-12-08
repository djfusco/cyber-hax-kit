// No answer text ever reaches the saved HTML of a <cyber-lab-goal>.
//
// HAX writes the "Add an accepted answer" setting as an `answer` attribute.
// AnswerKeyWriter (elements/cyber-lab/lib/answer-key.js) removes it at once
// and keeps the text in memory until a commit point, where only the hash is
// added to `match`. These tests save the element at every step and look for
// the answer, as typed and normalized. The same is checked in real Chrome
// with HAX's own serializer (see elements/cyber-lab/README.md, "The demo").
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fc from 'fast-check'
import { answerHash, normalizeAnswer } from '../labs/shared/hash.js'
import { AnswerKeyWriter } from '../elements/cyber-lab/lib/answer-key.js'
import { parseMatch } from '../elements/cyber-lab/lib/model.js'
import { el } from './_dom-fakes.js'

const fuzzConfig = (seed) => ({ seed: Number(process.env.FUZZ_SEED || seed), numRuns: Number(process.env.FUZZ_RUNS || 100) })

function setup(labId = 'linux-perms') {
  const goal = el('cyber-lab-goal', { 'goal-id': 'find-file' }, 'Find the file.')
  const lab = el('cyber-lab', { 'lab-id': labId }, goal)
  const writer = new AnswerKeyWriter(goal, () => lab.getAttribute('lab-id'))
  // what HAX's settings form does: set the attribute, which reaches the setter
  const haxWrites = (v) => { goal.setAttribute('answer', v); writer.take(v) }
  return { goal, lab, writer, haxWrites }
}
const leaks = (html, answer) => {
  const low = html.toLowerCase()
  const norm = normalizeAnswer(answer)
  return low.includes(answer.toLowerCase()) || (norm.length >= 3 && low.includes(norm)) || /\sanswer="/.test(html)
}

test('typing an answer: the attribute is gone at once, and only the hash is saved', async () => {
  const { lab, goal, writer, haxWrites } = setup()
  for (const partial of ['/sr', '/srv/sh', '/srv/share/notes.txt']) {
    haxWrites(partial)
    assert.equal(goal.getAttribute('answer'), null)
    assert.ok(!leaks(lab.html(), partial), 'nothing typed is in the page before the commit')
  }
  assert.ok(writer.pending)
  assert.deepEqual(await writer.commit(), { added: true, error: '' })
  const hashes = parseMatch(goal.getAttribute('match'))
  assert.deepEqual(hashes, [await answerHash('linux-perms', '/srv/share/notes.txt')], 'only the last full answer is accepted, not the partial ones')
  assert.ok(!leaks(lab.html(), '/srv/share/notes.txt'))
  assert.ok(!writer.pending, 'the text is forgotten after the commit')
})

test('several answers are added one at a time; a commit with nothing pending changes nothing', async () => {
  const { goal, writer, haxWrites } = setup()
  haxWrites('notes.txt')
  await writer.commit()
  haxWrites('NOTES.TXT')
  await writer.commit()
  haxWrites('report.csv')
  await writer.commit()
  assert.equal(parseMatch(goal.getAttribute('match')).length, 2, 'the same answer twice is one hash')
  const before = goal.getAttribute('match')
  assert.deepEqual(await writer.commit(), { added: false, error: '' })
  assert.equal(goal.getAttribute('match'), before)
})

test('without a lab id the answer is dropped, never kept or saved', async () => {
  const { lab, goal, writer, haxWrites } = setup('')
  haxWrites('secret-thing')
  assert.deepEqual(await writer.commit(), { added: false, error: 'lab-id' })
  assert.equal(goal.getAttribute('match'), null)
  assert.ok(!writer.pending)
  assert.ok(!leaks(lab.html(), 'secret-thing'))
})

test('an empty HAX write (the form clearing the field) keeps the pending answer', async () => {
  const { goal, writer, haxWrites } = setup()
  haxWrites('notes.txt')
  goal.removeAttribute('answer')
  writer.take(null)
  writer.take('')
  assert.ok(writer.pending)
  await writer.commit()
  assert.equal(parseMatch(goal.getAttribute('match')).length, 1)
})

test('property: whatever an author types, the saved HTML never holds it', async () => {
  const answer = fc.oneof(
    fc.string({ minLength: 3, maxLength: 60 }),
    fc.stringMatching(/^[a-z0-9./_-]{3,40}$/),
    fc.constantFrom('/etc/shadow', '203.0.113.77', 'm.okafor', 'svc update', '"Quoted."', '<script>alert(1)</script>', 'a"b&c<d'),
  ).filter((a) => normalizeAnswer(a).length >= 3)
  await fc.assert(fc.asyncProperty(fc.array(answer, { minLength: 1, maxLength: 4 }), async (answers) => {
    const { lab, goal, writer, haxWrites } = setup()
    for (const a of answers) {
      haxWrites(a)
      assert.ok(!/\sanswer="/.test(lab.html()))
      await writer.commit()
    }
    const html = lab.html()
    for (const a of answers) {
      // a hash's hex digits can't contain an answer of 3+ characters with a non-hex letter, so check those
      if (/[^0-9a-f]/i.test(normalizeAnswer(a))) assert.ok(!leaks(html, a), `leaked ${JSON.stringify(a)}`)
      assert.ok(parseMatch(goal.getAttribute('match')).includes(await answerHash('linux-perms', a)))
    }
  }), fuzzConfig(20261208))
})
