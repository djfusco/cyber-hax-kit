// Answer hashing: lets the Kit check answers without shipping them.
//
// An answer is normalized, then hashed as sha256("<lab id>:<answer>"). The lab
// id salts the hash, so the same answer in two labs gives different hashes.
// Works in browsers and Node 24 (both have crypto.subtle).

/** Lower case, trimmed, inner whitespace collapsed, surrounding quotes and full stops dropped. */
export function normalizeAnswer(text) {
  return String(text == null ? '' : text)
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^["'`]+|["'`.,;:!?]+$/g, '')
    .trim()
}

export async function sha256hex(text) {
  const bytes = new TextEncoder().encode(text)
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** The hash stored in lab.yaml for an answer. */
export function answerHash(labId, answer) {
  return sha256hex(`${labId}:${normalizeAnswer(answer)}`)
}

/**
 * Candidate indicator tokens in free text: IPs, domains, file names, accounts,
 * paths, numbers. "ip 203.0.113.77, then curl" -> ['203.0.113.77', 'curl', ...]
 */
export function tokens(text) {
  const out = new Set()
  for (const m of String(text || '').matchAll(/[A-Za-z0-9_@][A-Za-z0-9_.:@/\\-]*/g)) {
    const t = normalizeAnswer(m[0].replace(/[.:/\\-]+$/, ''))
    if (t) out.add(t)
    // also try the part after a path separator, e.g. /etc/shadow -> shadow
    const tail = t.split(/[/\\]/).pop()
    if (tail && tail !== t) out.add(tail)
  }
  // multi-word answers like "svc update" are matched as whole normalized text too
  const whole = normalizeAnswer(text)
  if (whole && whole.length <= 200) out.add(whole)
  return [...out]
}

/** Which of the given hashes appear among the text's tokens (for mission indicators). */
export async function matchedHashes(labId, text, hashes) {
  const wanted = new Set(hashes)
  const found = new Set()
  for (const t of tokens(text)) {
    const h = await sha256hex(`${labId}:${t}`)
    if (wanted.has(h)) found.add(h)
  }
  return [...found]
}
