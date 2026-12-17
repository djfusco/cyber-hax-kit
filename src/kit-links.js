// The Kit's own address, and the lab pages under it. Pure: the wizard passes
// its location; tests use the default.
import { KIT } from './data/facts.js'

/** A safe Kit base URL: https, or http on this computer only. Ends with '/'. */
export function kitBase(url) {
  let u
  try {
    u = new URL(typeof url === 'string' && url ? url : KIT.defaultUrl)
  } catch {
    u = new URL(KIT.defaultUrl)
  }
  const local = u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname)
  if (u.protocol !== 'https:' && !local) u = new URL(KIT.defaultUrl)
  u.search = ''
  u.hash = ''
  if (!u.pathname.endsWith('/')) u.pathname = u.pathname.replace(/[^/]*$/, '')
  return u.href
}

/** Absolute links to every lab the site embeds or offers. */
export function kitLinks(url) {
  const base = kitBase(url)
  const at = (p) => new URL(p, base).href
  return {
    base,
    origin: new URL(base).origin,
    linux: at(KIT.labs.linux),
    soc: at(KIT.labs.soc),
    cyberchef: at(KIT.labs.cyberchef),
    dockerZip: at(KIT.labs.dockerZip),
    linuxSources: at(KIT.labs.linuxSources),
    settings: at(KIT.labs.settings),
    runner: at(KIT.labs.runner),
    progress: at(KIT.labs.progress),
    handshakePcap: at(KIT.labs.handshakePcap),
  }
}
