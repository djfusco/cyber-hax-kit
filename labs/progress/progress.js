// My progress: everything recorded about the learner, shown to the learner,
// with download, load (merge) and delete. DOM only; see labs/shared/progress.js.
// Downloads are offered as a link the learner clicks (the page may run in a
// sandboxed frame inside HAX, where scripted downloads are blocked).

import { CATALOG } from '../../src/data/catalog.js'
import { goalsOf } from '../shared/assess.js'
import * as progress from '../shared/progress.js'
import * as work from '../shared/work.js'
import { readResultFile, RESULT_MAX_BYTES } from '../shared/cyberalfred.js'
import * as reports from '../shared/cyberalfred-store.js'
import { LAB_VERSIONS } from '../../src/data/lab-versions.js'
import { carryLabRecord } from '../shared/lab-versions.js'

// a lab recorded at two versions is brought to the newer one before merging: kept goals carry over, others are set aside
const carry = (id, rec, to) => carryLabRecord(CATALOG.find((l) => l.id === id), LAB_VERSIONS, rec, to) || progress.setAside(rec, to)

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
// what cyberAlfred reported: "not checked" is never shown as not met
const REPORTED = { met: '✓ Met', partly: '◐ Partly', not_yet: '○ Not yet', not_checked: '– Not checked' }
const PRACTICE = 'Reported by cyberAlfred. Practice, not a grade.'

/** cyberAlfred's report for one lab: its own table, apart from the kit's checked answers. */
function reportPart(l, rep) {
  const goals = goalsOf(l)
  const title = (id) => (goals.find((g) => g.id === id) || { title: id }).title
  return el('div', { class: 'reported' },
    el('h3', { text: 'Reported by cyberAlfred' }),
    el('p', { class: 'help', text: `${PRACTICE} From ${when(rep.date)}, lab version ${rep.version}. It does not change your checked answers above.` }),
    el('div', { class: 'table-wrap' }, el('table', {},
      el('caption', { class: 'sr', text: `What cyberAlfred reported for ${l.title}` }),
      el('thead', {}, el('tr', {}, ['Goal', 'Result', 'Feedback'].map((h) => el('th', { scope: 'col', text: h })))),
      el('tbody', {}, rep.goals.map((g) => el('tr', {}, el('td', { text: title(g.id) }), el('td', { text: REPORTED[g.result] }), el('td', { text: g.feedback })))))),
    rep.feedback ? el('p', { text: rep.feedback }) : null,
    el('button', { type: 'button', class: 'secondary', onclick: () => {
      reports.remove(l.id, CATALOG)
      $('#ca-status').textContent = `cyberAlfred's report for ${l.title} is removed from this browser.`
      render()
      $('#ca-file').focus()
    } }, `Remove cyberAlfred's report for ${l.title}`))
}

function render() {
  const rec = progress.load()
  const reported = reports.load(CATALOG)
  const ids = Object.keys(rec.labs)
  const complete = ids.filter((id) => rec.labs[id].complete).length
  $('#summary').textContent = ids.length ? `${complete} of ${ids.length} started labs complete. ${CATALOG.length - ids.length} more in this Kit not started yet.` : 'Nothing recorded yet. Open a lab in your site and press Check my progress.'
  const labs = [...CATALOG.filter((l) => rec.labs[l.id] || reported[l.id]), ...ids.filter((id) => !CATALOG.find((l) => l.id === id)).map((id) => ({ id, title: rec.labs[id].title, kind: rec.labs[id].kind, unknown: true }))]
  $('#labs').replaceChildren(...labs.map((l) => {
    // a lab cyberAlfred reported on, but not checked here yet
    const r = rec.labs[l.id] || { title: l.title, goals: {}, checks: 0, score: 0, complete: false, started: '', updated: '' }
    const goals = l.unknown ? Object.keys(r.goals).map((id) => ({ id, title: id })) : goalsOf(l)
    return el('section', { class: `goal ${r.complete ? 'met' : r.checks ? 'partly' : 'not_yet'}` },
      el('h2', {}, el('span', { class: 'chip', text: r.complete ? '✓ Complete' : `${r.score}%` }), ` ${r.title || l.title} `, el('span', { class: 'help', text: `(${l.kind === 'mission' ? 'mission' : 'skill'})` })),
      rec.labs[l.id] ? el('p', { class: 'help', text: `Started ${when(r.started)} · last checked ${when(r.updated)} · ${r.checks} check${r.checks === 1 ? '' : 's'}${r.completedAt ? ` · completed ${when(r.completedAt)}` : ''}${l.unknown ? ' · this lab is not in this Kit' : ''}` }) : el('p', { class: 'help', text: 'Not checked here yet. Open the lab in your site and press Check my progress.' }),
      el('div', { class: 'table-wrap' }, el('table', {},
        el('thead', {}, el('tr', {}, ['Goal', 'Result', 'How', 'When', 'Note'].map((h) => el('th', { scope: 'col', text: h })))),
        el('tbody', {}, goals.map((g) => {
          const x = r.goals[g.id]
          return el('tr', {}, el('td', { text: g.title }), el('td', { text: x ? STATUS[x.status] : '○ Not yet' }), el('td', { text: x ? HOW[x.how] || x.how : '' }), el('td', { text: x ? when(x.at) : '' }), el('td', { text: x ? x.note : '' }))
        })))),
      !l.unknown && reported[l.id] ? reportPart(l, reported[l.id]) : null)
  }))
  const notStarted = CATALOG.filter((l) => !rec.labs[l.id] && !reported[l.id])
  if (notStarted.length) $('#labs').append(el('p', { class: 'help', text: `Not started: ${notStarted.map((l) => l.title).join(', ')}. To add one, make a new site in the Kit that includes it.` }))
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
  $('#file-status').replaceChildren('Your file is ready: ', a, '. (If nothing happens when you click, open My progress in its own tab with the link on the site page, and download from there.)')
  a.focus()
})
$('#include-work').addEventListener('change', prepareDownload)
$('#load-file').addEventListener('change', async (e) => {
  const f = e.target.files && e.target.files[0]
  if (!f) return
  try {
    const text = await f.text()
    const data = JSON.parse(text)
    const merged = progress.merge(progress.load(), progress.normalize(data), { carry })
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
  reports.clear()
  $('#file-status').textContent = 'Your progress, notes and cyberAlfred reports are deleted from this browser.'
  render()
})
// ---------------------------------------------------------------- a cyberAlfred result file
// Read here, never uploaded. Checked as untrusted (readResultFile), shown as a
// preview (text only), and added only when the learner says so.
let pending = null
function closePreview(message) {
  pending = null
  $('#ca-preview').hidden = true
  $('#ca-preview').replaceChildren()
  $('#ca-status').textContent = message
  $('#ca-file').focus()
}
function showPreview(result, name) {
  const l = CATALOG.find((x) => x.id === result.lab)
  const goals = goalsOf(l)
  const before = reports.load(CATALOG)[l.id]
  pending = result
  const heading = el('h3', { tabindex: '-1', text: `Check this result before you add it: ${l.title}` })
  $('#ca-preview').replaceChildren(...[
    heading,
    el('p', { text: `${PRACTICE} From ${name}, dated ${when(result.date)}, lab version ${result.version}.` }),
    result.version !== l.version ? el('p', { class: 'help', text: `This Kit has version ${l.version} of the lab, so some goals may have changed.` }) : null,
    before ? el('p', { class: 'help', text: `It replaces cyberAlfred's earlier report for this lab, from ${when(before.date)}.` }) : null,
    el('div', { class: 'table-wrap' }, el('table', {},
      el('caption', { class: 'sr', text: 'What the file reports' }),
      el('thead', {}, el('tr', {}, ['Goal', 'Result', 'Feedback'].map((h) => el('th', { scope: 'col', text: h })))),
      el('tbody', {}, result.goals.map((g) => el('tr', {}, el('td', { text: (goals.find((x) => x.id === g.id) || { title: g.id }).title }), el('td', { text: REPORTED[g.result] }), el('td', { text: g.feedback })))))),
    result.feedback ? el('p', { text: result.feedback }) : null,
    el('div', { class: 'row' },
      el('button', { type: 'button', class: 'primary', id: 'ca-add', onclick: () => {
        if (!pending) return
        const { kept } = reports.add(pending, CATALOG)
        render()
        closePreview(kept
          ? `Added cyberAlfred's report for ${l.title}. It shows under that lab above, apart from your checked answers.`
          : `This browser won't save it (storage is blocked or full), so cyberAlfred's report for ${l.title} shows above only until you leave this page.`)
      } }, 'Add to my progress'),
      el('button', { type: 'button', class: 'secondary', id: 'ca-cancel', onclick: () => closePreview('Nothing was added.') }, 'Cancel')),
  ].filter(Boolean))
  $('#ca-preview').hidden = false
  $('#ca-status').textContent = 'The file is readable. Check it below, then add it or cancel.'
  heading.focus()
}
$('#ca-file').addEventListener('change', async (e) => {
  const f = e.target.files && e.target.files[0]
  e.target.value = ''
  if (!f) return
  pending = null
  $('#ca-preview').hidden = true
  $('#ca-preview').replaceChildren()
  // a size cap before reading anything
  if (f.size > RESULT_MAX_BYTES) {
    $('#ca-status').textContent = `That file is bigger than ${RESULT_MAX_BYTES / 1024} KB, so it is not a cyberAlfred result file. Nothing was added.`
    return
  }
  let read
  try {
    read = readResultFile(new Uint8Array(await f.arrayBuffer()), CATALOG)
  } catch {
    read = { result: null, problems: ['could not be read.'] }
  }
  if (!read.result) {
    const said = read.problems.slice(0, 3).map((x) => (/^goal /.test(x) ? `G${x.slice(1)}` : `The file ${x}`)).join(' ')
    $('#ca-status').textContent = `That is not a result file this Kit can add. ${said}${read.problems.length > 3 ? ` (${read.problems.length - 3} more problems.)` : ''} Nothing was added.`
    return
  }
  // the file's name is the learner's, but show it as plain, short text all the same
  const name = String(f.name).replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, '').slice(0, 80) || 'your file'
  showPreview(read.result, name)
})
$('#ca-preview').addEventListener('keydown', (e) => { if (e.key === 'Escape' && pending) closePreview('Nothing was added.') })

globalThis.addEventListener('storage', render)
render()
