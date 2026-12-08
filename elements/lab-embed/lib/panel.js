// The words of the panel shown before a lab loads: what it says it needs,
// as plain sentences (never colour or an icon alone). Pure, so the tests can
// check the text for each kind of lab.

import { needsOf } from './resolve.js'
import { REASONS, fill, hostOf } from './strings.js'

/**
 * { intro, items, claim } for the needs panel. `items` is a list of
 * sentences; `claim` is empty for Tier 0, which claims nothing.
 */
export function needsPanel(resolved, { name, t }) {
  const host = hostOf(resolved.labOrigin)
  if (resolved.mode === 'plain') {
    const intro = resolved.fallbackFrom
      ? fill(t.plainFallback, { reason: REASONS[resolved.fallbackFrom] || REASONS['manifest-invalid'], host })
      : fill(t.plainIntro, { host })
    return { intro, items: [], claim: '' }
  }
  const n = needsOf(resolved)
  if (!n.known) return { intro: fill(t.needsUnknown, { name, host }), items: [], claim: t.needsClaim }
  const items = []
  const current = resolved.currentVersion || resolved.version
  if (n.network === null) items.push(t.needsNetworkUnknown)
  else if (n.others.length) items.push(fill(t.needsNetworkOthers, { others: n.others.map(hostOf).join(', ') }))
  else items.push(t.needsNetworkSelf)
  if (n.localAI) items.push(t.needsLocalAI)
  if (n.camera) items.push(t.needsCamera)
  if (!n.localAI && !n.camera) items.push(t.needsNothingElse)
  if (resolved.version !== current) items.push(fill(t.needsOtherVersion, { version: resolved.version, current }))
  return { intro: fill(t.needsIntro, { name, host, current }), items, claim: t.needsClaim }
}
