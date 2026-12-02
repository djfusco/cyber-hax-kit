// My progress: everything recorded about the learner, shown to the learner,
// with download, load (merge) and delete. DOM only; see labs/shared/progress.js.
// Downloads are offered as a link the learner clicks (the page may run in a
// sandboxed frame inside HAX, where scripted downloads are blocked).

import { CATALOG } from '../../src/data/catalog.js'
import { goalsOf } from '../shared/assess.js'
import * as progress from '../shared/progress.js'
import * as work from '../shared/work.js'

const $ = (s) => document.querySelector(s)
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue
    if (k === 'text') n.textContent = v
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v)
    else n.setAttribute(k, v === true ? '' : v)
  }
  for (const c of kids.flat()) if (c != null && c !== false) n.append(c)
  return n
}
const STATUS = { met: '✓ Met', partly: '◐ Partly', not_yet: '○ Not yet' }
const HOW = { answer: 'your answer was checked', match: 'seen in your commands', indicators: 'key facts in your notes or answers', ai: 'assessed by your AI', self: 'marked by you' }
const when = (iso) => (iso ? new Date(iso).toLocaleString() : '')

function render() {
  const rec = progress.load()
  const ids = Object.keys(rec.labs)
  const complete = ids.filter((id) => rec.labs[id].complete).length
  $('#summary').textContent = ids.length ? `${complete} of ${ids.length} started labs complete. ${CATALOG.length - ids.length} more in this Kit not started yet.` : 'Nothing recorded yet. Open a lab in your Workbench and press Check my progress.'
  const labs = [...CATALOG.filter((l) => rec.labs[l.id]), ...ids.filter((id) => !CATALOG.find((l) => l.id === id)).map((id) => ({ id, title: rec.labs[id].title, kind: rec.labs[id].kind, unknown: true }))]
  $('#labs').replaceChildren(...labs.map((l) => {
    const r = rec.labs[l.id]
    const goals = l.unknown ? Object.keys(r.goals).map((id) => ({ id, title: id })) : goalsOf(l)
    return el('section', { class: `goal ${r.complete ? 'met' : r.checks ? 'partly' : 'not_yet'}` },
      el('h2', {}, el('span', { class: 'chip', text: r.complete ? '✓ Complete' : `${r.score}%` }), ` ${r.title || l.title} `, el('span', { class: 'help', text: `(${l.kind === 'mission' ? 'mission' : 'skill'})` })),
      el('p', { class: 'help', text: `Started ${when(r.started)} · last checked ${when(r.updated)} · ${r.checks} check${r.checks === 1 ? '' : 's'}${r.completedAt ? ` · completed ${when(r.completedAt)}` : ''}${l.unknown ? ' · this lab is not in this Kit' : ''}` }),
      el('div', { class: 'table-wrap' }, el('table', {},
        el('thead', {}, el('tr', {}, ['Goal', 'Result', 'How', 'When', 'Note'].map((h) => el('th', { scope: 'col', text: h })))),
        el('tbody', {}, goals.map((g) => {
          const x = r.goals[g.id]
          return el('tr', {}, el('td', { text: g.title }), el('td', { text: x ? STATUS[x.status] : '○ Not yet' }), el('td', { text: x ? HOW[x.how] || x.how : '' }), el('td', { text: x ? when(x.at) : '' }), el('td', { text: x ? x.note : '' }))
        })))))
  }))
  const notStarted = CATALOG.filter((l) => !rec.labs[l.id])
  if (notStarted.length) $('#labs').append(el('p', { class: 'help', text: `Not started: ${notStarted.map((l) => l.title).join(', ')}. To add one, make a new Workbench in the Kit that includes it.` }))
  prepareDownload()
}

let downloadUrl = ''
function prepareDownload() {
  const rec = progress.load()
  const file = JSON.parse(progress.toFile(rec))
  if ($('#include-work').checked) file.work = work.loadAll()
  if (downloadUrl) URL.revokeObjectURL(downloadUrl)
  downloadUrl = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }))
}

$('#download').addEventListener('click', () => {
  prepareDownload()
  const name = `cyber-kit-progress-${new Date().toISOString().slice(0, 10)}.json`
  const a = el('a', { href: downloadUrl, download: name, text: `Save ${name}` })
  $('#file-status').replaceChildren('Your file is ready: ', a, '. (If nothing happens when you click, open My progress in its own tab with the link on the Workbench page, and download from there.)')
  a.focus()
})
$('#include-work').addEventListener('change', prepareDownload)
$('#load-file').addEventListener('change', async (e) => {
  const f = e.target.files && e.target.files[0]
  if (!f) return
  try {
    const text = await f.text()
    const data = JSON.parse(text)
    const merged = progress.merge(progress.load(), progress.normalize(data))
    progress.save(merged)
    if (data.work) work.saveAll({ ...work.normalize(data.work), ...work.loadAll() })
    $('#file-status').textContent = `Loaded ${f.name}: your progress is merged (for each goal, the better result is kept).`
    render()
  } catch {
    $('#file-status').textContent = `${f.name} is not a Cyber Kit progress file.`
  }
  e.target.value = ''
})
$('#clear').addEventListener('click', () => {
  progress.save(progress.empty())
  work.saveAll({})
  $('#file-status').textContent = 'Your progress and notes are deleted from this browser.'
  render()
})
globalThis.addEventListener('storage', render)
render()
