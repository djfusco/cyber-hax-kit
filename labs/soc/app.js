// SOC console UI (DOM only). Logic lives in engine.js, guardrails.js, tools.js
// and ai.js, which the Node tests cover. Every piece of log data and model
// output is rendered as text (textContent), never as HTML.
//
// No <form> submissions: HAX embeds this page in a sandboxed iframe without
// allow-forms, where a form submit is blocked before any handler runs. The
// buttons and the Enter key call the handlers directly.

import { AI, COST_MODEL, SCENARIOS, costEstimate } from '../../src/data/facts.js'
import { loadEvents } from './engine.js'
import { SocTools, SERVER_INSTRUCTIONS } from './tools.js'
import { ask } from './ai.js'
import { forPart, forgetKey, load, save, updatePart, urlDefaults } from '../shared/ai-settings.js'
import { createLab, hostOriginFromPage } from '../shared/hax-lab.js'
import { CATALOG } from '../../src/data/catalog.js'
import { legacyEvidence, protocolEvidence, socGoals } from './evidence.js'

const $ = (s) => document.querySelector(s)
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue
    if (k === 'text') n.textContent = v
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v)
    else n.setAttribute(k, v === true ? '' : v)
  }
  for (const k of kids.flat()) if (k != null && k !== false) n.append(k)
  return n
}

const EXAMPLES = [
  '| tstats count where index=cyberlab by sourcetype',
  'index=cyberlab sourcetype=linux_secure action=failure | stats count by src | sort - count | head 5',
  'index=cyberlab sourcetype=linux_secure action=success | where NOT cidrmatch("10.0.0.0/8", src) | table _time host user src',
  'index=cyberlab sourcetype=linux_secure action=sudo | table _time host user command',
  'index=cyberlab sourcetype="cyberlab:firewall" direction=outbound | sort - bytes_out | head 5 | table _time src_ip dest_ip dest_port bytes_out',
  'index=cyberlab | delete',
]
const SUGGESTIONS = [
  'What indexes and data sources are available in Splunk?',
  'Investigate the available logs and determine whether there is evidence of a cybersecurity incident.',
  'Were any repeated authentication failures followed by a successful login?',
]

const state = { tools: null, history: [], busy: false, prompt: '', searches: [] }
// Kit-wide AI settings (labs/shared/ai-settings.js); this console is the 'soc' part
const PART = 'soc'
let all = load(globalThis, urlDefaults(location.search, PART))
let settings = forPart(all, PART)

// ------------------------------------------------------------ tabs
const tabs = ['search', 'ai', 'audit']
function select(name) {
  for (const t of tabs) {
    const on = t === name
    $(`#tab-${t}`).setAttribute('aria-selected', String(on))
    $(`#tab-${t}`).tabIndex = on ? 0 : -1
    $(`#panel-${t}`).hidden = !on
  }
}
for (const t of tabs) $(`#tab-${t}`).addEventListener('click', () => select(t))
$('.tabs').addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
  const i = tabs.findIndex((t) => $(`#tab-${t}`).getAttribute('aria-selected') === 'true')
  const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]
  select(next)
  $(`#tab-${next}`).focus()
})
if (/ai/.test(location.hash)) select('ai')

// ------------------------------------------------------------ data
const params = new URLSearchParams(location.search)
$('#scenario').replaceChildren(...SCENARIOS.map((s) => el('option', { value: s.id, selected: s.id === (params.get('scenario') || 'suspicious-account') }, s.id)))

async function loadScenario(id) {
  $('#data-status').textContent = `Loading ${id}…`
  try {
    const res = await fetch(`data/${id}.jsonl.gz`)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const text = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).text()
    const events = loadEvents(text.trim().split('\n').map((l) => JSON.parse(l)))
    state.tools = new SocTools(events)
    state.tools.onAudit(addAudit)
    state.history = []
    $('#audit-body').replaceChildren()
    $('#audit-count').textContent = '0'
    $('#chat').replaceChildren()
    const s = SCENARIOS.find((x) => x.id === id)
    $('#data-status').textContent = `${events.length.toLocaleString('en-US')} events loaded (index cyberlab, ${s ? s.story : id}). Times are UTC.`
  } catch (e) {
    $('#data-status').textContent = `Could not load the logs (${e.message}).`
  }
}
$('#scenario').addEventListener('change', (e) => loadScenario(e.target.value))

fetch('soc-analyst.md').then((r) => (r.ok ? r.text() : '')).then((t) => { state.prompt = `${t}\n\n${SERVER_INSTRUCTIONS}` }).catch(() => { state.prompt = SERVER_INSTRUCTIONS })

// ------------------------------------------------------------ results rendering
function resultTable(rows) {
  if (!rows.length) return el('p', { class: 'muted', text: 'No results.' })
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))].slice(0, 12)
  return el('div', { class: 'table-wrap' }, el('table', {},
    el('thead', {}, el('tr', {}, cols.map((c) => el('th', { scope: 'col', text: c })))),
    el('tbody', {}, rows.map((r) => el('tr', {}, cols.map((c) => el('td', { text: r[c] === undefined ? '' : Array.isArray(r[c]) ? r[c].join(', ') : String(r[c]) })))))))
}
function errorBox(result) {
  return el('div', { class: 'note bad', role: 'alert' }, el('strong', { text: `Refused: ${result.error.code}. ` }), result.error.message)
}

// ------------------------------------------------------------ search tab
$('#examples').replaceChildren(...EXAMPLES.map((q) => el('li', {}, el('button', { type: 'button', class: 'link', onclick: () => { $('#query').value = q; runUserSearch() } }, q))))
$('#search-btn').addEventListener('click', () => runUserSearch())
$('#query').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); runUserSearch() } })
function runUserSearch() {
  if (!state.tools) return
  state.searches.push({ query: $('#query').value.slice(0, 4000), at: new Date().toISOString() })
  if (state.searches.length > 200) state.searches.shift()
  const r = state.tools.searchSplunk({ query: $('#query').value, earliest_time: $('#earliest').value, latest_time: $('#latest').value, max_results: 500 })
  const out = $('#search-out')
  if (!r.ok) return out.replaceChildren(errorBox(r))
  out.replaceChildren(
    el('p', { class: 'muted', text: `${r.result_count} result${r.result_count === 1 ? '' : 's'}${r.truncated ? ' (showing the first 500)' : ''} · ran: ${r.executed_query}` }),
    resultTable(r.results))
}

// ------------------------------------------------------------ audit tab
function addAudit(rec) {
  const what = rec.executed_query || rec.error_code || rec.query || ''
  const row = el('tr', { class: rec.event === 'tool_error' ? 'err' : '' },
    el('td', { text: rec.ts.slice(11, 19) }), el('td', { text: rec.event }), el('td', { text: rec.tool || '' }), el('td', { text: rec.error_code ? `${rec.error_code}: ${rec.error}` : what }))
  $('#audit-body').prepend(row)
  $('#audit-count').textContent = String(state.tools.audit.length)
}

// ------------------------------------------------------------ AI settings
const est = costEstimate()
const perQuestion = (COST_MODEL.inputTokensPerQuestion / 1e6) * AI.openrouter.inputPerMillionUsd + (COST_MODEL.outputTokensPerQuestion / 1e6) * AI.openrouter.outputPerMillionUsd
$('#cost-note').textContent = `Cost before you ask: with ${AI.openrouter.modelName}, one investigation question is about $${perQuestion.toFixed(3)} (about ${COST_MODEL.inputTokensPerQuestion.toLocaleString('en-US')} input tokens, because each tool call resends the chat). ${COST_MODEL.weeks} weeks at ${COST_MODEL.questionsPerWeek} questions a week is about $${est.usd.toFixed(2)}. Set a credit limit on your key.`

function showSettings() {
  $('#provider').value = settings.provider
  $('#ollama-url').value = settings.ollamaUrl
  $('#ollama-model').value = settings.ollamaModel
  $('#or-model').value = settings.openrouterModel
  $('#or-key').value = settings.openrouterKey
  $('#remember').checked = all.remember
  for (const d of document.querySelectorAll('[data-for]')) d.hidden = d.dataset.for !== settings.provider
  $('#ai-current').textContent = `(${{ none: 'Off', ollama: 'Ollama', openrouter: 'OpenRouter' }[settings.provider]})`
  $('#ai-settings').open = settings.provider === 'none'
}
function readSettings() {
  all = updatePart(all, PART, { provider: $('#provider').value, ollamaUrl: $('#ollama-url').value, ollamaModel: $('#ollama-model').value, openrouterModel: $('#or-model').value, openrouterKey: $('#or-key').value })
  all.remember = $('#remember').checked
  all = save(all)
  settings = forPart(all, PART)
  for (const d of document.querySelectorAll('[data-for]')) d.hidden = d.dataset.for !== settings.provider
  $('#ai-current').textContent = `(${{ none: 'Off', ollama: 'Ollama', openrouter: 'OpenRouter' }[settings.provider]})`
}
$('#ai-settings').addEventListener('change', readSettings)
$('#or-clear').addEventListener('click', () => { all = forgetKey(); settings = forPart(all, PART); $('#or-key').value = '' })
// another lab or the settings page may change the shared settings: pick them up
globalThis.addEventListener('storage', () => { all = load(); settings = forPart(all, PART); showSettings() })
globalThis.addEventListener('focus', () => { all = load(); settings = forPart(all, PART) })
showSettings()

// ------------------------------------------------------------ AI chat
$('#suggestions').replaceChildren(...SUGGESTIONS.map((q) => el('li', {}, el('button', { type: 'button', class: 'link', onclick: () => { $('#question').value = q; $('#question').focus() } }, q))))
$('#new-chat').addEventListener('click', () => { state.history = []; $('#chat').replaceChildren() })

function toolBox(step) {
  const r = step.result
  const summary = r.ok === false ? `${step.name}: refused (${r.error.code})` : `${step.name}${step.args && step.args.query ? `: ${step.args.query}` : ''}`
  const body = [el('p', { class: 'muted', text: `Arguments: ${JSON.stringify(step.args)}` })]
  if (r.ok === false) body.push(errorBox(r))
  else if (r.results) body.push(el('p', { class: 'muted', text: `${r.result_count} results · ran: ${r.executed_query}${r.budget_note ? ` · ${r.budget_note}` : ''}` }), resultTable(r.results.slice(0, 50)))
  else body.push(el('pre', { text: JSON.stringify(r, null, 2).slice(0, 4000) }))
  return el('details', { class: `tool ${r.ok === false ? 'refused' : ''}` }, el('summary', {}, el('span', { class: 'tool-icon', 'aria-hidden': 'true', text: r.ok === false ? '⛔' : '🔎' }), ` ${summary}`), ...body)
}

$('#ask-btn').addEventListener('click', () => askQuestion())
$('#question').addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); askQuestion() } })
async function askQuestion() {
  const question = $('#question').value.trim()
  if (!question || state.busy || !state.tools) return
  state.busy = true
  $('#ask-btn').disabled = true
  const chat = $('#chat')
  chat.append(el('div', { class: 'msg user' }, el('strong', { text: 'You: ' }), question))
  const thinking = el('p', { class: 'muted', text: 'The analyst is working… (tool calls appear below as it makes them)' })
  const turn = el('div', { class: 'msg ai' }, el('strong', { text: 'Cyberlab SOC Analyst' }), thinking)
  chat.append(turn)
  $('#question').value = ''
  try {
    const out = await ask({
      settings,
      socTools: state.tools,
      systemPrompt: state.prompt,
      history: state.history,
      question,
      onStep: (s) => {
        if (s.kind === 'tool') turn.insertBefore(toolBox(s), thinking)
      },
    })
    state.history = out.history
    thinking.replaceWith(el('div', { class: 'answer', text: out.answer || '(no answer)' }))
  } catch (err) {
    thinking.replaceWith(el('div', { class: 'note bad', role: 'alert', text: err.message }))
  } finally {
    state.busy = false
    $('#ask-btn').disabled = false
  }
}

// Evidence for Check my progress, two ways.
// 1. Same address (labs/runner, used by every site built so far): the runner
//    reads window.cyberKitEvidence() from this frame. Kept as it was.
// 2. Any address (the hax-lab protocol): when a page embeds this console with
//    ?hax-lab-host=<its origin>, the console answers that page's
//    request-evidence over postMessage, to that origin only. No AI settings,
//    keys or progress are ever sent.
const evidenceNow = () => legacyEvidence({ scenario: $('#scenario').value, searches: state.searches, audit: state.tools ? state.tools.audit : [], history: state.history })
globalThis.cyberKitEvidence = evidenceNow

const hostOrigin = hostOriginFromPage(globalThis)
if (hostOrigin) {
  const lab = createLab({ hostOrigin, goals: socGoals(CATALOG), evidence: () => protocolEvidence(evidenceNow()) })
  // Say so plainly: the page around this console sees the learner's work here.
  const notice = $('#host-notice')
  notice.textContent = `The page this console is in (${hostOrigin}) can see your searches and chat here. Your AI settings and key are never shared with it.`
  notice.hidden = false
  // the body's own height, not the viewport's, so the frame can shrink too
  let last = -1
  const sendHeight = () => {
    const h = Math.ceil(document.body.getBoundingClientRect().height)
    if (h !== last) lab.resize((last = h))
  }
  if (typeof ResizeObserver === 'function') new ResizeObserver(sendHeight).observe(document.body)
}

loadScenario($('#scenario').value)
