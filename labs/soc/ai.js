// The AI analyst: a tool-calling loop in the browser.
//
// Talks only to the student's own provider: local Ollama (/api/chat) or
// OpenRouter with the student's own key (/api/v1/chat/completions). The key
// is kept in this tab's sessionStorage and sent only to openrouter.ai. Every
// tool call goes through SocTools (guardrails, budget, audit log). As in the
// lab's Open WebUI, at most 25 tool rounds per answer.

import { TOOL_SCHEMAS } from './tools.js'

export const MAX_TOOL_ROUNDS = 25
export const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions'
export const DEFAULT_SETTINGS = { provider: 'none', ollamaUrl: 'http://localhost:11434', ollamaModel: 'qwen3-coder-next:q4_K_M', openrouterModel: 'anthropic/claude-haiku-5.5', openrouterKey: '' }
const STORE = 'cyberkit.soc.ai'

export function loadSettings(storage = globalThis.sessionStorage) {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(storage.getItem(STORE) || '{}') }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}
export function saveSettings(s, storage = globalThis.sessionStorage) {
  try {
    storage.setItem(STORE, JSON.stringify(s))
  } catch {
    // private window or storage blocked: settings last for this page only
  }
}

export class ProviderError extends Error {}

const tools = TOOL_SCHEMAS.map((t) => ({ type: 'function', function: t }))

/** One model turn. Returns { content, toolCalls: [{ id, name, args }] }. */
export async function chatOnce(settings, messages, { withTools = true, fetchImpl = globalThis.fetch, origin = globalThis.location ? globalThis.location.origin : '' } = {}) {
  if (settings.provider === 'ollama') {
    if (!settings.ollamaModel) throw new ProviderError('Choose an Ollama model first.')
    let res
    try {
      res = await fetchImpl(`${settings.ollamaUrl.replace(/\/+$/, '')}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: settings.ollamaModel, messages: messages.map(toOllama), tools: withTools ? tools : undefined, stream: false, options: { temperature: 0.2, num_ctx: 65536 } }),
      })
    } catch {
      throw new ProviderError(`Could not reach Ollama at ${settings.ollamaUrl}. Check the Ollama app is running and allows this page: on a Mac run launchctl setenv OLLAMA_ORIGINS "${origin}" then quit and reopen Ollama. Chrome may ask to let this site reach devices on your local network: click Allow.`)
    }
    if (res.status === 404) throw new ProviderError(`Ollama does not have the model "${settings.ollamaModel}". Run: ollama pull ${settings.ollamaModel}`)
    if (res.status === 403) throw new ProviderError(`Ollama refused this page. Run launchctl setenv OLLAMA_ORIGINS "${origin}" then quit and reopen Ollama.`)
    if (!res.ok) throw new ProviderError(`Ollama answered HTTP ${res.status}.`)
    const data = await res.json()
    const msg = data.message || {}
    return { content: msg.content || '', toolCalls: (msg.tool_calls || []).map((c, i) => ({ id: `call_${i}_${Date.now()}`, name: c.function.name, args: c.function.arguments || {} })) }
  }
  if (settings.provider === 'openrouter') {
    if (!settings.openrouterKey) throw new ProviderError('Paste your own OpenRouter key in AI settings first.')
    if (!settings.openrouterModel || settings.openrouterModel === 'openrouter/auto') throw new ProviderError('Pin an OpenRouter model id (for example anthropic/claude-haiku-5.5); openrouter/auto is not allowed.')
    let res
    try {
      res = await fetchImpl(OPENROUTER_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settings.openrouterKey}`, 'HTTP-Referer': origin, 'X-Title': 'Cyber Kit SOC console' },
        body: JSON.stringify({ model: settings.openrouterModel, messages, tools: withTools ? tools : undefined, temperature: 0.2 }),
      })
    } catch {
      throw new ProviderError('Could not reach openrouter.ai. Check your internet connection.')
    }
    const errors = { 401: 'OpenRouter did not accept your key. Copy it again from openrouter.ai/keys.', 402: 'Your OpenRouter key is out of credit. Raise its limit or add credit.', 429: 'OpenRouter is rate-limiting you. Wait a minute and ask again.', 404: `OpenRouter has no model "${settings.openrouterModel}".` }
    if (!res.ok) throw new ProviderError(errors[res.status] || `OpenRouter answered HTTP ${res.status}.`)
    const data = await res.json()
    const msg = (data.choices && data.choices[0] && data.choices[0].message) || {}
    const toolCalls = (msg.tool_calls || []).map((c) => {
      let args = {}
      try {
        args = typeof c.function.arguments === 'string' ? JSON.parse(c.function.arguments || '{}') : c.function.arguments || {}
      } catch {
        args = { __unparseable: c.function.arguments }
      }
      return { id: c.id, name: c.function.name, args }
    })
    return { content: msg.content || '', toolCalls, raw: msg, usage: data.usage }
  }
  throw new ProviderError('AI help is off. Open AI settings and choose Ollama on my computer, or OpenRouter with my key.')
}

// Ollama wants tool-call arguments as objects and tool results by name.
function toOllama(m) {
  if (m.role === 'assistant' && m.tool_calls) {
    return { role: 'assistant', content: m.content || '', tool_calls: m.tool_calls.map((c) => ({ function: { name: c.function.name, arguments: typeof c.function.arguments === 'string' ? JSON.parse(c.function.arguments) : c.function.arguments } })) }
  }
  if (m.role === 'tool') return { role: 'tool', content: m.content, tool_name: m.name }
  return { role: m.role, content: m.content }
}

/**
 * Answer one question: run the tool loop until the model writes an answer.
 * @param {{ settings, socTools, systemPrompt, history, question, onStep }} o
 *   onStep({ kind: 'tool'|'answer'|'error', ... }) reports progress to the UI.
 * @returns {Promise<{ answer: string, history: object[], toolCalls: number }>}
 */
export async function ask({ settings, socTools, systemPrompt, history = [], question, onStep = () => {}, fetchImpl, origin }) {
  const messages = [{ role: 'system', content: systemPrompt }, ...history, { role: 'user', content: question }]
  socTools.beginAnswer(`answer-${Date.now()}`)
  let calls = 0
  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const last = round === MAX_TOOL_ROUNDS
    const turn = await chatOnce(settings, messages, { withTools: !last, fetchImpl, origin })
    if (!turn.toolCalls.length || last) {
      const answer = turn.content || (last ? 'Tool-call iteration limit reached.' : '')
      messages.push({ role: 'assistant', content: answer })
      onStep({ kind: 'answer', answer, usage: turn.usage })
      return { answer, history: messages.slice(1), toolCalls: calls }
    }
    messages.push({ role: 'assistant', content: turn.content || '', tool_calls: turn.toolCalls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.args) } })) })
    for (const c of turn.toolCalls) {
      calls++
      const result = c.args && c.args.__unparseable !== undefined ? { ok: false, error: { code: 'invalid_arguments', message: 'Tool arguments were not valid JSON.' } } : socTools.call(c.name, c.args)
      onStep({ kind: 'tool', name: c.name, args: c.args, result })
      messages.push({ role: 'tool', tool_call_id: c.id, name: c.name, content: JSON.stringify(result) })
    }
  }
  return { answer: '', history: messages.slice(1), toolCalls: calls }
}
