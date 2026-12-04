// The learner's typed work is kept up to a limit per field. The runner must
// show those limits and say when a field is full, so nothing is cut silently
// (PRAW 9b2e454c). Found in a browser check: notes past 20,000 characters were
// dropped from the saved draft and the check with no word to the learner.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { LIMITS, normalize } from '../labs/shared/work.js'

test('work.normalize keeps exactly the published limits', () => {
  const long = (n) => 'a'.repeat(n + 50)
  const out = normalize({ lab1: { answers: { g1: long(LIMITS.answer) }, finals: { f1: long(LIMITS.final) }, notes: long(LIMITS.notes) } })
  assert.equal(out.lab1.answers.g1.length, LIMITS.answer)
  assert.equal(out.lab1.finals.f1.length, LIMITS.final)
  assert.equal(out.lab1.notes.length, LIMITS.notes)
})

test('every runner field the draft keeps is limited in the page, with a message', () => {
  const src = fs.readFileSync(new URL('../labs/runner/runner.js', import.meta.url), 'utf8')
  assert.match(src, /function limited\(field, max\)/)
  assert.match(src, /setAttribute\('maxlength'/)
  assert.match(src, /This box is full/)
  for (const key of ['answer', 'notes', 'final']) assert.match(src, new RegExp(`work\\.LIMITS\\.${key}\\)`), `the ${key} field is limited`)
  // the notes label tells the limit up front
  assert.match(src, /up to \$\{work\.LIMITS\.notes\.toLocaleString\(\)\} characters/)
})
