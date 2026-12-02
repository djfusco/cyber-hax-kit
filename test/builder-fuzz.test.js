// Property test for untrusted input (PRAW: "Property Tests For Untrusted
// Input"): any answers, any title, always a valid, escaped HAX site.
// Fixed seed so CI is repeatable; raise FUZZ_RUNS to hunt.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fc from 'fast-check'
import { buildAndCheck } from './_helpers.js'

const fuzzConfig = () => ({ seed: Number(process.env.FUZZ_SEED || 20261130), numRuns: Number(process.env.FUZZ_RUNS || 60) })

const answers = fc.record({
  goal: fc.oneof(fc.constantFrom('linux', 'soc', 'crypto', 'everything'), fc.string()),
  os: fc.oneof(fc.constantFrom('macos', 'windows', 'linux', 'chromeos'), fc.string()),
  memoryGb: fc.oneof(fc.integer({ min: -10, max: 5000 }), fc.string(), fc.constant(null)),
  appleSilicon: fc.oneof(fc.boolean(), fc.anything()),
  ai: fc.oneof(fc.constantFrom('ollama', 'openrouter', 'none'), fc.string()),
  labs: fc.oneof(fc.subarray(['dispatch-bin', 'linux-file-permissions', 'log-reading', 'crypto-basics', 'suspicious-account']), fc.array(fc.string()), fc.anything()),
  title: fc.oneof(fc.string(), fc.string({ unit: 'binary' }), fc.constantFrom('<img src=x onerror=alert(1)>', '"><script>', '../../etc', '\u0000‮')),
}, { requiredKeys: [] })

test('any answers build a site that HAX accepts, with the title escaped', () => {
  fc.assert(fc.property(answers, (a) => {
    const { result, files } = buildAndCheck(a)
    assert.equal(result.ok, true, JSON.stringify(result.problems))
    for (const [p, c] of Object.entries(files)) {
      if (p.endsWith('.html')) assert.ok(!/<(script|img)\b/i.test(c), `${p}: no injected markup`)
    }
  }), fuzzConfig())
})
