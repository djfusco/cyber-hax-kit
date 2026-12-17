// Where a lab lives, what it says it needs, and the iframe's attributes.
// Pure: no DOM, no element. Tested in Node (test/lab-embed*.test.js).
//
//   resolveLab({ manifest, lab, version, src }, { pageOrigin, fetchImpl })
//   needsOf(resolved)                      what the lab says it needs
//   mayStartWithoutAsking(resolved, flag)  the author's opt-in, if it applies
//   frameAttributes({ ... })               sandbox, allow, src
//
// A manifest lists its origin's labs (version 1); `lab` names one, and may
// be left out when only one is listed. Every rule below applies to that
// lab's entry.
//
// Tier 1 (a manifest) speaks the hax-lab protocol. Tier 0 (a plain `src`)
// never does: no `hax-lab-host`, no connectLab (specs/lab-embed.md).
//
// Nothing here knows about goals' answers, AI settings, keys or progress,
// and nothing here sends them.

import { isOrigin } from '../../../labs/shared/hax-lab.js'
import { LAB_ID, MANIFEST_PATH, isVersion, pickLab, validateManifest } from '../../../labs/shared/hax-lab-manifest.js'

/** The same sandbox iframe-loader gives a cross-origin frame (docs/hosting.md). */
export const SANDBOX = 'allow-scripts allow-same-origin'
/** Copy buttons. */
export const ALLOW = 'clipboard-write'
/**
 * Also the lab's own AI reaching Ollama on this computer, only when its
 * manifest says needs.localAI: the older permission name and the two newer
 * ones, as iframe-loader gives them (the lab spec's allow list).
 */
export const ALLOW_LOCAL_AI = 'clipboard-write; local-network-access; local-network; loopback-network'
export const REFERRER = 'strict-origin-when-cross-origin'
/** The largest manifest we read, in characters (the lab spec's 64 KB cap). */
export const MANIFEST_MAX = 64 * 1024
export const FETCH_TIMEOUT = 10000
/** Frame heights we accept, in pixels. */
export const HEIGHT = Object.freeze({ min: 240, max: 2000 })

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]'])
/** True when an origin's host is this computer. */
export function isLoopback(origin) {
  try {
    return LOOPBACK.has(new URL(origin).hostname)
  } catch {
    return false
  }
}

/**
 * A lab address we may frame or fetch: https, no user name or password in
 * it, at most 2000 characters. Returns a URL or null. This refuses blob:,
 * data:, javascript: and file: addresses: a blob: URL's `origin` is its
 * creator's, so checking only the origin is not enough.
 * http on this computer (localhost, 127.0.0.1, [::1]) is for local work, so
 * it is accepted only when the page itself is on this computer: a published
 * page never reaches into the learner's machine.
 */
export function labUrl(s, { pageOrigin = '' } = {}) {
  if (typeof s !== 'string' || s.length === 0 || s.length > 2000) return null
  let u
  try {
    u = new URL(s)
  } catch {
    return null
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
  if (u.username || u.password) return null
  if (!isOrigin(u.origin)) return null
  if (u.protocol === 'http:' && !isLoopback(pageOrigin)) return null
  return u
}

/** True when the URL is a Tier 1 manifest. */
export const isManifestUrl = (s) => {
  // the shape only: loopback is allowed here, and checked again against the page when resolved
  const u = labUrl(s, { pageOrigin: 'http://localhost' })
  return !!u && u.pathname === MANIFEST_PATH
}

/** Read a body, giving up past `max` characters. */
async function readCapped(res, max) {
  const len = Number(res.headers && typeof res.headers.get === 'function' ? res.headers.get('content-length') : NaN)
  if (Number.isFinite(len) && len > max * 4) return null
  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader()
    const dec = new TextDecoder()
    let out = ''
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      out += dec.decode(value, { stream: true })
      if (out.length > max) {
        try {
          await reader.cancel()
        } catch {
          // gone already
        }
        return null
      }
    }
    out += dec.decode()
    return out.length > max ? null : out
  }
  const text = await res.text()
  return typeof text === 'string' && text.length <= max ? text : null
}

/**
 * Fetch a manifest: no cookies, no redirects, a size cap and a time limit.
 * Returns { ok: true, manifest } or { ok: false, error }.
 */
export async function fetchManifest(href, { fetchImpl = globalThis.fetch, timeoutMs = FETCH_TIMEOUT } = {}) {
  if (typeof fetchImpl !== 'function') return { ok: false, error: 'manifest-fetch' }
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null
  try {
    const res = await fetchImpl(href, {
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-cache',
      referrerPolicy: REFERRER,
      headers: { Accept: 'application/json' },
      ...(ctrl ? { signal: ctrl.signal } : {}),
    })
    if (!res || !res.ok) return { ok: false, error: 'manifest-fetch' }
    const body = await readCapped(res, MANIFEST_MAX)
    if (body === null) return { ok: false, error: 'manifest-invalid' }
    let manifest
    try {
      manifest = JSON.parse(body)
    } catch {
      // an HTML error page served as 200, say: it is not a manifest we could load
      return { ok: false, error: 'manifest-fetch' }
    }
    return { ok: true, manifest }
  } catch {
    return { ok: false, error: 'manifest-fetch' }
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/** `size` from a checked manifest: a capped minimum height, and an aspect ratio. */
export function sizeOf(m) {
  const s = m && m.size && typeof m.size === 'object' ? m.size : {}
  const minHeight = Number.isInteger(s.minHeight) && s.minHeight > 0 ? Math.min(s.minHeight, HEIGHT.max) : 0
  let aspect = null
  if (typeof s.aspect === 'string') {
    const [w, h] = s.aspect.split(':').map(Number)
    if (Number.isInteger(w) && Number.isInteger(h) && w > 0 && h > 0 && w <= 999 && h <= 999) aspect = [w, h]
  }
  return { minHeight, aspect }
}

/** What a checked manifest says it needs. `known` is false when it says nothing. */
function needsFrom(m) {
  const n = m && m.needs && typeof m.needs === 'object' && !Array.isArray(m.needs) ? m.needs : null
  if (!n) return { known: false, network: null, localAI: false, camera: false }
  let network = null
  if (Array.isArray(n.network)) network = [...new Set(n.network.filter((x) => typeof x === 'string'))].slice(0, 20)
  return { known: true, network, localAI: n.localAI === true, camera: n.camera === true }
}

const TIER0 = { mode: 'plain', lab: '', protocol: false, name: '', version: '', minHeight: 0, aspect: null, note: '', localAI: false, goals: [], needs: { known: false, network: null, localAI: false, camera: false } }

/** A Tier 0 lab: a plain address, framed but never spoken to. */
export function resolvePlain(src, { pageOrigin = '' } = {}) {
  if (!src) return { ok: false, error: 'no-lab' }
  const u = labUrl(src, { pageOrigin })
  if (!u) return { ok: false, error: 'bad-url' }
  if (pageOrigin && u.origin === pageOrigin) return { ok: false, error: 'same-origin' }
  return { ok: true, ...TIER0, labUrl: u.href, labOrigin: u.origin }
}

/**
 * A Tier 1 lab, from its manifest. `lab` is the lab's id in the manifest's
 * list; it may be empty when the manifest lists one lab. The entry's
 * addresses must be on the manifest's own origin (validateManifest), and so
 * must the versioned URL built from its `versions`: it is checked again
 * after the version goes in.
 */
export async function resolveManifest(manifestUrl, version = '', { lab: labId = '', pageOrigin = '', fetchImpl = globalThis.fetch, timeoutMs } = {}) {
  if (!manifestUrl) return { ok: false, error: 'no-lab' }
  const u = labUrl(manifestUrl, { pageOrigin })
  if (!u) return { ok: false, error: 'bad-url' }
  if (pageOrigin && u.origin === pageOrigin) return { ok: false, error: 'same-origin' }
  if (u.pathname !== MANIFEST_PATH) return { ok: false, error: 'manifest-url' }
  const want = String(version == null ? '' : version).trim()
  // a pinned version must match the spec's version pattern: no v1, latest or +build
  if (want && !isVersion(want)) return { ok: false, error: 'version' }
  const wantLab = typeof labId === 'string' ? labId.trim() : ''
  if (wantLab && !LAB_ID.test(wantLab)) return { ok: false, error: 'lab-unknown' }
  const got = await fetchManifest(u.href, { fetchImpl, timeoutMs })
  if (!got.ok) return got
  const check = validateManifest(got.manifest, u.href)
  if (!check.ok) return { ok: false, error: 'manifest-invalid', details: check.errors.slice(0, 5) }
  const picked = pickLab(check.labs, wantLab)
  if (!picked.ok) return { ok: false, error: picked.error }
  // from here on, every rule is about this one lab's entry
  const m = picked.lab
  let href = m.url
  let used = m.version
  let note = ''
  if (want && want !== m.version) {
    if (m.versions) {
      href = m.versions.replaceAll('{version}', encodeURIComponent(want))
      used = want
    } else {
      note = 'version-unavailable'
    }
  }
  const lab = labUrl(href, { pageOrigin })
  if (!lab || lab.origin !== u.origin) return { ok: false, error: 'manifest-invalid' }
  if (pageOrigin && lab.origin === pageOrigin) return { ok: false, error: 'same-origin' }
  const needs = needsFrom(m)
  return {
    ok: true,
    mode: 'manifest',
    lab: m.id,
    protocol: Array.isArray(m.protocol) && m.protocol.includes(1),
    labUrl: lab.href,
    labOrigin: lab.origin,
    name: String(m.name).trim().slice(0, 120),
    version: used,
    // the version the needs describe: a manifest describes its current version only
    currentVersion: m.version,
    ...sizeOf(m),
    note,
    localAI: needs.localAI,
    needs,
    goals: Array.isArray(m.goals) ? m.goals.map((g) => ({ id: g.id, label: String(g.label).slice(0, 200) })) : [],
  }
}

/**
 * The lab for an element's settings. A manifest wins. If there is none, or
 * it fails, a plain `src` gives Tier 0, with `fallbackFrom` saying why the
 * manifest was not used. Never throws.
 */
export async function resolveLab({ manifest = '', lab = '', version = '', src = '' } = {}, opts = {}) {
  if (!manifest && !src) return { ok: false, error: 'no-lab' }
  if (!manifest) return resolvePlain(src, opts)
  const r = await resolveManifest(manifest, version, { ...opts, lab })
  if (r.ok || !src) return r
  const plain = resolvePlain(src, opts)
  return plain.ok ? { ...plain, fallbackFrom: r.error } : { ...plain, manifestError: r.error }
}

/**
 * `<cyber-lab tool="…" tool-lab="…">`: a manifest address is Tier 1, with
 * `opts.lab` naming the lab in it; any other address is Tier 0 (a plain
 * embed that never speaks the protocol, so `lab` is not used).
 */
export const resolveTool = (tool, version = '', { lab = '', ...opts } = {}) =>
  resolveLab(isManifestUrl(tool) ? { manifest: tool, lab, version } : { src: tool || '' }, opts)

/** What the lab says it needs, for the needs panel. */
export function needsOf(resolved) {
  const n = (resolved && resolved.needs) || { known: false, network: null, localAI: false, camera: false }
  const origin = resolved ? resolved.labOrigin : ''
  const network = n.network === null ? null : n.network.map((x) => (x === 'self' ? { self: true, origin } : { self: x === origin, origin: x }))
  const others = network ? network.filter((x) => !x.self) : []
  return {
    known: n.known,
    network,
    others: others.map((x) => x.origin),
    localAI: n.localAI === true,
    camera: n.camera === true,
    onlySelf: n.known && network !== null && others.length === 0 && n.localAI !== true && n.camera !== true,
  }
}

/**
 * "Start without asking" is the author's opt-in, off by default. It applies
 * only to a Tier 1 lab whose manifest names its needs, and they are only its
 * own origin: no other origins, no local AI, no camera, and only for the
 * manifest's current version, since its needs describe that version only.
 * Anything else asks.
 */
export function mayStartWithoutAsking(resolved, flag) {
  return flag === true && !!resolved && resolved.ok === true && resolved.mode === 'manifest' && resolved.version === resolved.currentVersion && needsOf(resolved).onlySelf
}

/** The lab URL with ?hax-lab-host=<our origin>, so the lab knows whom to talk to. */
export function withHost(href, hostOrigin) {
  const u = new URL(href)
  u.searchParams.set('hax-lab-host', hostOrigin)
  return u.href
}

/**
 * The iframe's attributes. Only `protocol: true` (a Tier 1 lab that
 * speaks protocol 1) adds hax-lab-host and can get local network access;
 * anything else is treated as Tier 0. credentialless only on a cross-origin isolated page (COEP),
 * the way iframe-loader does it: there a frame from another origin is
 * blocked unless it loads credentialless or sends COEP and CORP.
 */
export function frameAttributes({ labUrl: href, hostOrigin, title, crossOriginIsolated = false, localAI = false, protocol = false }) {
  return {
    src: protocol === true ? withHost(href, hostOrigin) : new URL(href).href,
    title,
    sandbox: SANDBOX,
    allow: localAI === true && protocol === true ? ALLOW_LOCAL_AI : ALLOW,
    referrerpolicy: REFERRER,
    loading: 'lazy',
    credentialless: crossOriginIsolated === true,
  }
}

/** A lab's resize request, kept inside HEIGHT. */
export const clampHeight = (h) => Math.max(HEIGHT.min, Math.min(Number(h) || 0, HEIGHT.max))
