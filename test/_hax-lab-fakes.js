// A fake pair of browser windows for the hax-lab tests: a host page and the
// lab frame inside it, each with its own origin. postMessage behaves the way
// browsers do: the data is structured-cloned, delivery is async, and a
// message is delivered only when the target origin matches (or is "*").
// Every call is logged, so a test can check nothing was posted to "*".

export function makeWindow(origin, search = '') {
  const listeners = new Set()
  const timers = new Map()
  let nextTimer = 1
  return {
    location: { origin, search },
    addEventListener(type, fn) { if (type === 'message') listeners.add(fn) },
    removeEventListener(type, fn) { if (type === 'message') listeners.delete(fn) },
    setTimeout(fn, ms) { const id = nextTimer++; timers.set(id, { fn, ms }); return id },
    clearTimeout(id) { timers.delete(id) },
    /** Run every pending timer once (in the order they were set). */
    runTimers() { const due = [...timers.entries()]; timers.clear(); for (const [, t] of due) t.fn() },
    /** Run only the timer that is due first. */
    runNextTimer() {
      const next = [...timers.entries()].sort((a, b) => a[1].ms - b[1].ms)[0]
      if (!next) return
      timers.delete(next[0])
      next[1].fn()
    },
    pendingTimers: () => timers.size,
    listenerCount: () => listeners.size,
    /** Deliver an event straight to this window, as an attacker could make the browser do. */
    dispatch(event) { for (const fn of [...listeners]) fn(event) },
  }
}

export function makePair({ hostOrigin = 'https://site.example.edu', labOrigin = 'https://labs.example.edu', search = '' } = {}) {
  const log = []
  const host = makeWindow(hostOrigin)
  const lab = makeWindow(labOrigin, search)
  // each side's handle on the other, as `event.source` gives it
  const labRef = { postMessage: (data, target) => send(host, lab, labRef, hostRef, data, target) }
  const hostRef = { postMessage: (data, target) => send(lab, host, hostRef, labRef, data, target) }
  // send(from, to, toRef, fromRefAsSeenByTo, ...)
  function send(from, to, _toRef, sourceSeenByTo, data, target) {
    log.push({ from: from.location.origin, to: to.location.origin, target, data: structuredClone(data) })
    if (target !== '*' && target !== to.location.origin) return
    const copy = structuredClone(data)
    setImmediate(() => to.dispatch({ data: copy, origin: from.location.origin, source: sourceSeenByTo }))
  }
  lab.parent = hostRef
  host.parent = host
  const iframe = { contentWindow: labRef, style: {} }
  return { host, lab, iframe, hostRef, labRef, log }
}

/** Let queued messages arrive. */
export const flush = async (n = 5) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)) }
