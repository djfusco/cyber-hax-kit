// The hax-lab helper (labs/shared/hax-lab.js): both sides of the Tier 2
// protocol, over a fake window pair with real origins (test/_hax-lab-fakes.js).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LIMITS, RESULTS, cleanEvidence, connectLab, createLab, hostOriginFromPage, isOrigin, parseMessage } from '../labs/shared/hax-lab.js'
import { flush, makePair, makeWindow } from './_hax-lab-fakes.js'

const HOST = 'https://site.example.edu'
const LAB = 'https://labs.example.edu'
const GOALS = [{ id: 'find_file', label: 'Find the file' }, { id: 'explain', label: 'Explain the risk' }]
const env = (type, f = {}) => ({ protocol: 'hax-lab', version: 1, type, ...f })
const noStar = (log) => {
  for (const m of log) assert.notEqual(m.target, '*', `posted to "*": ${JSON.stringify(m.data)}`)
}

function start({ goals = GOALS, evidence, context = { theme: 'dark', locale: 'en-US', learner: 'learner-7' }, onContext, ...hostOpts } = {}) {
  const p = makePair()
  const got = { outcomes: [], contexts: [], ready: [] }
  const host = connectLab(p.iframe, { labOrigin: LAB, context, win: p.host, onOutcome: (o) => got.outcomes.push(o), onReady: (r) => got.ready.push(r), ...hostOpts })
  const lab = createLab({ hostOrigin: HOST, goals, evidence, win: p.lab, onContext: (c) => { got.contexts.push(c); if (onContext) onContext(c) } })
  return { ...p, hostSide: host, labSide: lab, got }
}

test('handshake: ready carries the goals, the host answers with context', async () => {
  const s = start()
  const r = await s.hostSide.ready
  assert.deepEqual(r.goals, GOALS)
  await flush()
  assert.deepEqual(s.got.contexts, [{ theme: 'dark', locale: 'en-US', learner: 'learner-7' }])
  assert.deepEqual(s.labSide.context(), { theme: 'dark', locale: 'en-US', learner: 'learner-7' })
  assert.equal(s.got.ready.length, 1)
  // every message is exactly the envelope plus the type's fields
  for (const m of s.log) {
    assert.equal(m.data.protocol, 'hax-lab')
    assert.equal(m.data.version, 1)
  }
  assert.deepEqual(Object.keys(s.log[0].data).sort(), ['goals', 'protocol', 'type', 'version'])
  noStar(s.log)
})

test('posts go only to the one known origin', async () => {
  const s = start()
  await s.hostSide.ready
  s.hostSide.sendContext({ theme: 'light' })
  await s.hostSide.requestEvidence()
  s.labSide.outcome('find_file', 'met')
  s.labSide.resize(700)
  await flush()
  assert.ok(s.log.length >= 6)
  for (const m of s.log) assert.equal(m.target, m.from === HOST ? LAB : HOST)
  noStar(s.log)
})

test('request-evidence gets the lab\'s evidence back, cleaned', async () => {
  const s = start({ evidence: () => ({ commands: ['ls -la\u0007', 'find / -perm -o+w'], queries: ['index=x'], notes: 'saw \u202eit\r\nok' }) })
  await s.hostSide.ready
  const ev = await s.hostSide.requestEvidence()
  assert.deepEqual(ev, { commands: ['ls -la', 'find / -perm -o+w'], queries: ['index=x'], notes: 'saw it\nok', cut: 0 })
})

test('a request made before ready waits for it', async () => {
  const p = makePair()
  const host = connectLab(p.iframe, { labOrigin: LAB, win: p.host })
  const pending = host.requestEvidence()
  createLab({ hostOrigin: HOST, win: p.lab, evidence: () => ({ notes: 'hi' }) })
  assert.equal((await pending).notes, 'hi')
})

test('evidence that was not asked for, or comes before ready, is dropped', async () => {
  const p = makePair()
  let seen = 0
  const host = connectLab(p.iframe, { labOrigin: LAB, win: p.host, onOutcome: () => seen++ })
  // before ready: an outcome and evidence from the right frame are ignored
  p.hostRef.postMessage(env('outcome', { goal: 'a', result: 'met' }), HOST)
  p.hostRef.postMessage(env('evidence', { request: 'early-request-id', notes: 'x' }), HOST)
  await flush()
  assert.equal(seen, 0)
  assert.equal(host.goals(), null)
  p.hostRef.postMessage(env('ready'), HOST)
  await host.ready
  p.hostRef.postMessage(env('evidence', { request: 'unasked-request', notes: 'unasked' }), HOST)
  await flush()
  const lastRequest = () => p.log.filter((m) => m.data.type === 'request-evidence').at(-1).data.request
  // a late answer to a request that timed out can't resolve the next one
  const first = host.requestEvidence()
  await flush()
  const oldId = lastRequest()
  p.host.runTimers()
  await assert.rejects(first, /in time/)
  const ask = host.requestEvidence()
  await flush()
  const id = lastRequest()
  assert.notEqual(id, oldId)
  assert.match(id, /^[A-Za-z0-9_-]{16}$/)
  let settled = false
  ask.then(() => { settled = true })
  p.hostRef.postMessage(env('evidence', { request: oldId, notes: 'late' }), HOST)
  p.hostRef.postMessage(env('evidence', { notes: 'no id' }), HOST)
  await flush()
  assert.equal(settled, false)
  p.hostRef.postMessage(env('evidence', { request: id, notes: 'asked' }), HOST)
  assert.equal((await ask).notes, 'asked')
})

test('the lab echoes the request id', async () => {
  const s = start({ evidence: () => ({ notes: 'n' }) })
  await s.hostSide.ready
  await s.hostSide.requestEvidence()
  const req = s.log.find((m) => m.data.type === 'request-evidence').data
  const ans = s.log.find((m) => m.data.type === 'evidence').data
  assert.equal(ans.request, req.request)
  assert.deepEqual(Object.keys(req).sort(), ['protocol', 'request', 'type', 'version'])
})

test('outcome: reported once per check, only known goals and results', async () => {
  const s = start()
  await s.hostSide.ready
  s.labSide.outcome('find_file', 'met', 'found /tmp/x')
  s.labSide.outcome('explain', 'partly')
  await flush()
  assert.deepEqual(s.got.outcomes, [{ goal: 'find_file', result: 'met', evidence: 'found /tmp/x' }, { goal: 'explain', result: 'partly' }])
  assert.throws(() => s.labSide.outcome('find_file', 'passed'), /met, partly or not_yet/)
  assert.throws(() => s.labSide.outcome('nope', 'met'), /not one of this lab's goals/)
  // a lab that skips its own checks still can't get a bad record through
  s.hostRef.postMessage(env('outcome', { goal: 'find_file', result: 'passed' }), HOST)
  s.hostRef.postMessage(env('outcome', { goal: 'other_goal', result: 'met' }), HOST)
  s.hostRef.postMessage(env('outcome', { goal: 'find_file', result: 'met', evidence: { html: '<img onerror=x>' } }), HOST)
  await flush()
  assert.equal(s.got.outcomes.length, 2)
  assert.deepEqual(RESULTS, ['met', 'partly', 'not_yet'])
})

test('resize sets the frame height, capped', async () => {
  const s = start()
  await s.hostSide.ready
  s.labSide.resize(812.4)
  await flush()
  assert.equal(s.iframe.style.height, '812px')
  s.hostRef.postMessage(env('resize', { height: 1e9 }), HOST)
  await flush()
  assert.equal(s.iframe.style.height, `${LIMITS.height}px`)
  for (const h of [-1, NaN, Infinity, '900', null]) s.hostRef.postMessage(env('resize', { height: h }), HOST)
  await flush()
  assert.equal(s.iframe.style.height, `${LIMITS.height}px`)
})

test('messages from the wrong origin or the wrong window are ignored, on both sides', async () => {
  const s = start({ evidence: () => ({ notes: 'secret work' }) })
  await s.hostSide.ready
  await flush()
  const before = s.log.length
  // host side: right data, wrong origin; right origin, wrong source; no source
  s.host.dispatch({ data: env('outcome', { goal: 'find_file', result: 'met' }), origin: 'https://evil.example', source: s.labRef })
  s.host.dispatch({ data: env('outcome', { goal: 'find_file', result: 'met' }), origin: LAB, source: {} })
  s.host.dispatch({ data: env('outcome', { goal: 'find_file', result: 'met' }), origin: LAB, source: null })
  s.host.dispatch({ data: env('ready', { goals: [{ id: 'evil', label: 'x' }] }), origin: 'https://evil.example', source: s.labRef })
  // lab side: a request-evidence from anywhere but its host gets nothing
  s.lab.dispatch({ data: env('request-evidence', { request: 'forged-request-1' }), origin: 'https://evil.example', source: s.hostRef })
  s.lab.dispatch({ data: env('request-evidence', { request: 'forged-request-2' }), origin: HOST, source: {} })
  s.lab.dispatch({ data: env('context', { theme: 'light' }), origin: 'https://evil.example', source: s.hostRef })
  await flush()
  assert.equal(s.got.outcomes.length, 0)
  assert.deepEqual(s.hostSide.goals(), GOALS)
  assert.equal(s.log.length, before, 'the lab sent nothing in reply')
  assert.equal(s.labSide.context().theme, 'dark')
})

test('a second ready is a re-handshake: context is sent again, the first goals stay', async () => {
  const s = start()
  await s.hostSide.ready
  await flush()
  assert.equal(s.got.contexts.length, 1)
  s.hostRef.postMessage(env('ready', { goals: [{ id: 'swapped', label: 'Swapped' }] }), HOST)
  await flush()
  assert.equal(s.got.contexts.length, 2)
  assert.deepEqual(s.hostSide.goals(), GOALS)
  assert.equal(s.got.ready.length, 1)
  s.hostRef.postMessage(env('outcome', { goal: 'swapped', result: 'met' }), HOST)
  await flush()
  assert.equal(s.got.outcomes.length, 0)
})

test('the lab says ready again until the host answers, then stops', async () => {
  const p = makePair()
  const lab = createLab({ hostOrigin: HOST, win: p.lab })
  await flush()
  const readies = () => p.log.filter((m) => m.data.type === 'ready').length
  assert.equal(readies(), 1)
  p.lab.runNextTimer() // the host was not listening yet
  await flush()
  assert.ok(readies() >= 2)
  const host = connectLab(p.iframe, { labOrigin: LAB, win: p.host, context: { theme: 'light' } })
  p.lab.runNextTimer()
  await host.ready
  await flush()
  const n = readies()
  p.lab.runNextTimer()
  await flush()
  assert.equal(readies(), n)
  assert.deepEqual(lab.context(), { theme: 'light' })
  lab.close()
  assert.equal(p.lab.listenerCount(), 0)
})

test('origins: "*", "null", paths and plain http are refused at the start', () => {
  const p = makePair()
  for (const bad of ['*', 'null', '', 'https://labs.example.edu/', 'https://labs.example.edu/x', 'http://labs.example.edu', 'javascript:alert(1)', 'file:///etc', undefined, 5]) {
    assert.equal(isOrigin(bad), false, String(bad))
    assert.throws(() => createLab({ hostOrigin: bad, win: p.lab }), /hostOrigin/)
    assert.throws(() => connectLab(p.iframe, { labOrigin: bad, win: p.host }), /labOrigin/)
  }
  for (const ok of ['https://labs.example.edu', 'https://a.b:8443', 'http://localhost:5173', 'http://127.0.0.1:8080', 'http://[::1]:3000']) assert.ok(isOrigin(ok), ok)
  assert.equal(p.log.length, 0)
})

test('a lab on the site\'s own origin is refused (the iframe would not be a boundary)', () => {
  const p = makePair({ hostOrigin: LAB, labOrigin: LAB })
  assert.throws(() => connectLab(p.iframe, { labOrigin: LAB, win: p.host }), /different origin/)
})

test('a page that is not embedded does not start the lab side', () => {
  const w = makeWindow(LAB)
  w.parent = w
  assert.throws(() => createLab({ hostOrigin: HOST, win: w }), /not embedded/)
})

test('no AI settings, keys or progress cross: unknown fields and types are dropped', async () => {
  const s = start({ context: { theme: 'dark', aiSettings: { openrouterKey: 'sk-or-secret' }, progress: { met: 3 } } })
  await s.hostSide.ready
  await flush()
  assert.deepEqual(s.got.contexts, [{ theme: 'dark' }])
  s.hostSide.sendContext({ locale: 'fr', openrouterKey: 'sk-or-secret' })
  await flush()
  for (const m of s.log) assert.ok(!JSON.stringify(m.data).includes('sk-or-secret'), 'no key ever posted')
  // a lab asking for AI gets no answer, and the host offers nothing to ask
  const fromHost = () => s.log.filter((m) => m.from === HOST).length
  const before = fromHost()
  s.hostRef.postMessage(env('request-ai', { messages: [] }), HOST)
  await flush()
  assert.equal(fromHost(), before)
  assert.equal(parseMessage(env('request-ai'), 'lab'), null)
  assert.equal(parseMessage(env('ai', { key: 'x' }), 'host'), null)
})

test('parseMessage: strict envelope and types', () => {
  // envelope
  for (const bad of [null, 'ready', [], env('ready', { protocol: 'other' }), { ...env('ready'), version: 2 }, { ...env('ready'), version: '1' }, { protocol: 'hax-lab', type: 'ready' }, env('READY'), env('constructor'), env('__proto__'), env('toString')]) {
    assert.equal(parseMessage(bad, 'lab'), null, JSON.stringify(bad))
  }
  // direction: a lab can't send context, a host can't send outcome
  assert.equal(parseMessage(env('context', { theme: 'dark' }), 'lab'), null)
  assert.equal(parseMessage(env('outcome', { goal: 'a', result: 'met' }), 'host'), null)
  assert.equal(parseMessage(env('ready'), 'other'), null)
  // unknown fields are left out
  assert.deepEqual(parseMessage({ ...env('resize', { height: 5 }), extra: 1, origin: 'https://evil.example' }, 'lab'), env('resize', { height: 5 }))
  assert.deepEqual(parseMessage(JSON.parse('{"protocol":"hax-lab","version":1,"type":"request-evidence","request":"abcdefgh","__proto__":{"polluted":1}}'), 'host'), env('request-evidence', { request: 'abcdefgh' }))
  // the request id is required, and plain
  for (const r of [undefined, 5, 'short', 'has space in it', 'x'.repeat(65), '<script>alert</script>']) {
    assert.equal(parseMessage(env('request-evidence', r === undefined ? {} : { request: r }), 'host'), null, String(r))
    assert.equal(parseMessage(env('evidence', r === undefined ? {} : { request: r }), 'lab'), null, String(r))
  }
  assert.equal({}.polluted, undefined)
  // wrong types drop the message
  for (const m of [
    env('ready', { goals: 'a' }), env('ready', { goals: [{ id: 5 }] }), env('ready', { goals: [{ id: 'ok', label: 5 }] }), env('ready', { goals: [{ id: '../x' }] }),
    env('outcome', { goal: 'a' }), env('outcome', { goal: 'a', result: 'Met' }), env('outcome', { goal: 'a', result: 'met', evidence: 5 }), env('outcome', { goal: '', result: 'met' }),
    env('evidence', { request: 'abcdefgh', commands: 'ls' }), env('evidence', { request: 'abcdefgh', commands: [1] }), env('evidence', { request: 'abcdefgh', queries: [{}] }), env('evidence', { request: 'abcdefgh', notes: ['x'] }),
  ]) assert.equal(parseMessage(m, 'lab'), null, JSON.stringify(m))
  for (const m of [env('context', { theme: 'blue' }), env('context', { locale: 'en_US<' }), env('context', { learner: 'a b' }), env('context', { learner: 'x'.repeat(200) })]) {
    assert.equal(parseMessage(m, 'host'), null, JSON.stringify(m))
  }
  assert.equal(parseMessage(env('ready', { goals: Array.from({ length: LIMITS.goals + 1 }, (_, i) => ({ id: `g${i}`, label: `G ${i}` })) }), 'lab'), null)
})

test('every goal in ready has a label with something in it, or the message is dropped', () => {
  assert.deepEqual(parseMessage(env('ready', { goals: [{ id: 'g', label: ' Find it ' }] }), 'lab').goals, [{ id: 'g', label: 'Find it' }])
  for (const label of [undefined, '', '   ', '\u200b\u202e', '\t\n', '\ud800']) {
    const goal = label === undefined ? { id: 'g' } : { id: 'g', label }
    assert.equal(parseMessage(env('ready', { goals: [{ id: 'ok', label: 'OK' }, goal] }), 'lab'), null, JSON.stringify(goal))
  }
  // a ready with no goals at all is still fine
  assert.deepEqual(parseMessage(env('ready', {}), 'lab').goals, undefined)
  assert.deepEqual(parseMessage(env('ready', { goals: [] }), 'lab').goals, [])
  // the lab side refuses to start with a goal that has no label
  const p = makePair()
  assert.throws(() => createLab({ hostOrigin: HOST, goals: [{ id: 'g' }], win: p.lab }), /goals must be/)
})

test('lone surrogates are stripped from text; whole pairs stay', () => {
  assert.equal(parseMessage(env('ready', { goals: [{ id: 'g', label: 'a\ud800b\udc00c😀' }] }), 'lab').goals[0].label, 'abc😀')
  const ev = cleanEvidence({ commands: ['ls\udfff'], queries: [], notes: 'n\ud83d' })
  assert.deepEqual([ev.commands, ev.notes], [['ls'], 'n'])
})

test('evidence caps: per item, per list, notes and total, and the cut is counted', () => {
  const big = 'x'.repeat(LIMITS.item + 50)
  const e = cleanEvidence({ commands: [big], queries: Array.from({ length: LIMITS.items + 10 }, (_, i) => `q${i}`), notes: 'n'.repeat(LIMITS.notes + 7) })
  assert.equal(e.commands[0].length, LIMITS.item)
  assert.equal(e.queries.length, LIMITS.items)
  assert.equal(e.queries.at(-1), `q${LIMITS.items + 9}`, 'the newest are kept')
  assert.equal(e.notes.length, LIMITS.notes)
  assert.ok(e.cut >= 50 + 7 + 10 * 2)
  const many = cleanEvidence({ commands: Array.from({ length: LIMITS.items }, () => 'c'.repeat(LIMITS.item)), queries: Array.from({ length: LIMITS.items }, () => 'q'.repeat(LIMITS.item)), notes: 'n'.repeat(LIMITS.notes) })
  const total = many.notes.length + [...many.commands, ...many.queries].reduce((s, x) => s + x.length, 0)
  assert.ok(total <= LIMITS.evidence, `${total}`)
  assert.ok(many.cut > 0)
  // bidi marks, zero-width characters and Unicode line separators are stripped too
  const hidden = '\u200e\u200f\u061c\u200b\u200c\u200d\u2060\ufeff\u2028\u2029\u202e\u2066'
  assert.equal(cleanEvidence({ notes: `a${hidden}b`, commands: [`r${hidden}m`] }).notes, 'ab')
  assert.deepEqual(cleanEvidence({ commands: [`r${hidden}m`] }).commands, ['rm'])
  assert.equal(parseMessage(env('ready', { goals: [{ id: 'g', label: `Fi${hidden}nd` }] }), 'lab').goals[0].label, 'Find')
  // a cut label never ends in half a surrogate pair
  const label = parseMessage(env('ready', { goals: [{ id: 'g', label: `${'a'.repeat(LIMITS.goalLabel - 1)}😀` }] }), 'lab').goals[0].label
  assert.ok(!/[\ud800-\udbff]$/.test(label))
  assert.ok(label.length <= LIMITS.goalLabel)
  // a surrogate pair is never split by a cut
  const emoji = cleanEvidence({ notes: `${'a'.repeat(LIMITS.notes - 1)}😀` })
  assert.ok(!/[\ud800-\udbff]$/.test(emoji.notes))
  // lenient (the lab's own data): wrong types are skipped, not fatal
  assert.deepEqual(cleanEvidence({ commands: ['ls', 5, null], notes: 7 }, { strict: false }), { commands: ['ls'], queries: [], notes: '', cut: 0 })
  assert.deepEqual(cleanEvidence(null, { strict: false }), { commands: [], queries: [], notes: '', cut: 0 })
})

test('a lab whose evidence function throws still answers, with nothing', async () => {
  const s = start({ evidence: () => { throw new Error('boom') } })
  await s.hostSide.ready
  assert.deepEqual(await s.hostSide.requestEvidence(), { commands: [], queries: [], notes: '', cut: 0 })
})

test('requestEvidence times out, and close stops everything', async () => {
  const p = makePair()
  const host = connectLab(p.iframe, { labOrigin: LAB, win: p.host })
  p.hostRef.postMessage(env('ready'), HOST)
  await host.ready
  const a = host.requestEvidence()
  assert.equal(host.requestEvidence(), a, 'callers share one request')
  p.host.runTimers()
  await assert.rejects(a, /in time/)
  const b = host.requestEvidence()
  host.close()
  await assert.rejects(b, /closed/)
  await assert.rejects(host.requestEvidence(), /closed/)
  assert.equal(p.host.listenerCount(), 0)
})

test('hostOriginFromPage: only a valid origin that matches the real parent', () => {
  const page = (search, { anc, top = false } = {}) => {
    const w = makeWindow(LAB, search)
    w.parent = top ? w : {}
    if (anc) w.location.ancestorOrigins = anc
    return w
  }
  assert.equal(hostOriginFromPage(page(`?hax-lab-host=${encodeURIComponent(HOST)}`)), HOST)
  assert.equal(hostOriginFromPage(page(`?hax-lab-host=${encodeURIComponent(HOST)}`, { anc: [HOST] })), HOST)
  assert.equal(hostOriginFromPage(page(`?hax-lab-host=${encodeURIComponent(HOST)}`, { anc: ['https://evil.example'] })), '')
  assert.equal(hostOriginFromPage(page(`?hax-lab-host=${encodeURIComponent(HOST)}`, { top: true })), '')
  for (const v of ['*', 'null', `${HOST}/path`, 'http://site.example.edu', '']) assert.equal(hostOriginFromPage(page(`?hax-lab-host=${encodeURIComponent(v)}`)), '', v)
  assert.equal(hostOriginFromPage(page('')), '')
  assert.equal(hostOriginFromPage({}), '')
})
