// The tool's iframe and the hax-lab connection to it.
//
// Kept apart from <cyber-lab> on purpose: phase 3 moves this into its own
// element, <lab-embed> (specs/lab-embed.md in hax-cyber-platform). Nothing
// here knows about goals, answers, AI or progress, and nothing here sends
// them: the protocol has no message that could carry them.
//
//   resolveTool(tool, version, { pageOrigin })  where the tool lives
//   mountLabFrame(container, resolved, { ... })  the iframe plus connectLab
//
// `tool` is either a Tier 1 manifest (a URL ending in
// /.well-known/hax-lab.json), or a plain lab URL (Tier 0). A plain URL still
// gets the protocol: a lab that speaks it connects, one that doesn't is just
// an embed with an "open in its own tab" link.

import { connectLab, isOrigin } from '../../../labs/shared/hax-lab.js'
import { MANIFEST_PATH, validateManifest } from '../../../labs/shared/hax-lab-manifest.js'

/** The same sandbox iframe-loader gives a cross-origin frame (docs/hosting.md). */
export const SANDBOX = 'allow-scripts allow-same-origin'
/** Copy buttons. */
export const ALLOW = 'clipboard-write'
/** Also the tool's own AI reaching Ollama on localhost, only when its manifest says needs.localAI (docs/v2-elements.md, section 1). */
export const ALLOW_LOCAL_AI = 'clipboard-write; local-network-access'
export const REFERRER = 'strict-origin-when-cross-origin'
export const MANIFEST_MAX = 64 * 1024
const VERSION = /^[0-9A-Za-z][0-9A-Za-z.+-]{0,39}$/

function parse(url) {
  try {
    return typeof url === 'string' && url.length <= 2000 ? new URL(url) : null
  } catch {
    return null
  }
}

/** True when the URL is a Tier 1 manifest. */
export const isManifestUrl = (url) => {
  const u = parse(url)
  return !!u && u.pathname === MANIFEST_PATH
}

/**
 * Where the tool lives. Never throws. Returns
 *   { ok: true, mode: 'manifest'|'plain', labUrl, labOrigin, name, version, minHeight, note, localAI }
 *   { ok: false, error }   error: 'no-tool'|'bad-url'|'same-origin'|'manifest-fetch'|'manifest-invalid'|'version'
 * A manifest's addresses must be on the manifest's own origin
 * (validateManifest), and so must the versioned URL we build from it.
 */
export async function resolveTool(tool, version = '', { pageOrigin = '', fetchImpl = globalThis.fetch } = {}) {
  if (!tool) return { ok: false, error: 'no-tool' }
  const u = parse(tool)
  if (!u || !isOrigin(u.origin)) return { ok: false, error: 'bad-url' }
  if (pageOrigin && u.origin === pageOrigin) return { ok: false, error: 'same-origin' }
  if (!isManifestUrl(tool)) {
    return { ok: true, mode: 'plain', labUrl: u.href, labOrigin: u.origin, name: '', version: '', minHeight: 0, note: '', localAI: false }
  }
  let manifest
  try {
    const res = await fetchImpl(u.href, { credentials: 'omit', redirect: 'error', headers: { Accept: 'application/json' } })
    if (!res || !res.ok) return { ok: false, error: 'manifest-fetch' }
    const body = await res.text()
    if (body.length > MANIFEST_MAX) return { ok: false, error: 'manifest-invalid' }
    manifest = JSON.parse(body)
  } catch {
    return { ok: false, error: 'manifest-fetch' }
  }
  const check = validateManifest(manifest, u.href)
  if (!check.ok) return { ok: false, error: 'manifest-invalid', details: check.errors.slice(0, 5) }
  let labUrl = manifest.url
  let used = manifest.version
  let note = ''
  const want = String(version || '').trim()
  if (want && want !== manifest.version) {
    if (!VERSION.test(want)) return { ok: false, error: 'version' }
    if (manifest.versions) {
      labUrl = manifest.versions.replaceAll('{version}', encodeURIComponent(want))
      used = want
    } else {
      note = 'version-unavailable'
    }
  }
  const lab = parse(labUrl)
  if (!lab || lab.origin !== u.origin) return { ok: false, error: 'manifest-invalid' }
  const minHeight = manifest.size && Number.isInteger(manifest.size.minHeight) ? Math.min(manifest.size.minHeight, 2000) : 0
  const localAI = !!(manifest.needs && manifest.needs.localAI === true)
  return { ok: true, mode: 'manifest', labUrl: lab.href, labOrigin: lab.origin, name: String(manifest.name).slice(0, 120), version: used, minHeight, note, localAI }
}

/** The lab URL with ?hax-lab-host=<our origin>, so the lab knows whom to talk to. */
export function withHost(labUrl, hostOrigin) {
  const u = new URL(labUrl)
  u.searchParams.set('hax-lab-host', hostOrigin)
  return u.href
}

/**
 * The iframe's attributes. credentialless only on a cross-origin isolated
 * page (COEP), the way iframe-loader does it: there a frame from another
 * origin is blocked unless it loads credentialless or sends COEP and CORP.
 */
export function frameAttributes({ labUrl, hostOrigin, title, crossOriginIsolated = false, localAI = false }) {
  return {
    src: withHost(labUrl, hostOrigin),
    title,
    sandbox: SANDBOX,
    allow: localAI === true ? ALLOW_LOCAL_AI : ALLOW,
    referrerpolicy: REFERRER,
    loading: 'lazy',
    credentialless: crossOriginIsolated === true,
  }
}

/**
 * Put the tool's iframe in `container` and connect to it. connectLab is
 * started before the iframe loads, as hax-lab.js asks.
 * Returns { iframe, connection } (connection is null if the lab origin can't
 * be connected to).
 */
export function mountLabFrame(container, resolved, { title, context, onReady, win = globalThis, doc = globalThis.document } = {}) {
  const hostOrigin = win.location.origin
  const a = frameAttributes({ labUrl: resolved.labUrl, hostOrigin, title, crossOriginIsolated: win.crossOriginIsolated === true, localAI: resolved.localAI === true })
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
  let connection = null
  try {
    connection = connectLab(iframe, {
      labOrigin: resolved.labOrigin,
      context,
      onReady,
      win,
      // the frame keeps the height the page gives it; a lab's resize is a request
      onResize: (h) => { iframe.style.height = `${Math.max(240, Math.min(h, 2000))}px` },
    })
  } catch {
    connection = null
  }
  iframe.setAttribute('src', a.src)
  container.replaceChildren(iframe)
  return { iframe, connection }
}
