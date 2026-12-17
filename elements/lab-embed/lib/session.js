// One lab in one place on a page: resolve it, wait for the learner (or the
// author's opt-in), mount the iframe, and speak the protocol. Plain JS, no
// Lit, so the events and the security rules are tested in Node with fake
// windows (test/lab-embed.test.js). <lab-embed> renders from `state`.
//
// Events, dispatched on `target` (the element), bubbling and composed (HAX
// keeps page content inside its own shadow roots, so page code needs them):
//   lab-embed-ready    { goals, name, version, labOrigin }   once per mount
//   lab-embed-outcome  { goal, label, result, evidence? }    shown, never counted
//   lab-embed-error    { error, fallback }                   a problem, in a code
//
// Phases: idle, resolving, ask (waiting for Start), loaded (framed; Tier 0
// stays here), connected (the lab said ready), error.

import { connectLab, RESULTS } from '../../../labs/shared/hax-lab.js'
import { clampHeight, frameAttributes, mayStartWithoutAsking, resolveLab } from './resolve.js'

const LOCALE = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{1,8}){0,4}$/
const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k)

/**
 * What the lab block tells the lab: theme and locale only. No AI settings,
 * and no learner id: the spec sends one only on a site launched to a
 * Waypoint that signs visitors in, and these sites have no sign-in.
 */
export function pageContext(win = globalThis, doc = globalThis.document) {
  let dark = false
  try {
    dark = !!(win.matchMedia && win.matchMedia('(prefers-color-scheme: dark)').matches)
  } catch {
    dark = false
  }
  const lang = String((doc && doc.documentElement && doc.documentElement.lang) || '').trim()
  return { theme: dark ? 'dark' : 'light', ...(LOCALE.test(lang) ? { locale: lang } : {}) }
}

/**
 * Put the lab's iframe in `container`. Tier 1 labs that speak protocol 1 get
 * `hax-lab-host` and connectLab, started before the frame loads. Tier 0
 * labs get neither. Returns { iframe, connection } (connection is null for
 * Tier 0, or if the origin can't be connected to).
 */
export function mountFrame(container, resolved, { title, context, onReady, onOutcome, win = globalThis, doc = globalThis.document } = {}) {
  const speaks = resolved.mode === 'supplier' && resolved.protocol === true
  const a = frameAttributes({
    labUrl: resolved.labUrl,
    hostOrigin: win.location.origin,
    title,
    crossOriginIsolated: win.crossOriginIsolated === true,
    localAI: resolved.localAI === true,
    protocol: speaks,
  })
  const iframe = doc.createElement('iframe')
  iframe.setAttribute('title', a.title)
  iframe.setAttribute('sandbox', a.sandbox)
  iframe.setAttribute('allow', a.allow)
  iframe.setAttribute('referrerpolicy', a.referrerpolicy)
  iframe.setAttribute('loading', a.loading)
  if (a.credentialless) {
    iframe.setAttribute('credentialless', '')
    try {
      iframe.credentialless = true
    } catch {
      // older browsers: the attribute is enough
    }
  }
  if (resolved.minHeight) iframe.style.minHeight = `${resolved.minHeight}px`
  if (resolved.aspect) iframe.style.aspectRatio = `${resolved.aspect[0]} / ${resolved.aspect[1]}`
  let connection = null
  if (speaks) {
    try {
      connection = connectLab(iframe, {
        labOrigin: resolved.labOrigin,
        context,
        onReady,
        onOutcome,
        win,
        // the frame keeps the height the page gives it; a lab's resize is a request
        onResize: (h) => {
          iframe.style.height = `${clampHeight(h)}px`
        },
      })
    } catch {
      connection = null
    }
  }
  iframe.setAttribute('src', a.src)
  container.replaceChildren(iframe)
  return { iframe, connection }
}

export class LabSession {
  /**
   * target    where events go (the element)
   * onChange  called after each state change, so the element re-renders
   */
  constructor(target, { win = globalThis, doc = globalThis.document, fetchImpl, onChange } = {}) {
    this.target = target
    this.win = win
    this.doc = doc
    this.fetchImpl = fetchImpl
    this.onChange = typeof onChange === 'function' ? onChange : () => {}
    this.state = { phase: 'idle' }
    this.outcomes = {}
    this._gen = 0
    this._conn = null
  }

  _set(next) {
    this.state = next
    this.onChange(this.state)
  }

  _emit(type, detail) {
    try {
      const Ev = this.win.CustomEvent || globalThis.CustomEvent
      this.target.dispatchEvent(new Ev(type, { detail, bubbles: true, composed: true }))
    } catch {
      // a listener's error is not ours
    }
  }

  /**
   * Resolve the lab. Returns the new state. `autoStart` is true when the
   * author's opt-in applies (mayStartWithoutAsking); the caller then mounts.
   */
  async resolve({ supplier = '', lab = '', version = '', src = '', approved = '', startWithoutAsking = false } = {}) {
    this.close()
    const gen = ++this._gen
    this.outcomes = {}
    if (!supplier && !src) {
      this._set({ phase: 'idle' })
      return this.state
    }
    this._set({ phase: 'resolving' })
    const r = await resolveLab(
      { supplier, lab, version, src, approved },
      { pageOrigin: this.win.location.origin, ...(this.fetchImpl ? { fetchImpl: this.fetchImpl } : {}) },
    )
    if (gen !== this._gen) return this.state
    if (!r.ok) {
      this._set({ phase: 'error', error: r.error, supplierError: r.supplierError || '' })
      this._emit('lab-embed-error', { error: r.error, fallback: false })
      return this.state
    }
    const autoStart = mayStartWithoutAsking(r, startWithoutAsking === true)
    this._set({ phase: 'ask', resolved: r, autoStart })
    if (r.fallbackFrom) this._emit('lab-embed-error', { error: r.fallbackFrom, fallback: true })
    return this.state
  }

  /** Mount the lab (the learner pressed Start, or the opt-in applied). */
  start(container, { title, resolved: seen } = {}) {
    if (this.state.phase !== 'ask' || !container) return false
    if (seen !== undefined && seen !== this.state.resolved) return false
    const resolved = this.state.resolved
    const gen = this._gen
    const goals = () => (this._conn && this._conn.goals()) || []
    const { iframe, connection } = mountFrame(container, resolved, {
      title,
      context: pageContext(this.win, this.doc),
      win: this.win,
      doc: this.doc,
      onReady: ({ goals: g }) => {
        if (gen !== this._gen) return
        this._set({ ...this.state, phase: 'connected', goals: g })
        this._emit('lab-embed-ready', { goals: g, name: resolved.name, version: resolved.version, labOrigin: resolved.labOrigin })
      },
      onOutcome: (o) => {
        if (gen !== this._gen || !RESULTS.includes(o.result)) return
        const g = goals().find((x) => x.id === o.goal)
        const label = (g && g.label) || o.goal
        // shown to the learner, never counted toward anything (Dave, 2026-12-08)
        const next = { goal: o.goal, label, result: o.result, ...(own(o, 'evidence') ? { evidence: o.evidence } : {}) }
        const keys = Object.keys(this.outcomes)
        if (!own(this.outcomes, o.goal) && keys.length >= 50) return
        this.outcomes = { ...this.outcomes, [o.goal]: next }
        this.onChange(this.state)
        this._emit('lab-embed-outcome', { ...next })
      },
    })
    this._conn = connection
    this.iframe = iframe
    this._set({ ...this.state, phase: 'loaded' })
    return true
  }

  /** True once the lab has said ready. */
  get connected() {
    return this.state.phase === 'connected' && !!this._conn
  }

  /** Ask the lab what the learner did. Rejects unless the lab is connected. */
  requestEvidence() {
    if (!this.connected) return Promise.reject(new Error('lab-embed: the lab is not connected'))
    return this._conn.requestEvidence()
  }

  /** Stop talking to the lab and forget it. The element clears the frame. */
  close() {
    this._gen++
    if (this._conn) this._conn.close()
    this._conn = null
    this.iframe = null
  }
}
