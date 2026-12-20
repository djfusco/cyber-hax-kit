// Cybersecurity Lab Kit: the page an instructor fills in (DOM only).
//
// The site is built by the same pure functions the Node tests use
// (src/lab-kit). Nothing typed here is sent anywhere: the only requests this
// page makes are loading HAX's own site checker, and the finished zip goes to
// the HAX tab only after the person allows it there (src/handoff.js).

import { CONNECTIONS, LAB_INFO, LAB_KIT_LAB_IDS, needsText, tickedByDefault } from '../src/kit.js'
import { applyInstallFilter } from '../wizard/lab-filter.js'
import { DEFAULTS, LAB_KIT_ID, LAB_KIT_NAME, LEVELS, LICENSES, labsForLevels, normalizeAnswers, plan as makePlan } from '../src/lab-kit/lab-kit.js'
import { buildLabKitSite } from '../src/lab-kit/build.js'
import { siteName } from '../src/build-site.js'
import { zipFiles } from '../src/zip.js'
import { haxLink, openInHax, waitForHax } from '../src/handoff.js'

// the Kit's base is the folder above this page; the labs are embedded from there
const KIT_URL = new URL('../', location.href).href
const PAGE_URL = new URL('./', location.href).href
const KIT = { id: LAB_KIT_ID, name: LAB_KIT_NAME, url: PAGE_URL }

const $ = (s) => document.querySelector(s)
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue
    if (k === 'text') n.textContent = v
    else n.setAttribute(k, v === true ? '' : v)
  }
  for (const c of kids.flat()) if (c != null && c !== false) n.append(c)
  return n
}
const cap = (s) => `${s[0].toUpperCase()}${s.slice(1)}`
const TOOL = { terminal: 'a Linux terminal, with an optional AI coach', soc: 'a security console, with an optional AI analyst', cyberchef: 'CyberChef', web: 'a web tool from its own site', none: 'evidence to read' }
const withWhat = (info) => (info.connection === 'program' ? 'in a program on the student\'s computer' : `with ${TOOL[info.tool]}`)

// labs the instructor unticked; everything else at the chosen levels is in.
// A lab that needs a program installed, or came from outside, starts unticked: the instructor picks it.
const unticked = new Set(LAB_KIT_LAB_IDS.filter((id) => !tickedByDefault(id)))
let hax = { target: '', check: null }
let built = null

function answers() {
  const levels = [...document.querySelectorAll('input[name="levels"]:checked')].map((i) => i.value)
  const fit = labsForLevels(levels.length ? levels : DEFAULTS.levels)
  return normalizeAnswers({
    title: $('#title').value,
    instructor: $('#instructor').value,
    levels,
    labs: fit.filter((id) => !unticked.has(id)),
    weeks: $('#weeks').value,
    license: (document.querySelector('input[name="license"]:checked') || {}).value,
  })
}

function renderLevels() {
  $('#levels').replaceChildren(...LEVELS.map((l) => el('label', { class: 'opt' },
    el('input', { type: 'checkbox', name: 'levels', value: l.id, checked: DEFAULTS.levels.includes(l.id) }),
    ` ${l.label} `, el('span', { class: 'help', text: `(${l.hint})` }))))
}

function renderLicenses() {
  $('#licenses').replaceChildren(...LICENSES.map((l) => el('label', { class: 'opt' },
    el('input', { type: 'radio', name: 'license', value: l.id, checked: l.id === DEFAULTS.license }), ` ${l.label}`)))
}

function renderLabs() {
  const a = answers()
  const fit = labsForLevels(a.levels)
  if (!fit.length) {
    $('#labs').replaceChildren(el('p', { class: 'help', text: 'No labs at these levels yet.' }))
    return
  }
  $('#labs').replaceChildren(...fit.map((id) => {
    const info = LAB_INFO[id]
    const cid = `lab-${id}`
    return el('div', { class: 'lab', 'data-connection': info.connection },
      el('input', { type: 'checkbox', id: cid, name: 'labs', value: id, checked: !unticked.has(id), 'aria-describedby': `${cid}-runs ${cid}-needs` }),
      el('label', { for: cid }, el('strong', { text: info.title })),
      el('p', { class: 'runs', id: `${cid}-runs`, text: `${info.summary} ${cap(info.level)}, about ${info.minutes} minutes, ${withWhat(info)}.` }),
      el('p', { class: 'needs', id: `${cid}-needs` }, el('span', { class: `conn conn-${info.connection}`, text: CONNECTIONS[info.connection].label }), ` ${needsText(id)}`))
  }))
  applyInstallFilter($('#labs'), $('#only-browser').checked, $('#labs-shown'))
}

function renderSchedule() {
  const p = makePlan(answers())
  const rows = p.schedule.map((w) => el('tr', {},
    el('th', { scope: 'row', text: `Week ${w.week}` }),
    el('td', { text: w.orientation ? 'Getting started: how the labs work, and the rules of engagement' : w.labs.length ? w.labs.map((id) => LAB_INFO[id].title).join('; ') : 'Open for your own material' })))
  $('#schedule').replaceChildren(
    el('p', { text: `${p.title}: ${p.labs.length} lab${p.labs.length === 1 ? '' : 's'} over ${p.weeks} week${p.weeks === 1 ? '' : 's'}. Every lab in the Kit also comes along as a template.` }),
    el('table', { class: 'summary-table' }, el('caption', { text: 'Your schedule' }), el('thead', {}, el('tr', {}, el('th', { scope: 'col', text: 'Week' }), el('th', { scope: 'col', text: 'What students do' }))), el('tbody', {}, rows)))
}

function prepareSite() {
  const a = answers()
  const { files, siteJson } = buildLabKitSite(a, { siteId: crypto.randomUUID(), now: Math.floor(Date.now() / 1000), kitUrl: KIT_URL })
  const folder = siteName(siteJson.title)
  const bytes = zipFiles(files, folder)
  const paths = Object.keys(files).map((p) => `${folder}/${p}`)
  let ok = true
  if (hax.check) {
    const r = hax.check.checkHaxSite({ siteJson: files['site.json'], files: paths, zipBytes: bytes.byteLength })
    ok = r.ok
    const errors = r.problems.filter((p) => p.severity === 'error')
    $('#check').replaceChildren(
      el('p', { class: ok ? 'ok' : 'bad', text: ok
        ? `Checked with HAX's own site checker (version ${r.version}): ${siteJson.items.length} pages, ready to open.`
        : `HAX's site checker found ${errors.length} problem(s), so Open in HAX is turned off. Use the download instead.` }),
      ...r.problems.map((p) => el('p', { class: p.severity === 'error' ? 'bad' : 'note', text: `${p.message} (${p.path || 'site.json'})` })))
  } else {
    $('#check').replaceChildren(el('p', { class: 'note', text: `Your site has ${siteJson.items.length} pages. HAX's site checker could not be loaded, so HAX will check the site when it arrives.` }))
  }
  built = { name: `${folder}.zip`, zip: new Blob([bytes], { type: 'application/zip' }), title: siteJson.title, ok }
  $('#open-hax').disabled = !ok
}

function update() {
  renderSchedule()
  prepareSite()
}

async function loadHax() {
  const target = $('#target').value
  hax = { target, check: null }
  const [check] = await Promise.allSettled([import(new URL('hax-site-check.js', target).href)])
  if (hax.target !== target) return
  hax.check = check.status === 'fulfilled' && globalThis.HAXSiteCheck ? globalThis.HAXSiteCheck : null
  prepareSite()
}

const RESULTS = {
  declined: 'You chose not to open it in HAX. Nothing was sent. You can try again, or use the download.',
  'too-large': 'HAX said the site is too large to open. Use the download instead.',
  'not-a-zip': 'HAX could not read the site file. Use the download instead.',
  'invalid-site': 'HAX refused the site as an invalid site. Use the download instead.',
  timeout: 'HAX did not answer in time. Check the HAX tab finished loading, then try again.',
  'import-failed': 'HAX could not import the site. Try again, or use the download.',
  'popup-blocked': 'Your browser, or an extension, stopped the new HAX tab. Use this link instead, or the download:',
  closed: 'The HAX tab was closed before it finished. Try again when you are ready.',
}
const setResult = (text, kind) => {
  const r = $('#result')
  r.className = `result ${kind || ''}`.trim()
  r.textContent = text
}

$('#open-hax').addEventListener('click', async () => {
  if (!built || !built.ok) return
  setResult('Opening HAX in a new tab. Allow the import there to open your site.', '')
  const site = built
  const handoff = { zip: site.zip, title: site.title, target: hax.target || $('#target').value, kitBase: KIT_URL, generator: { name: LAB_KIT_NAME, url: PAGE_URL }, customCode: false, kit: KIT }
  const res = await openInHax(handoff)
  if (res && res.error === 'popup-blocked') offerHaxLink(handoff, site)
  else showHaxResult(res, site)
})

function showHaxResult(res, site) {
  if (res && res.ok) setResult(`Your site "${res.name || site.title}" is open in HAX. Keep the download too, as a backup.`, 'ok')
  else {
    const code = (res && res.error) || 'import-failed'
    setResult(RESULTS[code] || `HAX reported: ${code}. Use the download instead.`, 'bad')
  }
}

// The tab didn't open: offer a link, which isn't a pop-up, and hand the site
// to the tab it opens (src/handoff.js waitForHax).
function offerHaxLink(handoff, site) {
  setResult(RESULTS['popup-blocked'], 'bad')
  const link = haxLink(handoff.target)
  link.textContent = 'Open HAX in a new tab'
  link.addEventListener('click', async () => {
    setResult('Opening HAX in a new tab. Allow the import there to open your site.', '')
    showHaxResult(await waitForHax(handoff), site)
  }, { once: true })
  $('#result').append(' ', link)
}

$('#download-site').addEventListener('click', () => {
  if (!built) prepareSite()
  const url = URL.createObjectURL(built.zip)
  const link = el('a', { href: url, download: built.name })
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
  setResult(`Downloaded ${built.name}. In HAX, use Import site (or open it in browser.hax.cloud) to edit it.`, 'ok')
})

$('#kit').addEventListener('change', (e) => {
  const t = e.target
  if (t.name === 'labs') {
    if (t.checked) unticked.delete(t.value)
    else unticked.add(t.value)
  }
  if (t.name === 'onlyBrowser') {
    applyInstallFilter($('#labs'), t.checked, $('#labs-shown'))
    return
  }
  if (t.name === 'labs') applyInstallFilter($('#labs'), $('#only-browser').checked, $('#labs-shown'))
  if (t.name === 'levels') renderLabs()
  update()
})
let typing = 0
$('#kit').addEventListener('input', (e) => {
  if (e.target.type !== 'text' && e.target.type !== 'number') return
  clearTimeout(typing)
  typing = setTimeout(update, 300)
})
$('#target').addEventListener('change', loadHax)
$('#kit').addEventListener('submit', (e) => e.preventDefault())

// ?hax=local selects the local HAX (haxcms-browser) for testing
if (new URLSearchParams(location.search).get('hax') === 'local') $('#target').value = 'http://127.0.0.1:8080/haxcms-browser/'
renderLevels()
renderLicenses()
renderLabs()
update()
loadHax()
