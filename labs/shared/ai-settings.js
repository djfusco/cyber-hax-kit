// Kit-wide AI settings, shared by every lab page served from the Kit.
//
// One OpenRouter key and one Ollama address for the whole Kit, and a provider
// and model for each part that uses AI:
//   terminal  lab 1's hint panel
//   soc       lab 4's SOC analyst
//   check     <cyber-lab>'s Check my progress, for goals the AI judges. It
//             runs on the site's own address, so on that address it is
//             usually the only part that is set.
// (The real Splunk lab in Docker is configured in its own .env file.)
//
// Where it is kept is the student's choice:
//   remember: false  sessionStorage: this browser tab only (the default)
//   remember: true   localStorage: this browser on this computer, until "Forget"
// The key is sent only to openrouter.ai. It is never put in a URL; the
// site passes only each part's default provider (?ai=ollama).
//
// Storage belongs to the Kit's address. Inside a site (embedded in HAX)
// every lab shares it; a lab opened in its own tab has separate storage.

export const STORE_KEY = 'cyberkit.ai.v1'
export const PARTS = ['terminal', 'soc', 'check']
export const PROVIDERS = ['none', 'ollama', 'openrouter']
export const DEFAULTS = {
  remember: false,
  ollamaUrl: 'http://localhost:11434',
  openrouterKey: '',
  parts: {
    terminal: { provider: 'none', ollamaModel: 'qwen3-coder-next:q4_K_M', openrouterModel: 'anthropic/claude-haiku-5.5' },
    soc: { provider: 'none', ollamaModel: 'qwen3-coder-next:q4_K_M', openrouterModel: 'anthropic/claude-haiku-5.5' },
    check: { provider: 'none', ollamaModel: 'qwen3-coder-next:q4_K_M', openrouterModel: 'anthropic/claude-haiku-5.5' },
  },
}

const clone = (x) => JSON.parse(JSON.stringify(x))
const str = (v, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined)

/** Keep only known, well-formed fields from untrusted stored data. */
export function normalize(raw) {
  const out = clone(DEFAULTS)
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  out.remember = raw.remember === true
  const url = str(raw.ollamaUrl)
  if (url && /^https?:\/\/[^\s"'<>]+$/.test(url)) out.ollamaUrl = url
  const key = str(raw.openrouterKey, 200)
  if (key !== undefined) out.openrouterKey = key
  for (const part of PARTS) {
    const p = raw.parts && raw.parts[part]
    if (!p || typeof p !== 'object') continue
    if (PROVIDERS.includes(p.provider)) out.parts[part].provider = p.provider
    const om = str(p.ollamaModel, 120)
    if (om) out.parts[part].ollamaModel = om
    const rm = str(p.openrouterModel, 120)
    if (rm && rm !== 'openrouter/auto') out.parts[part].openrouterModel = rm
  }
  return out
}

function stores(win) {
  const get = (name) => {
    try {
      return win[name] || null
    } catch {
      return null
    }
  }
  return { local: get('localStorage'), session: get('sessionStorage') }
}
// the in-memory fallback, per window (used when storage is blocked)
const memory = new WeakMap()

/**
 * Load the settings. Remembered settings win; then this tab's; then defaults.
 * `defaults` (from the site URL, e.g. { soc: 'openrouter' }) only fills
 * parts the student has not chosen yet.
 */
export function load(win = globalThis, defaults = {}) {
  const { local, session } = stores(win)
  let raw = null
  for (const s of [local, session]) {
    try {
      const v = s && s.getItem(STORE_KEY)
      if (v) {
        raw = JSON.parse(v)
        break
      }
    } catch {
      // blocked or corrupt storage: try the next one
    }
  }
  const mem = memory.get(win) || null
  const settings = normalize(raw || mem)
  if (!raw && !mem) {
    for (const part of PARTS) if (PROVIDERS.includes(defaults[part])) settings.parts[part].provider = defaults[part]
  }
  return settings
}

/** Save to the place the student chose, and clear the other one. Never throws. */
export function save(settings, win = globalThis) {
  const s = normalize(settings)
  memory.set(win, s)
  const { local, session } = stores(win)
  const [keep, drop] = s.remember ? [local, session] : [session, local]
  try {
    if (keep) keep.setItem(STORE_KEY, JSON.stringify(s))
  } catch {
    // storage blocked: the settings last for this page only
  }
  try {
    if (drop) drop.removeItem(STORE_KEY)
  } catch {
    // ignore
  }
  return s
}

/** Remove the key everywhere (keeps the provider choices). */
export function forgetKey(win = globalThis) {
  const s = load(win)
  s.openrouterKey = ''
  return save(s, win)
}

/** The settings one part needs, in the shape the labs use. */
export function forPart(settings, part) {
  const p = settings.parts[part] || DEFAULTS.parts.terminal
  return { provider: p.provider, ollamaUrl: settings.ollamaUrl, ollamaModel: p.ollamaModel, openrouterModel: p.openrouterModel, openrouterKey: settings.openrouterKey }
}

/** Write one part's settings back (the key and Ollama address are shared). */
export function updatePart(settings, part, value) {
  const s = normalize(settings)
  // only known parts: a name from page markup could otherwise be '__proto__'
  if (!PARTS.includes(part)) return s
  if (PROVIDERS.includes(value.provider)) s.parts[part].provider = value.provider
  if (typeof value.ollamaModel === 'string') s.parts[part].ollamaModel = value.ollamaModel.trim()
  if (typeof value.openrouterModel === 'string') s.parts[part].openrouterModel = value.openrouterModel.trim()
  if (typeof value.ollamaUrl === 'string') s.ollamaUrl = value.ollamaUrl.trim()
  if (typeof value.openrouterKey === 'string') s.openrouterKey = value.openrouterKey.trim()
  return normalize(s)
}

/** Each part's default provider from a lab page's URL (?ai=... or ?terminal=...&soc=...). */
export function urlDefaults(search, part) {
  const q = new URLSearchParams(search || '')
  const d = {}
  for (const p of PARTS) if (PROVIDERS.includes(q.get(p))) d[p] = q.get(p)
  if (part && PROVIDERS.includes(q.get('ai'))) d[part] = q.get('ai')
  return d
}
