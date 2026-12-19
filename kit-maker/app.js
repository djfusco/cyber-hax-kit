// Make a Kit for your class: the instructor's page (DOM only).
//
// The Kit is a list of labs from the library, some marked as suggested, and a
// name. It lives only in the share link's fragment (src/kit-link.js): this
// page sends nothing anywhere, stores nothing, and loads only HAX's design
// tokens. Every text is set with textContent.

import { ALL_LAB_IDS, CONNECTIONS, LAB_INFO, needsText } from '../src/kit.js'
import { KIT_LABS_MAX, missingNote, kitLink, kitNameProblem, kitProblems, readKitFragment, resolveKit } from '../src/kit-link.js'
import { labMatches, searchText, shownText } from '../src/library-filter.js'
import { el, filterControls, readFilter } from '../wizard/library-ui.js'

const $ = (s) => document.querySelector(s)
// the student wizard: the Cyber Kit Generator, one folder up
const WIZARD_URL = new URL('../', location.href).href
// the library: every lab in the catalog, the Lab Kit's too
const HAYSTACK = new Map(ALL_LAB_IDS.map((id) => [id, searchText(id, LAB_INFO[id])]))
const cap = (s) => `${s[0].toUpperCase()}${s.slice(1)}`

// the Kit being made: labs in the Kit's order, and which are suggested
const kit = { labs: [], suggested: new Set() }

import('https://cdn.hax.cloud/cdn/build/es6/node_modules/@haxtheweb/d-d-d/lib/DDDStyles.js')
  .then((m) => {
    if (m.DDDVariables && m.DDDVariables.styleSheet) document.adoptedStyleSheets = [...document.adoptedStyleSheets, m.DDDVariables.styleSheet]
  })
  .catch(() => {})

// ---------------------------------------------------------------- the library
function libraryRow(id, chosen) {
  const info = LAB_INFO[id]
  const cid = `pick-${id}`
  return el('div', { class: 'lab', 'data-lab': id, 'data-connection': info.connection },
    el('input', { type: 'checkbox', id: cid, name: 'pick', value: id, checked: chosen.has(id), 'aria-describedby': `${cid}-runs ${cid}-needs` }),
    el('label', { for: cid }, el('strong', { text: info.title })),
    el('p', { class: 'runs', id: `${cid}-runs`, text: `${info.kind === 'mission' ? 'Mission' : 'Skill'}. ${info.summary} ${cap(info.level)}, about ${info.minutes} minutes.` }),
    el('p', { class: 'needs', id: `${cid}-needs` }, el('span', { class: `conn conn-${info.connection}`, text: CONNECTIONS[info.connection].label }), ` ${needsText(id)}`))
}

function renderLibrary() {
  const chosen = new Set(kit.labs)
  $('#library').replaceChildren(...ALL_LAB_IDS.map((id) => libraryRow(id, chosen)))
  applyFilter()
}

function applyFilter() {
  const f = readFilter('lib')
  const chosen = new Set(kit.labs)
  let shown = 0
  let chosenHidden = 0
  for (const row of $('#library').children) {
    const id = row.dataset.lab
    const ok = labMatches(id, LAB_INFO[id], f, HAYSTACK.get(id))
    row.hidden = !ok
    if (ok) shown++
    else if (chosen.has(id)) chosenHidden++
  }
  const text = shown ? shownText(shown, ALL_LAB_IDS.length, chosenHidden) : `No lab matches. ${shownText(0, ALL_LAB_IDS.length, chosenHidden)}`
  if ($('#library-shown').textContent !== text) $('#library-shown').textContent = text
}

// ---------------------------------------------------------------- the Kit, in order
function move(id, delta) {
  const i = kit.labs.indexOf(id)
  const j = i + delta
  if (i < 0 || j < 0 || j >= kit.labs.length) return
  kit.labs.splice(i, 1)
  kit.labs.splice(j, 0, id)
}

function renderKit(focus) {
  const n = kit.labs.length
  const items = kit.labs.map((id, i) => {
    const info = LAB_INFO[id]
    const sid = `suggest-${id}`
    return el('li', { 'data-lab': id },
      el('span', { class: 'kit-title', text: info.title }),
      el('label', { class: 'opt', for: sid }, el('input', { type: 'checkbox', id: sid, name: 'suggest', value: id, checked: kit.suggested.has(id) }), ' Suggested'),
      el('span', { class: 'kit-buttons' },
        el('button', { type: 'button', class: 'secondary small', 'data-act': 'up', 'data-lab': id, 'aria-label': `Move ${info.title} up`, disabled: i === 0, text: 'Up' }),
        el('button', { type: 'button', class: 'secondary small', 'data-act': 'down', 'data-lab': id, 'aria-label': `Move ${info.title} down`, disabled: i === n - 1, text: 'Down' }),
        el('button', { type: 'button', class: 'secondary small', 'data-act': 'remove', 'data-lab': id, 'aria-label': `Remove ${info.title} from the Kit`, text: 'Remove' })))
  })
  $('#kit-order').replaceChildren(...items)
  $('#kit-order').hidden = n === 0
  const s = kit.suggested.size
  $('#kit-count').textContent = n ? `${n} lab${n === 1 ? '' : 's'} in your Kit, ${s} suggested.` : 'No labs yet. Tick labs in the library above.'
  if (focus) {
    const b = $(`#kit-order button[data-act="${focus.act}"][data-lab="${focus.id}"]`)
    const target = b && !b.disabled ? b : $(`#kit-order li[data-lab="${focus.id}"] button:not([disabled])`)
    if (target) target.focus()
  }
  renderLink()
}

// ---------------------------------------------------------------- the link
function current() {
  return { name: $('#kit-name').value.replace(/\s+/g, ' ').trim(), labs: [...kit.labs], suggested: kit.labs.filter((id) => kit.suggested.has(id)) }
}

let link = ''
function renderLink() {
  const k = current()
  const why = []
  if (kitNameProblem(k.name)) why.push(k.name ? `The name ${kitNameProblem(k.name)}.` : 'Give your Kit a name.')
  if (!k.labs.length) why.push('Pick at least one lab.')
  if (k.labs.length > KIT_LABS_MAX) why.push(`A Kit holds at most ${KIT_LABS_MAX} labs.`)
  if (!why.length) why.push(...kitProblems(k))
  link = ''
  if (!why.length) {
    try {
      link = kitLink(WIZARD_URL, k)
    } catch (e) {
      why.push(String(e.message))
    }
  }
  $('#link').value = link
  $('#link-why').hidden = !why.length
  $('#link-why').textContent = why.length ? `No link yet. ${why.join(' ')}` : ''
  $('#link-help').textContent = link ? `The link is ${link.length} characters. Students open it in the Cyber Kit Generator.` : ''
  $('#copy').disabled = !link
  $('#try').hidden = !link
  $('#try').setAttribute('href', link || WIZARD_URL)
}

async function copyLink() {
  if (!link) return
  const done = (text, kind) => {
    $('#copied').className = `result${kind ? ` ${kind}` : ''}`
    // a new text each time, so a screen reader says it again
    $('#copied').textContent = ''
    setTimeout(() => { $('#copied').textContent = text }, 50)
  }
  try {
    await navigator.clipboard.writeText(link)
    done('Link copied. Paste it wherever you share things with your class.', 'ok')
  } catch {
    const input = $('#link')
    input.focus()
    input.select()
    done('This browser did not let the page copy. The link is selected: press Ctrl+C (Cmd+C on a Mac) to copy it.', '')
  }
}

/** Say a move in the live region; a new text each time, so it is read again. */
function announce(text) {
  $('#kit-moved').textContent = ''
  setTimeout(() => { $('#kit-moved').textContent = text }, 50)
}

// ---------------------------------------------------------------- events
$('#maker').addEventListener('change', (e) => {
  const t = e.target
  if (t.name === 'pick') {
    if (t.checked && !kit.labs.includes(t.value)) kit.labs.push(t.value)
    if (!t.checked) {
      kit.labs = kit.labs.filter((id) => id !== t.value)
      kit.suggested.delete(t.value)
    }
    renderKit()
    applyFilter()
  } else if (t.name === 'suggest') {
    if (t.checked) kit.suggested.add(t.value)
    else kit.suggested.delete(t.value)
    renderKit()
  }
})
$('#kit-order').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-act]')
  if (!b) return
  const id = b.dataset.lab
  if (b.dataset.act === 'up' || b.dataset.act === 'down') {
    move(id, b.dataset.act === 'up' ? -1 : 1)
    renderKit({ act: b.dataset.act, id })
    announce(`${LAB_INFO[id].title} moved to ${kit.labs.indexOf(id) + 1} of ${kit.labs.length}.`)
  }
  else {
    const i = kit.labs.indexOf(id)
    kit.labs.splice(i, 1)
    kit.suggested.delete(id)
    const pick = document.getElementById(`pick-${id}`)
    if (pick) pick.checked = false
    const next = kit.labs[Math.min(i, kit.labs.length - 1)]
    renderKit(next ? { act: 'remove', id: next } : null)
    if (!next) $('#s-kit').focus()
    applyFilter()
  }
})
$('#kit-name').addEventListener('input', renderLink)
$('#copy').addEventListener('click', copyLink)
$('#maker').addEventListener('submit', (e) => e.preventDefault())
// the skip link moves focus without touching the address, so a Kit being edited stays in it
$('#skip').addEventListener('click', (e) => {
  e.preventDefault()
  $('#main').focus()
})

// ---------------------------------------------------------------- start
// Opened with a Kit link (#kit=...), the page starts from that Kit, read as
// input nobody has checked. Labs the library doesn't have are left out, and the page says so.
$('#filters').replaceChildren(filterControls('lib', 'library', 'library-shown', applyFilter))
$('#s-kit').setAttribute('tabindex', '-1')
{
  const read = readKitFragment(location.hash)
  if (read.kit) {
    const r = resolveKit(read.kit, ALL_LAB_IDS)
    $('#kit-name').value = read.kit.name
    kit.labs = r.labs
    kit.suggested = new Set(r.suggested)
    if (r.missing.length) {
      const note = el('p', { class: 'note', text: missingNote(r.missing, 'left out') })
      $('#s-kit').after(note)
    }
  } else if (read.present) {
    $('#s-name').before(el('p', { class: 'note', text: `That Kit link could not be read, so the page starts empty. ${read.problems[0] || ''}` }))
  }
}
renderLibrary()
renderKit()
// the page always shows the Kit its address holds: a Kit link pasted in, changed or removed reloads it
window.addEventListener('hashchange', (e) => {
  const was = new URL(e.oldURL).hash
  if (was.startsWith('#kit=') || location.hash.startsWith('#kit=')) location.reload()
})
