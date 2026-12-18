// The newest page text of one lab (?lab=<id>): the page the Kit writes into a
// new site today, shown as plain text (src/page-text.js). The runner's update
// notice links here, because updating a lab never changes the page in a
// learner's HAX site. Nothing is stored or sent; every word is set with
// textContent.

import { CATALOG } from '../../src/data/catalog.js'
import { buildSite } from '../../src/build-site.js'
import { LAB_IDS, labSlug } from '../../src/kit.js'
import { pageToText } from '../../src/page-text.js'

const $ = (s) => document.querySelector(s)
const TAGS = new Set(['h2', 'h3', 'h4', 'p', 'ul', 'ol', 'li', 'strong', 'em', 'code', 'pre', 'table', 'caption', 'thead', 'tbody', 'tr', 'th', 'td', 'details', 'summary', 'br', 'blockquote', 'a'])

function render(nodes, into) {
  for (const n of nodes) {
    if (typeof n === 'string') {
      into.append(document.createTextNode(n))
      continue
    }
    if (!n || !TAGS.has(n.t)) continue
    const e = document.createElement(n.t)
    if (n.t === 'a') {
      e.href = n.href
      e.target = '_blank'
      e.rel = 'noopener noreferrer'
    }
    render(n.kids || [], e)
    into.append(e)
  }
}

const id = new URLSearchParams(location.search).get('lab') || ''
const lab = CATALOG.find((l) => l.id === id)
if (!lab || !LAB_IDS.includes(id)) {
  $('#title').textContent = 'Lab not found'
  $('#about').textContent = 'This Kit has no lab by that name, or it is not one the Cyber Kit Generator builds. Check the address.'
} else {
  document.title = `${lab.title}: the newest page text · Cyber Kit`
  $('#title').textContent = lab.title
  $('#about').textContent = `This is the page for ${lab.title}, version ${lab.version}, as the Kit writes it into a new site today. Your HAX site keeps its own copy of the page, which does not change by itself. To use the new text, edit your page in HAX, or make a new site from the Kit.`
  // a computer that runs every lab, so a program lab's page is built too
  const kit = new URL('../../', location.href).href
  const { files, siteJson } = buildSite({ labs: [id], ai: 'ollama', os: 'macos', memoryGb: 128, appleSilicon: true, title: lab.title }, { siteId: 'text', now: 0, kitUrl: kit })
  const slug = labSlug(id)
  const items = siteJson.items.filter((i) => i.slug === slug || i.slug.startsWith(`${slug}/`))
  for (const item of items) {
    const section = document.createElement('section')
    if (items.length > 1) {
      const h = document.createElement('h2')
      h.textContent = item.title
      section.append(h)
    }
    render(pageToText(files[item.location] || ''), section)
    $('#text').append(section)
  }
}
