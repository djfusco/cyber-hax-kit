// Open in HAX, the Kit's own sender (hax-handoff v1, kit-schema SPEC.md).
//
// The Kit sends the messages itself rather than load Make's open-in-hax.js
// into its page at run time. It follows the same rules:
// - post only to the Workbench's origin, never "*";
// - take messages only from the tab it opened, and only from that origin;
// - send the zip only after consent with allowed: true, and only once;
// - ignore a result before the offer, and a consent after the zip;
// - `size` is the zip's real size;
// - `kit.supplier` and the last lineage `source` are on this page's origin
//   (a Workbench ignores them otherwise).
// The message builders are pure, so the tests validate them against the
// pinned kit-schema (vendor/kit-schema). openInHax needs a browser.

import { KIT_LICENSE, KIT_NAME, kitIdFor, supplierAddress } from './kit-supplier.js'

export const PROTOCOL = 'hax-handoff'
export const VERSION = 1
const WAIT_MS = 5 * 60 * 1000

const message = (type, fields) => ({ protocol: PROTOCOL, version: VERSION, type, ...fields })
const isMessage = (data, type) => !!data && typeof data === 'object' && data.protocol === PROTOCOL && data.version === VERSION && data.type === type
const day = (date) => new Date(date).toISOString().slice(0, 10)

/**
 * The Kit a site came from: the supplier definition on the Kit's origin, and
 * the Kit id, which says whether the site carries its own code.
 */
export const kitRef = (kitBase, customCode, kitId) => ({ supplier: supplierAddress(kitBase), id: kitId || kitIdFor(customCode) })

/**
 * Which Kit an offer is from: { id, name, url }. Missing means the Cyber Kit
 * Generator at the Kit's base, whose id says whether the site carries code.
 * A named Kit must be on the Kit's origin, like everything an offer names.
 */
function kitOf(kit, kitBase) {
  if (!kit) return { id: null, name: KIT_NAME, url: kitBase }
  if (new URL(kit.url).origin !== new URL(kitBase).origin) throw new Error('a Kit must be on the Kit\'s own origin')
  return { id: kit.id, name: kit.name, url: kit.url }
}

/**
 * The lineage of a site the Kit builds: one entry, the site itself. It is a
 * new site, not a remix, so it is the original (modified: false). Its source
 * is the Kit's own address, on the sender's origin. Where each exercise came
 * from is in catalog/**\/lineage.json and on the site's Licences page.
 */
export function siteLineage({ title, kitBase, date, generator, customCode, kit }) {
  const k = kitOf(kit, kitBase)
  return [{
    title: String(title).slice(0, 200) || k.name,
    source: k.url,
    author: { name: k.name, url: k.url },
    license: { ...KIT_LICENSE },
    modified: false,
    date: day(date),
    kit: kitRef(kitBase, customCode, k.id),
    generator: { name: generator.name, url: generator.url },
  }]
}

/**
 * The offer message. customCode: whether the zip carries custom/build/custom.es6.js.
 * kit: { id, name, url } for a Kit other than the Cyber Kit Generator.
 */
export function offerMessage({ title, size, kitBase, generator, date, customCode, kit }) {
  const gen = { name: String(generator.name || '').slice(0, 100), url: String(generator.url || '') }
  return message('offer', {
    generator: gen,
    title: String(title || '').slice(0, 200),
    format: 'haxcms-zip',
    size,
    kit: kitRef(kitBase, customCode, kitOf(kit, kitBase).id),
    lineage: siteLineage({ title, kitBase, date, generator: gen, customCode, kit }),
  })
}

/**
 * Open the Workbench in a new tab and hand it the site. Call it from a click.
 * @param {{ zip: Blob, title: string, target: string, kitBase: string, generator: {name, url}, customCode: boolean, kit?: {id, name, url}, win?: Window }} o
 * @returns {Promise<{ok: boolean, name?: string, error?: string}>}
 */
export function openInHax({ zip, title, target, kitBase, generator, customCode, kit, win = globalThis }) {
  const url = new URL(target)
  if (!url.searchParams.has('handoff')) url.searchParams.set('handoff', '1')
  const tab = win.open(url.href, '_blank')
  if (!tab) return Promise.resolve({ ok: false, error: 'popup-blocked' })
  return new Promise((resolve) => {
    let done = false
    const timer = setTimeout(() => end({ ok: false, error: 'timeout' }), WAIT_MS)
    const watch = setInterval(() => { if (tab.closed) end({ ok: false, error: 'closed' }) }, 1000)
    function end(result) {
      if (done) return
      done = true
      clearTimeout(timer)
      clearInterval(watch)
      win.removeEventListener('message', onMessage)
      resolve(result)
    }
    const send = (data) => tab.postMessage(data, url.origin)
    let offered = false
    let sent = false
    function onMessage(event) {
      if (event.source !== tab || event.origin !== url.origin) return
      const data = event.data
      if (isMessage(data, 'ready') && !offered) {
        if (!Array.isArray(data.versions) || !data.versions.includes(VERSION)) return end({ ok: false, error: 'import-failed' })
        offered = true
        send(offerMessage({ title, size: zip.size, kitBase, generator, date: Date.now(), customCode, kit }))
      } else if (isMessage(data, 'consent') && offered && !sent) {
        // one answer per offer: a later consent can't send the zip again
        if (data.allowed === true) {
          sent = true
          send(message('payload', { data: zip }))
        } else end({ ok: false, error: 'declined' })
      } else if (isMessage(data, 'result') && offered) {
        // a result before the offer answers nothing we asked
        end(data.ok === true ? { ok: true, name: String(data.name || '') } : { ok: false, error: String(data.error || 'import-failed') })
      }
    }
    win.addEventListener('message', onMessage)
  })
}
