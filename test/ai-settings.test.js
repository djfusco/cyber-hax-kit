// Kit-wide AI settings (labs/shared/ai-settings.js): one key for every lab, a
// provider per part, and the student's choice of how long it is kept.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { STORE_KEY, forPart, forgetKey, load, normalize, save, updatePart, urlDefaults } from '../labs/shared/ai-settings.js'

function fakeWindow() {
  const mk = () => {
    const m = new Map()
    return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m }
  }
  return { localStorage: mk(), sessionStorage: mk() }
}

test('one key, a provider per part', () => {
  const w = fakeWindow()
  let s = load(w)
  s = updatePart(s, 'terminal', { provider: 'ollama' })
  s = updatePart(s, 'soc', { provider: 'openrouter', openrouterKey: 'my-key' })
  save(s, w)
  const again = load(w)
  assert.equal(forPart(again, 'terminal').provider, 'ollama')
  assert.equal(forPart(again, 'soc').provider, 'openrouter')
  assert.equal(forPart(again, 'terminal').openrouterKey, 'my-key', 'the key is shared by every part')
})

test('kept for this tab by default; remembered only when the student chooses', () => {
  const w = fakeWindow()
  save({ ...load(w), openrouterKey: 'k' }, w)
  assert.ok(w.sessionStorage._m.has(STORE_KEY))
  assert.ok(!w.localStorage._m.has(STORE_KEY))
  save({ ...load(w), remember: true }, w)
  assert.ok(w.localStorage._m.has(STORE_KEY))
  assert.ok(!w.sessionStorage._m.has(STORE_KEY), 'switching moves it, never keeps two copies')
  save({ ...load(w), remember: false }, w)
  assert.ok(!w.localStorage._m.has(STORE_KEY), 'turning remember off removes it from the computer')
})

test('Forget my key removes the key and keeps the choices', () => {
  const w = fakeWindow()
  save(updatePart({ ...load(w), remember: true }, 'soc', { provider: 'openrouter', openrouterKey: 'secret' }), w)
  const after = forgetKey(w)
  assert.equal(after.openrouterKey, '')
  assert.equal(after.parts.soc.provider, 'openrouter')
  assert.ok(!w.localStorage.getItem(STORE_KEY).includes('secret'))
})

test('Site defaults fill only parts the student has not set, and never carry a key', () => {
  assert.deepEqual(urlDefaults('?terminal=ollama&soc=openrouter&openrouterKey=x'), { terminal: 'ollama', soc: 'openrouter' })
  assert.deepEqual(urlDefaults('?ai=ollama', 'soc'), { soc: 'ollama' })
  assert.deepEqual(urlDefaults('?ai=evil'), {})
  const w = fakeWindow()
  assert.equal(load(w, { soc: 'openrouter' }).parts.soc.provider, 'openrouter')
  save(updatePart(load(w), 'soc', { provider: 'ollama' }), w)
  assert.equal(load(w, { soc: 'openrouter' }).parts.soc.provider, 'ollama', 'the student\'s own choice wins')
})

test('untrusted stored data is cleaned', () => {
  const n = normalize({ remember: 'yes', ollamaUrl: 'javascript:alert(1)', openrouterKey: 42, parts: { soc: { provider: 'gpt', openrouterModel: 'openrouter/auto' }, evil: { provider: 'ollama' } } })
  assert.equal(n.remember, false)
  assert.equal(n.ollamaUrl, 'http://localhost:11434')
  assert.equal(n.openrouterKey, '')
  assert.equal(n.parts.soc.provider, 'none')
  assert.equal(n.parts.soc.openrouterModel, 'anthropic/claude-haiku-5.5', 'openrouter/auto is never accepted')
  assert.equal(n.parts.evil, undefined)
})

test('blocked or corrupt storage never throws', () => {
  const broken = { localStorage: { getItem() { throw new Error('x') }, setItem() { throw new Error('x') }, removeItem() { throw new Error('x') } }, sessionStorage: { getItem: () => '{not json', setItem() { throw new Error('x') }, removeItem() {} } }
  assert.doesNotThrow(() => save(load(broken), broken))
  assert.equal(load(broken).parts.terminal.provider, 'none')
})

test('unknown part names are ignored (no prototype pollution)', () => {
  const s = updatePart(normalize({}), '__proto__', { provider: 'ollama', ollamaModel: 'x' })
  assert.equal({}.provider, undefined)
  assert.equal(Object.prototype.ollamaModel, undefined)
  assert.deepEqual(Object.keys(s.parts).sort(), ['check', 'soc', 'terminal'])
})
