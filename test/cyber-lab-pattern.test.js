// Command patterns (elements/cyber-lab/lib/pattern.js): a linear-time
// matcher, so a hostile pattern or a hostile command cannot hang the page.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fc from 'fast-check'
import { LIMITS, anyCommandMatches, compilePattern } from '../elements/cyber-lab/lib/pattern.js'
import { CATALOG } from '../src/data/catalog.js'

const SEED = Number(process.env.FC_SEED) || 4242

test('the patterns the catalog uses all compile, and agree with RegExp on the fixtures', () => {
  let n = 0
  for (const lab of CATALOG) {
    for (const g of lab.goals || lab.milestones || []) {
      if (!g.match) continue
      const p = compilePattern(g.match)
      assert.ok(p.ok, `${lab.id} ${g.id}: ${p.error}`)
      n++
    }
  }
  assert.ok(n >= 8)
  const yes = ['mkdir secure-data', 'MKDIR ~/secure-data', 'chmod 600 secrets.txt', 'ls -l', 'stat secrets.txt', 'xz -dc dispatch.bin > dispatch.tsv', 'hexdump -C dispatch.tsv | head']
  const no = ['mkdirsecure-data', 'chmod 777 secrets.txt', 'echo ls', 'gzip -d x']
  for (const lab of CATALOG) {
    for (const g of lab.goals || []) {
      if (!g.match) continue
      const re = new RegExp(g.match, 'i')
      for (const c of [...yes, ...no]) assert.equal(compilePattern(g.match).test(c), re.test(c), `${g.id} on ${c}`)
    }
  }
})

test('hostile patterns are refused with a reason, never run', () => {
  const refused = {
    '(a+)+$': 'nested',
    '(a*)*b': 'nested',
    '(x+x+)+y': 'nested',
    '((ab)*)+': 'nested',
    '(\\s*)?': 'nested',
    'a**': 'nothing-to-repeat',
    'a{2}{3}': 'nothing-to-repeat',
    '*a': 'nothing-to-repeat',
    '(a)\\1': 'unsupported',
    '(?=a)a': 'unsupported',
    '(?<!a)b': 'unsupported',
    '(?<n>a)': 'unsupported',
    '\\p{L}': 'unsupported',
    '\\k<n>': 'unsupported',
    '\\cJ': 'unsupported',
    'a{51}': 'too-big',
    '(abcdefghijabcdefghijabcdefghijabcdefghijx){50}': 'too-big',
    '\\b+': 'quantified-assertion',
    '^*': 'quantified-assertion',
    '(': 'unbalanced',
    'a)': 'unbalanced',
    '[a-': 'unbalanced',
    '[z-a]': 'syntax',
    '': 'empty',
    '   ': 'empty',
  }
  refused['a'.repeat(LIMITS.length + 1)] = 'too-long'
  for (const [p, code] of Object.entries(refused)) {
    const r = compilePattern(p)
    assert.equal(r.ok, false, p)
    assert.equal(r.error, code, `${p.slice(0, 40)}: ${r.error}`)
    assert.equal(anyCommandMatches(p, ['aaaa', 'ab']), false)
  }
  for (const v of [null, undefined, 42, {}, ['a']]) assert.equal(compilePattern(v).ok, false)
})

// Time for the fastest of three runs, so one slow moment on a shared CI runner
// doesn't count.
function fastest(fn) {
  let best = Infinity
  for (let i = 0; i < 3; i++) {
    const t0 = performance.now()
    fn()
    best = Math.min(best, performance.now() - t0)
  }
  return best
}

// Patterns that make a backtracking engine blow up on a long run of "a" with
// no match at the end.
const WORST = [
  'a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*b',
  '(a|a|a|a|a|a|a|a)(a|a|a|a|a|a|a|a)b',
  '[a-z]*[a-z]*[a-z]*[a-z]*[a-z]*[a-z]*[a-z]*c',
  '.*.*.*.*.*.*.*.*.*.*=',
  'a{0,50}a{0,50}a{0,50}a{0,50}b',
  '\\w*\\b\\w*\\b\\w*\\b\\w*z',
  // exponential for a backtracking engine, with no nested quantifier
  '(a|aa)+$',
  '(a|a?)b',
]
const evidence = (length) => Array.from({ length: 200 }, () => 'a'.repeat(length - 1) + '!')

test('the worst allowed patterns finish on the largest evidence a tool can send', () => {
  // 200 commands of 2000 characters (labs/shared/hax-lab.js LIMITS). The
  // ceiling only catches a hang; how the time grows is checked below, since a
  // fixed number of milliseconds depends on the machine.
  const commands = evidence(2000)
  for (const p of WORST) {
    const r = compilePattern(p)
    assert.ok(r.ok, `${p}: ${r.error}`)
    const t0 = performance.now()
    assert.equal(anyCommandMatches(p, commands), false)
    const ms = performance.now() - t0
    assert.ok(ms < 30000, `${p} took ${Math.round(ms)} ms`)
  }
})

test('the worst allowed patterns take time linear in the evidence', () => {
  // Doubling every command should about double the time. Quadratic would be
  // 4x; a backtracking engine on these patterns is far worse. 3x leaves room
  // for timer noise.
  for (const p of WORST) {
    const short = fastest(() => anyCommandMatches(p, evidence(1000)))
    const long = fastest(() => anyCommandMatches(p, evidence(2000)))
    assert.ok(long < 3 * short + 20, `${p}: ${Math.round(short)} ms, then ${Math.round(long)} ms at twice the length`)
  }
})

test('every command is tested on its own: ^ and $ are its start and end', () => {
  assert.equal(anyCommandMatches('^ls -l$', ['cd /tmp', 'ls -l']), true)
  assert.equal(anyCommandMatches('^ls -l$', ['cd /tmp; ls -l']), false)
  assert.equal(anyCommandMatches('tmp.ls', ['cd /tmp', 'ls']), false) // never across two commands
  assert.equal(anyCommandMatches('chmod', 'chmod 600 x'), false) // a string is not a list
  assert.equal(anyCommandMatches('chmod', [42, null, 'CHMOD 600 x']), true)
})

// a small grammar of patterns the matcher accepts, to compare with RegExp
const alphabet = ['a', 'b', 'A', '-', '.', ' ', '1', '_', '/']
const atom = fc.oneof(
  fc.constantFrom('a', 'b', 'B', '1', '-', ' ', '/', '\\.', '\\-', '\\/', '.', '\\d', '\\w', '\\s', '\\D', '\\W', '\\S', '[ab]', '[^a]', '[a-b1]', '[\\w-]', '[.]', '[^\\s]', '\\x61', '\\u0042'),
  fc.constantFrom('(?:ab|b)', '(a|-)', '(?:1|a b)', '(b)'),
)
const quant = fc.constantFrom('', '', '', '*', '+', '?', '{2}', '{0,2}', '{1,}', '*?', '+?')
const piece = fc.tuple(atom, quant).map(([a, q]) => a + q)
const anchor = fc.constantFrom('', '', '^', '\\b')
const tail = fc.constantFrom('', '', '$', '\\b', '\\B')
const branch = fc.tuple(anchor, fc.array(piece, { minLength: 1, maxLength: 5 }), tail).map(([h, ps, t]) => h + ps.join('') + t)
const pattern = fc.array(branch, { minLength: 1, maxLength: 3 }).map((bs) => bs.join('|'))
const input = fc.array(fc.constantFrom(...alphabet), { maxLength: 14 }).map((cs) => cs.join(''))

test('property: on patterns it accepts, the matcher agrees with RegExp (case-insensitive)', () => {
  fc.assert(fc.property(pattern, fc.array(input, { minLength: 1, maxLength: 6 }), (p, inputs) => {
    const r = compilePattern(p)
    if (!r.ok) return true // refused patterns are covered above
    const re = new RegExp(p, 'i')
    for (const s of inputs) if (r.test(s) !== re.test(s)) throw new Error(`${p} on ${JSON.stringify(s)}: ${r.test(s)} vs ${re.test(s)}`)
    return true
  }), { seed: SEED, numRuns: 1500 })
})

test('property: random text as a pattern never throws, and a refused one never matches', () => {
  fc.assert(fc.property(fc.string({ maxLength: 60 }), fc.string({ maxLength: 60 }), (p, cmd) => {
    const r = compilePattern(p)
    if (!r.ok) return anyCommandMatches(p, [cmd]) === false && typeof r.error === 'string'
    return typeof r.test(cmd) === 'boolean'
  }), { seed: SEED, numRuns: 2000 })
})
