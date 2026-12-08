// "Your AI settings": one page for the Kit-wide AI settings (see
// labs/shared/ai-settings.js). DOM only; every value is shown with textContent.
// The checks send the key only to openrouter.ai, and spend nothing: they read
// the key's own details (/api/v1/key) and Ollama's version.

import { AI, COST_MODEL, costEstimate } from '../../src/data/facts.js'
import { PARTS, forgetKey, load, save, updatePart, urlDefaults } from '../shared/ai-settings.js'

const $ = (s) => document.querySelector(s)
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue
    if (k === 'text') n.textContent = v
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v)
    else n.setAttribute(k, v === true ? '' : v)
  }
  for (const c of kids.flat()) if (c != null && c !== false) n.append(c)
  return n
}

const LABELS = {
  terminal: { title: 'Lab 1: the terminal\'s AI hints', sends: 'your recent commands and terminal output' },
  soc: { title: 'Lab 4: the SOC analyst', sends: 'your questions and the log events it searches' },
  check: { title: 'Check my progress in exercises', sends: 'your work in the lab (commands, searches, notes and answers)' },
}
const PROVIDER_LABELS = { none: 'Off', ollama: 'Ollama on my computer', openrouter: 'OpenRouter with my key' }

// Only the parts this site has are listed (?parts=terminal,soc); defaults come from the wizard (?terminal=ollama&soc=openrouter).
const params = new URLSearchParams(location.search)
const shown = (params.get('parts') || PARTS.join(',')).split(',').filter((p) => PARTS.includes(p))
let all = load(globalThis, urlDefaults(location.search))

function render() {
  $('#parts').replaceChildren(...shown.map((part) => {
    const p = all.parts[part]
    const id = (x) => `${part}-${x}`
    return el('fieldset', { class: 'settings' },
      el('legend', { text: LABELS[part].title }),
      el('div', { class: 'field' }, el('label', { for: id('provider'), text: 'AI provider' }),
        el('select', { id: id('provider'), 'data-part': part, 'data-field': 'provider' }, ['none', 'ollama', 'openrouter'].map((v) => el('option', { value: v, selected: p.provider === v }, PROVIDER_LABELS[v])))),
      el('div', { class: 'field', hidden: p.provider !== 'ollama' }, el('label', { for: id('om'), text: 'Ollama model (must support tools for the SOC analyst)' }), el('input', { id: id('om'), type: 'text', spellcheck: 'false', value: p.ollamaModel, 'data-part': part, 'data-field': 'ollamaModel' })),
      el('div', { class: 'field', hidden: p.provider !== 'openrouter' }, el('label', { for: id('rm'), text: 'OpenRouter model (pin one; never openrouter/auto)' }), el('input', { id: id('rm'), type: 'text', spellcheck: 'false', value: p.openrouterModel, 'data-part': part, 'data-field': 'openrouterModel' })),
      el('p', { class: 'help', text: p.provider === 'none' ? 'AI help is off for this part. The lab still works without it.' : `This part sends ${LABELS[part].sends} to ${p.provider === 'ollama' ? 'Ollama on your computer' : 'OpenRouter'}.` }))
  }))
  const uses = (prov) => shown.some((part) => all.parts[part].provider === prov)
  $('#ollama-section').hidden = !uses('ollama')
  $('#openrouter-section').hidden = !uses('openrouter')
  $('#ollama-url').value = all.ollamaUrl
  $('#or-key').value = all.openrouterKey
  $('#remember').checked = all.remember
}

function commit(message) {
  all = save(all)
  render()
  $('#saved').textContent = message || (all.remember ? 'Saved on this computer. Every lab in your site uses these settings.' : 'Saved for this browser tab. Every lab in your site uses these settings.')
}

$('#parts').addEventListener('change', (e) => {
  const part = e.target.dataset.part
  if (!part) return
  all = updatePart(all, part, { [e.target.dataset.field]: e.target.value })
  commit()
})
$('#ollama-url').addEventListener('change', (e) => { all = updatePart(all, shown[0] || 'soc', { ollamaUrl: e.target.value }); commit() })
$('#or-key').addEventListener('change', (e) => { all = updatePart(all, shown[0] || 'soc', { openrouterKey: e.target.value }); commit() })
$('#remember').addEventListener('change', (e) => { all.remember = e.target.checked; commit() })
$('#forget').addEventListener('click', () => { all = forgetKey(); render(); $('#saved').textContent = 'Your key is forgotten in this browser.' })
globalThis.addEventListener('storage', () => { all = load(); render() })

$('#origins-cmd').textContent = `launchctl setenv OLLAMA_ORIGINS "${location.origin}"`
const est = costEstimate()
$('#cost-note').textContent = `Cost: ${AI.openrouter.modelName} costs $${AI.openrouter.inputPerMillionUsd.toFixed(2)} per million input tokens and $${AI.openrouter.outputPerMillionUsd.toFixed(2)} per million output tokens. ${COST_MODEL.weeks} weeks of the SOC lab at ${COST_MODEL.questionsPerWeek} questions a week is about $${est.usd.toFixed(2)}. Terminal hints are much smaller.`

$('#check-ollama').addEventListener('click', async () => {
  const out = $('#ollama-result')
  out.textContent = 'Checking…'
  try {
    const res = await fetch(`${all.ollamaUrl.replace(/\/+$/, '')}/api/version`)
    if (res.status === 403) throw new Error('refused this page: run the OLLAMA_ORIGINS fix above')
    const v = await res.json()
    out.textContent = `Ollama ${v.version} is reachable from this page.`
  } catch (e) {
    out.textContent = `Could not reach Ollama (${e.message === 'Failed to fetch' ? 'is the app running, and is the OLLAMA_ORIGINS fix done? Chrome may also ask to allow local network access' : e.message}).`
  }
})
$('#check-or').addEventListener('click', async () => {
  const out = $('#or-result')
  if (!all.openrouterKey) {
    out.textContent = 'Paste your key first.'
    return
  }
  out.textContent = 'Checking…'
  try {
    const res = await fetch('https://openrouter.ai/api/v1/key', { headers: { Authorization: `Bearer ${all.openrouterKey}` } })
    if (res.status === 401) throw new Error('OpenRouter did not accept this key')
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const d = (await res.json()).data || {}
    out.textContent = `Key accepted.${d.limit_remaining != null ? ` Credit left on this key: $${Number(d.limit_remaining).toFixed(2)}.` : ' This key has no credit limit: consider setting one.'}`
  } catch (e) {
    out.textContent = `Key check failed: ${e.message}.`
  }
})

render()
if (!shown.length) $('#parts').replaceChildren(el('p', { text: 'This site has no labs that use AI.' }))
