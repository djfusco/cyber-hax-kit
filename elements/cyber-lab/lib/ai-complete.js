// The learner's own AI, for goals it judges. Runs on the site's own origin,
// with the learner's settings from labs/shared/ai-settings.js (part "check").
// The tool never sees these settings or the key: nothing here talks to it.
//
// Two providers, as everywhere in the Kit:
//   ollama      the learner's Ollama (/api/chat), usually on localhost
//   openrouter  OpenRouter with the learner's own key, sent only to openrouter.ai
// One plain completion, no tools. Errors carry a short code the element
// turns into a translated message.

export const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions'
export const PART = 'check'

export class AiError extends Error {
  constructor(code, detail = '') {
    super(code)
    this.code = code
    this.detail = detail
  }
}

/** Whether the settings can make a call: a provider, and a key for OpenRouter. */
export function aiReady(s) {
  if (!s) return false
  if (s.provider === 'ollama') return !!s.ollamaModel && /^https?:\/\//.test(s.ollamaUrl || '')
  if (s.provider === 'openrouter') return !!s.openrouterKey && !!s.openrouterModel && s.openrouterModel !== 'openrouter/auto'
  return false
}

/** One completion: returns the model's text. */
export async function complete(s, messages, { fetchImpl = globalThis.fetch, origin = globalThis.location ? globalThis.location.origin : '' } = {}) {
  if (!aiReady(s)) throw new AiError('not-ready')
  let res
  if (s.provider === 'ollama') {
    try {
      res = await fetchImpl(`${s.ollamaUrl.replace(/\/+$/, '')}/api/chat`, {
        method: 'POST',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: s.ollamaModel, messages, stream: false, options: { temperature: 0.2 } }),
      })
    } catch {
      throw new AiError('ollama-unreachable')
    }
    if (res.status === 403) throw new AiError('ollama-refused')
    if (res.status === 404) throw new AiError('ollama-model')
    if (!res.ok) throw new AiError('http', String(res.status))
    const data = await res.json()
    return String((data && data.message && data.message.content) || '')
  }
  try {
    res = await fetchImpl(OPENROUTER_URL, {
      method: 'POST',
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s.openrouterKey}`, 'HTTP-Referer': origin, 'X-Title': 'Cyber Kit exercise check' },
      body: JSON.stringify({ model: s.openrouterModel, messages, temperature: 0.2 }),
    })
  } catch {
    throw new AiError('openrouter-unreachable')
  }
  const codes = { 401: 'openrouter-key', 402: 'openrouter-credit', 429: 'openrouter-rate', 404: 'openrouter-model' }
  if (!res.ok) throw new AiError(codes[res.status] || 'http', String(res.status))
  const data = await res.json()
  const msg = (data && data.choices && data.choices[0] && data.choices[0].message) || {}
  return String(msg.content || '')
}
