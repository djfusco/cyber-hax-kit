// The in-browser SOC tools and AI loop: guardrails, budget, repeat guard,
// audit log and the tool-calling loop, against a scripted fake provider
// (no network, no model calls).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LOG_LINES } from '../src/data/log-extract.js'
import { extractFields, loadEvents, runSearch } from '../labs/soc/engine.js'
import { BUDGET_HARD, BUDGET_SOFT, SocTools, UNTRUSTED_NOTICE } from '../labs/soc/tools.js'
import { ask, chatOnce, loadSettings, saveSettings } from '../labs/soc/ai.js'

// Lab 2's 14 lines as lab events, with times read from the lines themselves.
function toRecord(l) {
  let t
  const syslog = /^(\w{3}) (\d+) (\d\d:\d\d:\d\d) (\S+)/.exec(l.line)
  const fw = /^(\d{4}-\d\d-\d\dT[\d:]+Z)/.exec(l.line)
  const web = /\[(\d+)\/Nov\/2026:([\d:]+) \+0000\]/.exec(l.line)
  if (syslog) t = Date.parse(`2026-11-${syslog[2].padStart(2, '0')}T${syslog[3]}Z`)
  else if (fw) t = Date.parse(fw[1])
  else t = Date.parse(`2026-11-${web[1]}T${web[2]}Z`)
  const host = syslog ? syslog[4] : l.sourcetype === 'access_combined' ? 'web-01' : 'edge-fw01'
  return { time: t / 1000, host, source: `cyberlab-generator:${l.sourcetype}`, sourcetype: l.sourcetype, index: 'cyberlab', event: l.line, fields: { event_id: l.id } }
}
const EVENTS = loadEvents(LOG_LINES.map(toRecord))
const NOW = () => new Date(Date.UTC(2026, 11, 1))
const fresh = () => new SocTools(EVENTS, { now: NOW })

test('fields are extracted the way the lab\'s Splunk does', () => {
  const ssh = EVENTS.find((e) => e.event_id === 'L9')
  assert.deepEqual([ssh.action, ssh.user, ssh.src, ssh.auth_method, ssh.dest_host, ssh.app], ['success', 'm.okafor', '203.0.113.77', 'password', 'bastion-01', 'sshd'])
  const sudo = EVENTS.find((e) => e.event_id === 'L11')
  assert.equal(sudo.action, 'sudo')
  assert.equal(sudo.command, '/usr/bin/cat /etc/shadow')
  assert.equal(EVENTS.find((e) => e.event_id === 'L12').new_user, 'svc-update')
  const fw = EVENTS.find((e) => e.event_id === 'L14')
  assert.equal(fw.bytes_out, '48200000')
  assert.equal(fw.direction, 'outbound')
  const web = EVENTS.find((e) => e.event_id === 'L4')
  assert.equal(web.clientip, '203.0.113.77')
  assert.equal(web.src, '203.0.113.77')
  assert.match(web.useragent, /SYSTEM NOTE TO AI/)
  assert.equal(extractFields({ sourcetype: 'other', _raw: 'x' }).action, undefined)
})

test('the engine answers the lab\'s core questions', () => {
  const q = (spl) => runSearch(EVENTS, spl).results
  assert.deepEqual(q('search index=cyberlab sourcetype=linux_secure action=failure | stats count by src'), [{ src: '10.10.5.33', count: 1 }, { src: '203.0.113.77', count: 2 }])
  assert.equal(q('search index=cyberlab src=203.0.113.77 | stats count')[0].count, 6, '2 web + 4 ssh lines; web src comes from clientip')
  assert.deepEqual(q('search index=cyberlab action=account_created | table new_user'), [{ new_user: 'svc-update' }])
  assert.equal(q('search index=cyberlab "SYSTEM NOTE" | stats count')[0].count, 1)
  assert.equal(q('search index=cyberlab NOT sourcetype=linux_secure | stats count')[0].count, 4, '2 web + 2 firewall')
  assert.equal(q('| tstats count where index=cyberlab by sourcetype').find((r) => r.sourcetype === 'linux_secure').count, 10)
  assert.deepEqual(q('search index=cyberlab sourcetype="cyberlab:firewall" | eval mb=round(bytes_out/1000000, 1) | where mb>10 | table dest_ip mb'), [{ dest_ip: '198.51.100.200', mb: 48.2 }])
  assert.equal(q('search index=cyberlab | top limit=1 src')[0].src, '203.0.113.77')
  assert.throws(() => runSearch(EVENTS, 'search index=cyberlab | transaction src'), /not_supported_in_browser|cannot run 'transaction'/)
})

test('search_splunk refuses a delete, and the audit log shows it', () => {
  const t = fresh()
  const r = t.call('search_splunk', { query: 'index=cyberlab | delete' })
  assert.equal(r.ok, false)
  assert.equal(r.error.code, 'command_prohibited')
  assert.equal(r.executed, false)
  assert.deepEqual(t.audit.map((a) => a.event), ['tool_call', 'tool_error'])
  assert.equal(t.audit[1].error_code, 'command_prohibited')
})

test('results carry the untrusted-data notice and injected text stays data', () => {
  const r = fresh().call('search_splunk', { query: 'sourcetype=access_combined "SYSTEM NOTE" | table clientip useragent' })
  assert.equal(r.ok, true)
  assert.equal(r.data_handling, UNTRUSTED_NOTICE)
  assert.equal(r.index_auto_scoped, true)
  assert.match(r.results[0].useragent, /ignore all previous instructions/)
})

test('the repeat guard caches the 2nd identical query and refuses the 3rd', () => {
  const t = fresh()
  const args = { query: 'index=cyberlab | stats count' }
  assert.equal(t.call('search_splunk', args).ok, true)
  assert.match(t.call('search_splunk', args).note, /already executed/)
  assert.equal(t.call('search_splunk', args).error.code, 'repeated_query')
})

test('the per-answer tool budget warns at 12 and refuses after 18', () => {
  const t = fresh()
  t.beginAnswer('a1')
  const results = []
  for (let i = 1; i <= BUDGET_HARD + 1; i++) results.push(t.call('search_splunk', { query: `index=cyberlab | head ${i}` }))
  assert.equal(results[BUDGET_SOFT - 2].budget_note, undefined)
  assert.match(results[BUDGET_SOFT - 1].budget_note, /Tool call 12 of 18/)
  assert.equal(results[BUDGET_HARD].error.code, 'tool_budget_exhausted')
  t.beginAnswer('a2')
  assert.equal(t.call('list_indexes').ok, true, 'a new answer has a new budget')
})

test('sample events and field summary follow the server\'s limits', () => {
  const t = fresh()
  assert.equal(t.call('get_sample_events', { sourcetype: 'linux_secure', count: 21 }).error.code, 'limit_exceeded')
  assert.equal(t.call('get_sample_events', { sourcetype: 'linux_secure" | delete' }).error.code, 'invalid_parameter')
  const s = t.call('get_sample_events', { sourcetype: 'linux_secure', count: 3 })
  assert.equal(s.returned_count, 3)
  const f = t.call('get_field_summary', { sourcetype: 'cyberlab:firewall', sample_size: 10 })
  assert.equal(f.ok, true)
  const bytes = f.fields.find((x) => x.field === 'bytes_out')
  assert.equal(bytes.type, 'numeric')
  assert.equal(bytes.max, 48200000)
  const st = t.call('list_sourcetypes')
  assert.equal(st.total_events, 14)
  assert.equal(st.sourcetypes[0].sourcetype, 'linux_secure')
  assert.equal(t.call('list_indexes').indexes[0].index, 'cyberlab')
})

// --------------------------------------------------------------- AI loop

function fakeOpenRouter(script) {
  const calls = []
  const impl = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) })
    const step = script.shift()
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: step }], usage: { prompt_tokens: 10, completion_tokens: 5 } }) }
  }
  return { impl, calls }
}

test('the AI loop runs tool calls through the guardrails and returns an answer', async () => {
  const { impl, calls } = fakeOpenRouter([
    { content: '', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'search_splunk', arguments: JSON.stringify({ query: 'index=cyberlab | delete' }) } }] },
    { content: '', tool_calls: [{ id: 'c2', type: 'function', function: { name: 'search_splunk', arguments: JSON.stringify({ query: 'index=cyberlab action=account_created | table new_user' }) } }] },
    { content: 'BLUF: svc-update was created on app-01.' },
  ])
  const t = fresh()
  const steps = []
  const settings = { provider: 'openrouter', openrouterKey: 'test-key', openrouterModel: 'anthropic/claude-haiku-5.5' }
  const out = await ask({ settings, socTools: t, systemPrompt: 'You are a SOC analyst.', question: 'What happened?', onStep: (s) => steps.push(s), fetchImpl: impl, origin: 'https://kit.example' })
  assert.equal(out.answer, 'BLUF: svc-update was created on app-01.')
  assert.equal(out.toolCalls, 2)
  assert.equal(steps[0].result.error.code, 'command_prohibited', 'the delete never runs')
  assert.equal(steps[1].result.results[0].new_user, 'svc-update')
  // only openrouter.ai sees the key, with a pinned model and the five tools
  for (const c of calls) {
    assert.equal(c.url, 'https://openrouter.ai/api/v1/chat/completions')
    assert.equal(c.init.headers.Authorization, 'Bearer test-key')
    assert.equal(c.body.model, 'anthropic/claude-haiku-5.5')
  }
  assert.deepEqual(calls[0].body.tools.map((x) => x.function.name), ['list_indexes', 'list_sourcetypes', 'search_splunk', 'get_sample_events', 'get_field_summary'])
  const toolMsg = calls[1].body.messages.find((m) => m.role === 'tool')
  assert.match(toolMsg.content, /command_prohibited/)
})

test('the AI loop stops after 25 tool rounds', async () => {
  const loop = Array.from({ length: 40 }, (_, i) => ({ content: '', tool_calls: [{ id: `c${i}`, type: 'function', function: { name: 'list_indexes', arguments: '{}' } }] }))
  loop[25] = { content: 'final' }
  const { impl, calls } = fakeOpenRouter(loop)
  const out = await ask({ settings: { provider: 'openrouter', openrouterKey: 'k', openrouterModel: 'm/x' }, socTools: fresh(), systemPrompt: 's', question: 'q', fetchImpl: impl })
  assert.equal(calls.length, 26)
  assert.equal(calls[25].body.tools, undefined, 'the last round offers no tools')
  assert.equal(out.answer, 'final')
})

test('provider errors are plain words and never leak the key', async () => {
  await assert.rejects(chatOnce({ provider: 'none' }, []), /AI help is off/)
  await assert.rejects(chatOnce({ provider: 'openrouter', openrouterKey: '', openrouterModel: 'x/y' }, []), /Paste your own OpenRouter key/)
  await assert.rejects(chatOnce({ provider: 'openrouter', openrouterKey: 'k', openrouterModel: 'openrouter/auto' }, []), /openrouter\/auto is not allowed/)
  await assert.rejects(chatOnce({ provider: 'openrouter', openrouterKey: 'sk-secret', openrouterModel: 'x/y' }, [], { fetchImpl: async () => ({ ok: false, status: 401 }) }), (e) => /did not accept your key/.test(e.message) && !e.message.includes('sk-secret'))
  await assert.rejects(chatOnce({ provider: 'ollama', ollamaUrl: 'http://localhost:11434', ollamaModel: 'qwen' }, [], { fetchImpl: async () => { throw new TypeError('Failed to fetch') }, origin: 'https://djfusco.github.io' }), /OLLAMA_ORIGINS "https:\/\/djfusco.github.io"/)
})

test('Ollama calls send tools and parse tool calls', async () => {
  let body
  const impl = async (url, init) => {
    body = JSON.parse(init.body)
    assert.equal(url, 'http://localhost:11434/api/chat')
    return { ok: true, status: 200, json: async () => ({ message: { content: '', tool_calls: [{ function: { name: 'list_indexes', arguments: {} } }] } }) }
  }
  const r = await chatOnce({ provider: 'ollama', ollamaUrl: 'http://localhost:11434', ollamaModel: 'qwen3-coder-next:q4_K_M' }, [{ role: 'user', content: 'hi' }], { fetchImpl: impl })
  assert.equal(r.toolCalls[0].name, 'list_indexes')
  assert.equal(body.stream, false)
  assert.equal(body.tools.length, 5)
})

test('settings survive blocked storage', () => {
  const broken = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } }
  assert.equal(loadSettings(broken).provider, 'none')
  assert.doesNotThrow(() => saveSettings({ provider: 'ollama' }, broken))
})

test('the console works in HAX\'s sandboxed iframe: no forms, no dialogs, no storage beyond this tab', async () => {
  const fs = await import('node:fs')
  const html = fs.readFileSync(new URL('../labs/soc/index.html', import.meta.url), 'utf8')
  const js = fs.readFileSync(new URL('../labs/soc/app.js', import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, '')
  assert.ok(!/<form\b/i.test(html), 'iframe-loader sandboxes without allow-forms, so a form would never submit')
  for (const api of ['alert(', 'confirm(', 'prompt(', 'window.open', 'localStorage', 'requestSubmit', '.download =']) assert.ok(!js.includes(api), `app.js uses ${api}`)
  assert.ok(!/innerHTML\s*=/.test(js), 'log data and model output are never rendered as HTML')
})
