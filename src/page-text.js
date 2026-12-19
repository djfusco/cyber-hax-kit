// A lab page's text, for reading outside HAX (labs/text/: "the newest page
// text", linked from the runner's update notice). The page HTML comes from
// the Kit's own site builder; this keeps its words and plain structure and
// drops what only works inside HAX: the lab frame, the practice questions
// (their answers live in their markup) and anything that runs.
//
// Pure: HTML in, a small tree out ({ t, href?, kids } or a string). The page
// renders the tree with createElement and textContent only.

import { decodeEntities, readTags } from '../labs/shared/catalog-validate.js'

/** Tags kept as they are. */
export const KEPT = Object.freeze(new Set(['h2', 'h3', 'h4', 'p', 'ul', 'ol', 'li', 'strong', 'em', 'code', 'pre', 'table', 'caption', 'thead', 'tbody', 'tr', 'th', 'td', 'details', 'summary', 'br', 'blockquote']))
/** Tags dropped with everything in them. */
const DROPPED = new Set(['script', 'style', 'iframe', 'object', 'embed', 'input', 'select', 'textarea', 'button', 'form', 'svg', 'math', 'video', 'audio', 'img'])
/** HAX questions: shown as their question only. */
const QUESTIONS = new Set(['multiple-choice', 'short-answer-question', 'sorting-question', 'mark-the-words', 'self-check'])
const VOID = new Set(['br', 'input', 'img'])

const attr = (tag, name) => {
  const a = tag.attrs.find(([n]) => n === name)
  return a ? decodeEntities(a[1]) : ''
}
const link = (href) => {
  try {
    const u = new URL(href)
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : ''
  } catch {
    return ''
  }
}

/**
 * @param {string} html a lab page's HTML, as the site builder writes it
 * @returns {Array<string|{t: string, href?: string, kids: any[]}>}
 */
export function pageToText(html) {
  const text = String(html || '')
  const { tags } = readTags(text)
  const root = { t: '', kids: [] }
  const stack = [{ node: root, name: '', drop: false }]
  let at = 0
  const top = () => stack[stack.length - 1]
  const words = (s) => {
    // code keeps its lines; other text is one line of words
    const inCode = stack.some((x) => x.name === 'code-sample' || x.name === 'pre')
    const w = inCode ? decodeEntities(s) : decodeEntities(s).replace(/\s+/g, ' ')
    if (w.trim() && !top().drop) top().node.kids.push(w)
  }
  for (const tag of tags) {
    words(text.slice(at, tag.at))
    at = tag.end
    if (tag.close) {
      const i = stack.map((x) => x.name).lastIndexOf(tag.name)
      if (i > 0) stack.length = i
      continue
    }
    const name = tag.name
    const parent = top()
    const open = (node, { drop = false } = {}) => {
      if (!parent.drop && node) parent.node.kids.push(node)
      if (!VOID.has(name) && !tag.selfClose) stack.push({ node: node || parent.node, name, drop: parent.drop || drop })
    }
    const add = (node) => { if (!parent.drop) parent.node.kids.push(node) }
    if (DROPPED.has(name)) open(null, { drop: true })
    else if (KEPT.has(name)) open({ t: name, kids: [] })
    else if (name === 'a') {
      const href = link(attr(tag, 'href'))
      open(href ? { t: 'a', href, kids: [] } : null)
    } else if (name === 'a11y-collapse') open({ t: 'details', kids: [{ t: 'summary', kids: [attr(tag, 'heading') || 'More'] }] })
    else if (name === 'ddd-steps-list') open({ t: 'ol', kids: [] })
    else if (name === 'ddd-steps-list-item') open({ t: 'li', kids: attr(tag, 'title') ? [{ t: 'strong', kids: [attr(tag, 'title')] }, ' '] : [] })
    else if (name === 'stop-note' || name === 'lrndesign-sidenote') {
      const title = attr(tag, 'title') || attr(tag, 'label')
      open({ t: 'blockquote', kids: title ? [{ t: 'p', kids: [{ t: 'strong', kids: [title] }] }] : [] })
    } else if (name === 'code-sample') open({ t: 'pre', kids: [] })
    else if (name === 'iframe-loader') {
      add({ t: 'p', kids: [{ t: 'em', kids: ['The lab itself runs here, in your site.'] }] })
      open(null, { drop: true })
    } else if (name === 'simple-cta') {
      if (attr(tag, 'label')) add({ t: 'p', kids: [attr(tag, 'label')] })
      open(null, { drop: true })
    } else if (name === 'media-image') {
      add({ t: 'p', kids: [{ t: 'em', kids: [`Picture: ${attr(tag, 'alt') || 'an image'}`] }] })
      open(null, { drop: true })
    } else if (QUESTIONS.has(name)) {
      const q = attr(tag, 'question') || attr(tag, 'title')
      add({ t: 'p', kids: [{ t: 'em', kids: [`A practice question${q ? `: ${q}` : ''} (answer it in your site)`] }] })
      open(null, { drop: true })
    } else open(null) // anything else: its words only
  }
  words(text.slice(at))
  return root.kids
}
