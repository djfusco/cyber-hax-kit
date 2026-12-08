// A small HTML reader for markup this repo writes (well formed, no scripts):
// enough to turn generated <cyber-lab> HTML into the fake elements
// elements/cyber-lab/lib/model.js reads (test/_dom-fakes.js).
import { FakeEl } from './_dom-fakes.js'

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", nbsp: ' ' }
export const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)))
  return ENTITIES[e.toLowerCase()] ?? m
})
const VOID = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'source', 'wbr'])

/** The top-level elements of an HTML fragment, as FakeEl trees. */
export function parseHtml(html) {
  const top = new FakeEl('#root')
  const stack = [top]
  const re = /<!--[\s\S]*?-->|<\/([a-z][a-z0-9-]*)\s*>|<([a-z][a-z0-9-]*)((?:\s+[a-z_:][a-z0-9_.:-]*(?:\s*=\s*"[^"]*")?)*)\s*\/?>|([^<]+)/gi
  for (const m of html.matchAll(re)) {
    const cur = stack[stack.length - 1]
    if (m[1]) {
      const tag = m[1].toLowerCase()
      while (stack.length > 1 && stack.pop().localName !== tag);
    } else if (m[2]) {
      const el = new FakeEl(m[2].toLowerCase())
      for (const a of (m[3] || '').matchAll(/([a-z_:][a-z0-9_.:-]*)(?:\s*=\s*"([^"]*)")?/gi)) el.setAttribute(a[1].toLowerCase(), decode(a[2] || ''))
      cur.children.push(el)
      if (!VOID.has(el.localName) && !m[0].endsWith('/>')) stack.push(el)
    } else if (m[4]) {
      // text goes on the element it is in (FakeEl keeps one text per element)
      cur.ownText += decode(m[4])
    }
  }
  return top.children
}
