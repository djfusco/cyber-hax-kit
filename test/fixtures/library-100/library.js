// A fake library of 100 labs, for testing Kits at size (test/kits.test.js).
// Test data only: it is not in catalog/, is never built into a site, and a
// test checks that no real lab shares an id with it.

const TOPICS = ['packet-capture', 'log-triage', 'file-permissions', 'phishing-signs', 'hash-cracking', 'port-scanning', 'web-headers', 'dns-lookups', 'incident-notes', 'malware-strings']
const CONNECTIONS = ['page', 'window', 'program']
const LEVELS = ['beginner', 'intermediate', 'advanced']

/** 100 lab ids, such as fake-lab-042-port-scanning. */
export const FAKE_IDS = Object.freeze(Array.from({ length: 100 }, (_, i) => `fake-lab-${String(i + 1).padStart(3, '0')}-${TOPICS[i % TOPICS.length]}`))

/** LAB_INFO-shaped entries (src/kit.js), the fields the pickers and filters read. */
export const FAKE_INFO = Object.freeze(Object.fromEntries(FAKE_IDS.map((id, i) => {
  const connection = CONNECTIONS[i % 3]
  const topic = TOPICS[i % TOPICS.length].replace(/-/g, ' ')
  return [id, Object.freeze({
    kind: i % 4 === 3 ? 'mission' : 'skill',
    title: `Fake lab ${i + 1}: ${topic}`,
    summary: `Practise ${topic} in a lab made only for tests.`,
    level: LEVELS[i % 3],
    minutes: 15 + (i % 4) * 15,
    connection,
    needs: connection === 'program' ? [`Fake Tool ${i + 1}, to install`] : [],
  })]
})))
