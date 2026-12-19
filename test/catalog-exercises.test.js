// The one-time catalog conversion (redesign phase 4): every lab.yaml became
// <cyber-lab> HTML in catalog/**/exercise.html (scripts/convert-catalog.mjs).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { CATALOG } from '../src/data/catalog.js'
import { DEFAULT_LAB_ORIGIN, TOOL_LABS, TOOL_PATHS, labToExercise } from '../src/convert-lab.js'
import { readLab } from '../elements/cyber-lab/lib/model.js'
import { checkLab } from '../elements/cyber-lab/lib/check.js'
import { compilePattern } from '../elements/cyber-lab/lib/pattern.js'
import { parseHtml } from './_html.js'
import { decodeFixture } from '../labs/shared/fixture.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const fileOf = (lab) => path.join(root, 'catalog', lab.kind === 'mission' ? 'missions' : 'skills', lab.id, 'exercise.html')
const goalsOf = (lab) => (lab.kind === 'mission' ? lab.milestones : lab.goals) || []
const exercise = (lab) => {
  const els = parseHtml(fs.readFileSync(fileOf(lab), 'utf8'))
  assert.equal(els.length, 1, `${lab.id}: one <cyber-lab>`)
  assert.equal(els[0].localName, 'cyber-lab')
  return els[0]
}

test('every catalog lab converts, and its exercise.html is committed', () => {
  assert.ok(CATALOG.length >= 5)
  for (const lab of CATALOG) {
    const html = labToExercise(lab)
    const x = readLab(parseHtml(html)[0])
    assert.deepEqual(x.problems, [], `${lab.id} converts cleanly`)
    // after the conversion exercise.html is the source (edited in HAX), so
    // it may differ from a fresh conversion; it must exist
    assert.ok(fs.existsSync(fileOf(lab)), `${lab.id}: run node scripts/convert-catalog.mjs`)
  }
})

test('every exercise reads cleanly as a <cyber-lab>, with the same lab id and goals', () => {
  for (const lab of CATALOG) {
    const x = readLab(exercise(lab))
    assert.equal(x.id, lab.id)
    assert.equal(x.title, lab.title)
    assert.deepEqual(x.problems, [], `${lab.id}: ${JSON.stringify(x.problems)}`)
    assert.deepEqual(x.goals.map((g) => g.id), goalsOf(lab).map((g) => g.id))
    const p = TOOL_PATHS[lab.tool]
    // a web tool on its own site (tool: web) keeps its own address
    assert.equal(x.tool, lab.tool === 'web' ? lab.tool_url : p ? `${DEFAULT_LAB_ORIGIN}${p}` : '', `${lab.id}: the tool is on the default lab origin`)
    // a supplier file tool names its lab as <machineName>#<id>; plain tools name none
    assert.equal(x.toolLab, TOOL_LABS[lab.tool] ? `${new URL(DEFAULT_LAB_ORIGIN).hostname}#${TOOL_LABS[lab.tool]}` : '', `${lab.id}: tool-lab`)
  }
})

test('every hash in the HTML is one of the old lab.yaml accepted answers, and none is lost', () => {
  let hashes = 0
  for (const lab of CATALOG) {
    const x = readLab(exercise(lab))
    for (const g of goalsOf(lab)) {
      const got = x.goals.find((y) => y.id === g.id)
      if (g.evidence === 'answer') {
        assert.equal(got.kind, 'answer', `${lab.id} ${g.id}`)
        assert.equal(got.named, false, 'a plain answer goal: the whole answer must match')
        assert.deepEqual([...got.hashes].sort(), [...g.answer_sha256].sort(), `${lab.id} ${g.id}`)
        hashes += got.hashes.length
      } else if (g.indicators) {
        assert.equal(got.kind, 'answer', `${lab.id} ${g.id}`)
        assert.equal(got.named, true, 'indicators become "any N of these"')
        assert.equal(got.need, g.indicators.min)
        assert.deepEqual([...got.hashes].sort(), [...g.indicators.sha256].sort(), `${lab.id} ${g.id}`)
        hashes += got.hashes.length
      } else if (g.match) {
        assert.equal(got.kind, 'command', `${lab.id} ${g.id}`)
        assert.equal(got.pattern, g.match)
        assert.ok(compilePattern(g.match).ok)
      } else {
        assert.equal(got.kind, 'judgement', `${lab.id} ${g.id}`)
        assert.ok(got.rubric.includes(String(g.demonstration).replace(/\s+/g, ' ').trim()), `${lab.id} ${g.id}: the demonstration is the hidden rubric`)
      }
    }
  }
  assert.ok(hashes >= 15, `${hashes} hashes carried over`)
})

test('the converted command goals pass and fail the catalog fixtures the way lab.yaml did', async () => {
  let checked = 0
  for (const lab of CATALOG) {
    const dir = path.join(path.dirname(fileOf(lab)), 'fixtures')
    if (!fs.existsSync(dir)) continue
    const x = readLab(exercise(lab))
    const commandGoals = x.goals.filter((g) => g.kind === 'command').map((g) => g.id)
    if (!commandGoals.length) continue
    for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.json') && !n.endsWith('.private.json'))) {
      const fx = decodeFixture(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')))
      const commands = ((fx.evidence && fx.evidence.commands) || []).map((c) => (typeof c === 'string' ? c : c.command))
      const r = await checkLab(x, { tool: { commands, queries: [], notes: '' } })
      const met = new Set((fx.expect && fx.expect.met) || [])
      for (const id of commandGoals) {
        if (!met.has(id) && !(fx.expect && fx.expect.not_met && fx.expect.not_met.includes(id))) continue
        assert.equal(r.results[id].status === 'met', met.has(id), `${lab.id} ${f}: ${id}`)
        checked++
      }
    }
  }
  assert.ok(checked >= 4, `${checked} command checks`)
})

test('the conversion escapes what it copies: no markup can come from lab.yaml text', () => {
  const lab = { id: 'x-lab', kind: 'skill', title: '<img src=x onerror=alert(1)>', tool: 'none', goals: [{ id: 'g', title: '"><script>alert(1)</script>', evidence: 'answer', prompt: '" onmouseover="x', answer_sha256: ['a'.repeat(64)] }], hints: [{ goal: 'g', text: '</details><script>x</script>' }] }
  const html = labToExercise(lab)
  assert.ok(!/<script|<img|onmouseover="x/.test(html), html)
  const x = readLab(parseHtml(html)[0])
  assert.equal(x.goals[0].prompt, '" onmouseover="x')
})
