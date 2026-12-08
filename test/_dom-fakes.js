// A tiny stand-in for DOM elements, enough for elements/cyber-lab/lib: tag,
// attributes, children, text. `html()` serializes the way a save would (every
// attribute and child), so a test can check what reaches the saved page.

export class FakeEl {
  constructor(tag, attrs = {}, children = [], text = '') {
    this.localName = tag
    this.attrs = new Map(Object.entries(attrs))
    this.children = children
    this.ownText = text
  }
  getAttribute(n) { return this.attrs.has(n) ? this.attrs.get(n) : null }
  setAttribute(n, v) { this.attrs.set(n, String(v)) }
  removeAttribute(n) { this.attrs.delete(n) }
  get textContent() { return this.ownText + this.children.map((c) => c.textContent).join('') }
  html() {
    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
    const a = [...this.attrs].map(([k, v]) => ` ${k}="${esc(v)}"`).join('')
    return `<${this.localName}${a}>${esc(this.ownText)}${this.children.map((c) => c.html()).join('')}</${this.localName}>`
  }
}

export const el = (tag, attrs, ...kids) => {
  const text = kids.filter((k) => typeof k === 'string').join('')
  return new FakeEl(tag, attrs || {}, kids.filter((k) => typeof k !== 'string'), text)
}
