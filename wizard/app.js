// Cyber Kit Generator: the wizard (DOM only).
//
// The site itself is built by the same pure functions the Node tests use
// (src/build-site.js, src/build-config.js). Nothing the visitor chooses or
// types is sent anywhere: the only network requests this page makes are
// loading HAX's own scripts (hax-site-check.js, DDD styles), and the
// finished zip goes to the HAX tab only after the person allows it there
// (src/handoff.js: Open in HAX, with the Kit and its lineage).

import { AI, COST_MODEL, costEstimate } from '../src/data/facts.js'
import { AI_CHOICES, AI_PARTS, CONNECTIONS, DEFAULT_ANSWERS, ALL_LAB_IDS, DOCKER_LAB, GOALS, LAB_IDS, LAB_INFO, MEMORY_OPTIONS, OSES, PRESETS, aiAdvice, aiFor, labAvailability, labsForGoal, needsText, normalizeAnswers, plan as makePlan } from '../src/kit.js'
import { applyInstallFilter } from './lab-filter.js'
import { buildSite, carriesCode, siteName } from '../src/build-site.js'
import { buildConfig } from '../src/build-config.js'
import { zipFiles } from '../src/zip.js'
import { haxLink, openInHax, waitForHax } from '../src/handoff.js'
import { kitChoiceProblem, wizardStart } from '../src/wizard-start.js'
import { missingNote } from '../src/kit-link.js'
import { labMatches, searchText, shownText } from '../src/library-filter.js'
import { filterControls, readFilter } from './library-ui.js'

const $ = (sel) => document.querySelector(sel)
// Where this Kit is published: the labs are embedded from here (see src/kit-links.js).
const KIT_URL = new URL('./', location.href).href
// Opened from an instructor's Kit link (#kit=..., src/kit-link.js), the wizard
// shows the Kit's labs first. Without one, or with one it can't read, it
// starts as it always has (src/wizard-start.js).
// a Kit picks from every lab in the catalog (ALL_LAB_IDS)
const START = wizardStart(location.hash, ALL_LAB_IDS)
const KIT = START.kit
const state = { splitAi: false, step: 1, answers: START.answers, preset: '', labsTouched: START.labsTouched }
const TOTAL = 4

// ---------------------------------------------------------------- DDD
// Adopt DDD's :root variables from HAX's CDN when it is reachable. The CSS has
// the same values as fallbacks, so the page is complete without it.
import('https://cdn.hax.cloud/cdn/build/es6/node_modules/@haxtheweb/d-d-d/lib/DDDStyles.js')
  .then((m) => {
    if (m.DDDVariables && m.DDDVariables.styleSheet) document.adoptedStyleSheets = [...document.adoptedStyleSheets, m.DDDVariables.styleSheet]
  })
  .catch(() => {})

// ---------------------------------------------------------------- render helpers
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue
    if (k === 'text') node.textContent = v
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v)
    else node.setAttribute(k, v === true ? '' : v)
  }
  for (const c of children.flat()) if (c != null && c !== false) node.append(c)
  return node
}

function radioCard(name, value, title, hint, checked) {
  const id = `${name}-${value}`
  return el('label', { class: 'card', for: id },
    el('input', { type: 'radio', id, name, value, checked }),
    el('div', {}, el('strong', { text: title }), hint ? el('span', { text: hint }) : null))
}

// ---------------------------------------------------------------- steps
function renderPresets() {
  const row = $('#presets')
  row.replaceChildren(...PRESETS.map((p) => el('button', {
    type: 'button', class: 'secondary', 'aria-pressed': String(state.preset === p.id),
    onclick: () => applyPreset(p),
  }, `${p.label}: ${p.labs.length} labs`)))
}

function applyPreset(p) {
  state.preset = p.id
  state.labsTouched = true
  state.answers = { ...state.answers, goal: p.goal, labs: [...p.labs] }
  renderAll()
  setResult(`Preset "${p.label}" chosen: ${p.labs.map((id) => LAB_INFO[id].title).join(', ')}. Check your AI choice in step 2.`, '')
}

function renderGoals() {
  $('#goals').replaceChildren(...GOALS.map((g) => radioCard('goal', g.id, g.label, g.hint, state.answers.goal === g.id)))
}

function renderSetup() {
  const a = state.answers
  $('#oses').replaceChildren(...OSES.map((o) => el('label', { class: 'opt' }, el('input', { type: 'radio', name: 'os', value: o.id, checked: a.os === o.id }), ` ${o.label}`)))
  $('#memory').replaceChildren(...MEMORY_OPTIONS.map((m) => el('option', { value: String(m), selected: a.memoryGb === m }, `${m} GB`)))
  $('#chip-field').hidden = a.os !== 'macos'
  for (const r of document.querySelectorAll('input[name="appleSilicon"]')) r.checked = (r.value === 'yes') === a.appleSilicon
  const est = costEstimate()
  const hints = {
    ollama: `Private: runs on your computer, nothing leaves it. Free. Needs about ${AI.ollama.minMemoryGb} GB of memory for ${AI.ollama.model}.`,
    openrouter: `Uses your own OpenRouter key. Your questions and the logs the AI reads go to the provider. About $${est.usd.toFixed(2)} for ${COST_MODEL.weeks} weeks of the SOC lab.`,
    none: 'Every lab except the AI analyst works without it. You can add AI later.',
  }
  $('#ais').replaceChildren(...AI_CHOICES.map((c) => radioCard('ai', c.id, c.label, hints[c.id], a.ai === c.id)))
  renderParts()
  renderAdvice()
}

function renderParts() {
  const a = state.answers
  const split = AI_PARTS.some((part) => a.aiParts[part.id] !== 'same') || state.splitAi
  $('#split-ai').checked = split
  $('#ai-parts').hidden = !split
  const label = (id) => (AI_CHOICES.find((c) => c.id === id) || {}).label
  $('#ai-parts').replaceChildren(...AI_PARTS.map((part) => {
    const id = `ai-part-${part.id}`
    const options = [['same', `Same as above (${label(a.ai)})`], ...AI_CHOICES.filter((c) => part.allowNone || c.id !== 'none').map((c) => [c.id, c.label])]
    return el('div', { class: 'field' },
      el('label', { for: id, text: part.label }),
      el('select', { id, name: 'aiPart', 'data-part': part.id }, options.map(([v, t]) => el('option', { value: v, selected: a.aiParts[part.id] === v }, t))),
      part.id === 'docker' ? el('p', { class: 'help', text: 'Only if you add the real Splunk lab in step 3.' }) : null)
  }))
}

function renderAdvice() {
  const a = state.answers
  const box = $('#ai-advice')
  const notes = aiAdvice(a).map((n) => el('div', { class: 'note' }, n.text))
  const chosen = Object.values(aiFor(a))
  if (chosen.includes('openrouter')) {
    const est = costEstimate()
    notes.push(el('div', { class: 'note info' },
      el('strong', { text: 'Cost before you choose: ' }),
      `${AI.openrouter.modelName} on OpenRouter costs $${AI.openrouter.inputPerMillionUsd.toFixed(2)} per million input tokens and $${AI.openrouter.outputPerMillionUsd.toFixed(2)} per million output tokens (checked ${AI.openrouter.pricesChecked}). For ${COST_MODEL.weeks} weeks of the SOC lab at ${COST_MODEL.questionsPerWeek} investigation questions a week, that is about $${est.usd.toFixed(2)}. Set a credit limit on your key so it can never cost more than you choose.`))
    notes.push(el('div', { class: 'note info' }, el('strong', { text: 'Privacy, OpenRouter: ' }), 'what you ask the AI, and the data it reads (your commands, or the lab log events), are sent to OpenRouter and the model provider. The lab data is made up, so that is fine here.'))
  }
  if (chosen.includes('ollama')) {
    notes.push(el('div', { class: 'note info' }, el('strong', { text: 'Privacy, Ollama: ' }), 'the model runs on your computer. What it reads never leaves it.'))
  }
  if (!chosen.includes('openrouter') && !chosen.includes('ollama')) {
    notes.push(el('div', { class: 'note info' }, el('strong', { text: 'Privacy: ' }), 'no AI, so nothing is sent to any AI service.'))
  }
  box.replaceChildren(...notes)
}

function renderLabs() {
  if (KIT) return renderKitLabs()
  // a group with its heading: the install filter hides it when it hides all its labs
  const group = (kind, heading, intro) => el('div', { 'data-lab-group': kind },
    el('h3', { text: heading }),
    el('p', { class: 'help', text: intro }),
    ...LAB_IDS.filter((id) => LAB_INFO[id].kind === kind).map(labRow),
  )
  $('#labs').replaceChildren(
    group('skill', 'Skills', 'Guided labs that teach a tool or technique.'),
    group('mission', 'Missions', 'Problems to solve as an analyst, using your skills.'),
  )
  applyInstallFilter($('#labs'), $('#only-browser').checked, $('#labs-shown'))
}

function labRow(id, suggested = false) {
  const a = state.answers
  const info = LAB_INFO[id]
  const av = labAvailability(id, a)
  const cid = `lab-${id}`
  const whyId = `${cid}-why`
  const level = `${info.level[0].toUpperCase()}${info.level.slice(1)}`
  const builds = info.buildsOn.length ? ` Builds on: ${info.buildsOn.map((b) => (LAB_INFO[b] ? LAB_INFO[b].title : b)).join(', ')}.` : ''
  const described = [`${cid}-runs`, `${cid}-needs`, av.ok ? '' : whyId].filter(Boolean).join(' ')
  return el('div', { class: `lab${av.ok ? '' : ' unavailable'}`, 'data-connection': info.connection },
    el('input', { type: 'checkbox', id: cid, name: 'labs', value: id, checked: av.ok && a.labs.includes(id), disabled: !av.ok, 'aria-describedby': described }),
    el('label', { for: cid }, el('strong', { text: info.title })),
    el('p', { class: 'runs', id: `${cid}-runs`, text: `${info.summary} ${level}, about ${info.minutes} minutes.${builds}` }),
    needsRow(id, `${cid}-needs`),
    suggested ? el('p', { class: 'suggested', text: 'Suggested by your instructor' }) : null,
    av.ok ? null : el('p', { class: 'why', id: whyId, text: `Not available: ${av.reason}` }))
}

/** How a lab connects, and what it needs (lab.yaml), as one line. */
function needsRow(id, rowId) {
  const info = LAB_INFO[id]
  return el('p', { class: 'needs', id: rowId },
    el('span', { class: `conn conn-${info.connection}`, text: CONNECTIONS[info.connection].label }),
    ` ${needsText(id)}`)
}

// ---------------------------------------------------------------- a Kit from an instructor
// Only with a Kit link. The Kit is untrusted: its name is shown as quoted
// plain text, and nothing here says HAX checked or approved it.
const HAYSTACK = KIT ? new Map(KIT.more.map((id) => [id, searchText(id, LAB_INFO[id])])) : null
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

function renderKitBanner() {
  const k = KIT
  const box = el('section', { class: 'kit-banner', id: 'kit-banner', 'aria-labelledby': 'kit-banner-title' },
    el('h2', { id: 'kit-banner-title', text: 'A Kit from your instructor' }),
    el('p', { class: 'who', text: 'Made by an instructor — not checked by HAX.' }),
    el('p', {}, 'Kit name: ', el('q', { class: 'kit-name', text: k.name })),
    el('p', { text: k.labs.length
      ? `${plural(k.labs.length, 'lab', 'labs')} in this Kit, ${k.suggested.length} suggested. In step 3 the suggested labs are ticked: untick any, and add more from the library.`
      : 'None of the labs in this Kit are in this library. Pick labs from the library in step 3.' }),
    k.missing.length ? el('p', { class: 'note', text: missingNote(k.missing) }) : null,
    // the same address without the fragment, keeping its query (such as ?hax=local)
    el('p', {}, el('a', { href: `${location.pathname}${location.search}`, text: 'Use the wizard without this Kit' })),
    el('p', { id: 'kit-status', class: 'help', role: 'status', 'aria-live': 'polite' }))
  $('#main').prepend(box)
  $('.presets').hidden = true
  $('#labs-help').textContent = 'Each lab says how it connects: in the page, a web tool in the page, or a program on your computer. Your instructor\'s suggested labs start ticked.'
  $('#step3-filter').hidden = true
}

function renderUnreadableNote(why) {
  $('#main').prepend(el('p', { class: 'note', id: 'kit-unreadable', text: `This Kit link could not be read, so the wizard shows its usual choices. ${why}` }))
}

let kitBuilt = false
function renderKitLabs() {
  if (!kitBuilt) {
    kitBuilt = true
    $('#labs').replaceChildren(
      el('div', { class: 'pick-buttons' },
        el('button', { type: 'button', class: 'secondary', id: 'select-all', 'aria-describedby': 'pick-status', text: 'Select all' }),
        el('button', { type: 'button', class: 'secondary', id: 'clear-all', 'aria-describedby': 'pick-status', text: 'Clear' })),
      el('p', { id: 'pick-status', class: 'help', role: 'status', 'aria-live': 'polite' }),
      el('div', { 'data-kit-group': 'kit' },
        el('h3', { text: 'This Kit\'s labs' }),
        el('p', { class: 'help', text: 'Your instructor picked these, in this order.' }),
        el('div', { class: 'labs', id: 'kit-labs' })),
      el('div', { 'data-kit-group': 'more' },
        el('h3', { text: 'Add more from the library' }),
        el('p', { class: 'help', text: 'The rest of the library. Tick any you want.' }),
        filterControls('more', 'more-labs', 'more-shown', applyMoreFilter),
        el('p', { id: 'more-shown', class: 'help', role: 'status', 'aria-live': 'polite' }),
        el('div', { class: 'labs', id: 'more-labs' })))
    $('#select-all').addEventListener('click', () => pickAll(true))
    $('#clear-all').addEventListener('click', () => pickAll(false))
  }
  const sug = new Set(KIT.suggested)
  $('#kit-labs').replaceChildren(...(KIT.labs.length ? KIT.labs.map((id) => labRow(id, sug.has(id))) : [el('p', { class: 'help', text: 'None of this Kit\'s labs are in this library.' })]))
  $('#more-labs').replaceChildren(...(KIT.more.length ? KIT.more.map((id) => labRow(id)) : [el('p', { class: 'help', text: 'Every lab in the library is in this Kit.' })]))
  applyMoreFilter()
}

/** Show the library labs that pass the filter. A hidden lab that is ticked stays ticked. */
function applyMoreFilter() {
  const f = readFilter('more')
  let shown = 0
  let chosenHidden = 0
  for (const row of $('#more-labs').querySelectorAll('[data-connection]')) {
    const id = row.querySelector('input').value
    const ok = labMatches(id, LAB_INFO[id], f, HAYSTACK.get(id))
    row.hidden = !ok
    if (ok) shown++
    else if (row.querySelector('input:checked')) chosenHidden++
  }
  const text = KIT.more.length && !shown ? `No lab matches. ${shownText(0, KIT.more.length, chosenHidden)}` : shownText(shown, KIT.more.length, chosenHidden)
  if ($('#more-shown').textContent !== text) $('#more-shown').textContent = text
}

/** Select all ticks every lab that is shown and can run here; Clear unticks every lab. */
function pickAll(on) {
  let n = 0
  for (const box of $('#labs').querySelectorAll('input[name="labs"]')) {
    if (box.disabled || (on && box.closest('[hidden]'))) continue
    if (box.checked !== on) n++
    box.checked = on
  }
  state.labsTouched = true
  // the ticks are the whole choice: docker (an old answer set's flag) never adds a lab back
  state.answers = normalizeAnswers({ ...state.answers, docker: false, labs: [...document.querySelectorAll('input[name="labs"]:checked')].map((x) => x.value) })
  renderLabs()
  const total = state.answers.labs.length
  $('#pick-status').textContent = on ? `Ticked ${plural(n, 'more lab', 'more labs')}. ${plural(total, 'lab', 'labs')} chosen.` : 'Cleared: no labs chosen.'
}

/** After a build: the Kit stays, and the choices go back to its suggested labs. */
function makeAnother() {
  state.answers = normalizeAnswers({ ...state.answers, docker: false, labs: [...KIT.suggested], title: '' })
  state.preset = ''
  $('#title').value = ''
  $('#again-row').hidden = true
  setResult('', '')
  renderLabs()
  $('#pick-status').textContent = ''
  go(1)
  $('#kit-status').textContent = ''
  setTimeout(() => { $('#kit-status').textContent = 'New site: your choices are back to the Kit\'s suggested labs. Name your next site, then go on.' }, 50)
}

function showAgain() {
  if (KIT) $('#again-row').hidden = false
}

function renderSummary() {
  const p = makePlan(state.answers)
  const rows = [
    ['Goal', GOALS.find((g) => g.id === p.answers.goal).label],
    ['Computer', `${OSES.find((o) => o.id === p.answers.os).label}, ${p.answers.memoryGb} GB${p.answers.os === 'macos' ? (p.answers.appleSilicon ? ', Apple Silicon' : ', Intel') : ''}`],
    ...(p.parts.terminal ? [['AI for the terminal', AI_CHOICES.find((c) => c.id === p.aiFor.terminal).label]] : []),
    ...(p.parts.soc ? [['AI for the SOC analyst', AI_CHOICES.find((c) => c.id === p.aiFor.soc).label]] : []),
    ...(p.docker ? [['AI for the real Splunk lab', AI_CHOICES.find((c) => c.id === p.aiFor.docker).label]] : []),
    ['Labs', p.labs.length ? p.labs.map((id) => LAB_INFO[id].label).join('; ') : 'None (your site will still have the guides and notebook)'],
    ['Real Splunk lab', p.docker ? 'Yes: setup pages and a config download are included' : 'No'],
  ]
  const table = el('table', { class: 'summary-table' }, el('caption', { class: 'help', text: 'Your site will be built for these choices.' }),
    el('tbody', {}, rows.map(([k, v]) => el('tr', {}, el('th', { scope: 'row', text: k }), el('td', { text: v })))))
  const skipped = p.skipped.map((s) => el('div', { class: 'note' }, `${(LAB_INFO[s.id] || DOCKER_LAB).label} left out: ${s.reason}`))
  $('#summary').replaceChildren(table, ...skipped)
  $('#download-config').hidden = !p.docker
}

function renderStepper() {
  for (const b of document.querySelectorAll('#stepper button')) {
    const n = Number(b.dataset.goto)
    if (n === state.step) b.setAttribute('aria-current', 'step')
    else b.removeAttribute('aria-current')
  }
  for (const s of document.querySelectorAll('.step')) s.hidden = Number(s.dataset.step) !== state.step
  $('#back').hidden = state.step === 1
  $('#next').hidden = state.step === TOTAL
}

function renderAll() {
  renderPresets()
  renderGoals()
  renderSetup()
  renderLabs()
  if (state.step === TOTAL) prepareSite()
  renderStepper()
}

function go(step) {
  state.step = Math.max(1, Math.min(TOTAL, step))
  // with a Kit, an empty choice would build the goal's labs (plan()): stop at step 3 and say so
  const empty = KIT && state.step === TOTAL ? kitChoiceProblem(KIT, state.answers) : ''
  if (empty) {
    state.step = 3
    renderStepper()
    $('#pick-status').className = 'note'
    $('#pick-status').textContent = ''
    setTimeout(() => { $('#pick-status').textContent = empty }, 50)
    const h = $('#s3')
    if (h) h.focus()
    return
  }
  if (KIT) $('#pick-status').className = 'help'
  if (state.step === TOTAL) {
    renderSummary()
    prepareSite()
  }
  renderStepper()
  const h = document.querySelector(`.step[data-step="${state.step}"] h2`)
  if (h) h.focus()
}

// ---------------------------------------------------------------- reading the form
$('#wizard').addEventListener('change', (e) => {
  const t = e.target
  const a = state.answers
  if (t.name === 'goal') {
    a.goal = t.value
    if (!state.labsTouched) a.labs = labsForGoal(a.goal)
    state.preset = ''
  } else if (t.name === 'os') a.os = t.value
  else if (t.name === 'memoryGb') a.memoryGb = Number(t.value)
  else if (t.name === 'appleSilicon') a.appleSilicon = t.value === 'yes'
  else if (t.name === 'ai') a.ai = t.value
  else if (t.name === 'splitAi') {
    state.splitAi = t.checked
    if (!t.checked) a.aiParts = {}
  } else if (t.name === 'aiPart') a.aiParts = { ...a.aiParts, [t.dataset.part]: t.value }
  else if (t.name === 'onlyBrowser') {
    applyInstallFilter($('#labs'), t.checked, $('#labs-shown'))
    return
  } else if (t.name === 'asExercises') {
    a.embedsOnly = !t.checked
    state.answers = normalizeAnswers(a)
    if (state.step === TOTAL) prepareSite()
    return
  }
  else if (t.name === 'labs') {
    state.labsTouched = true
    state.preset = ''
    a.labs = [...document.querySelectorAll('input[name="labs"]:checked')].map((x) => x.value)
    // the ticks are the whole choice: unticking the real Splunk lab must not bring it back through docker
    a.docker = false
    if (KIT) $('#pick-status').textContent = ''
  } else if (t.id === 'target') {
    loadHax()
    return
  } else return
  state.answers = normalizeAnswers(a)
  if (t.name !== 'labs') renderLabs()
  else if (KIT) applyMoreFilter()
  else applyInstallFilter($('#labs'), $('#only-browser').checked, $('#labs-shown'))
  if (t.name === 'ai' || t.name === 'splitAi' || t.name === 'aiPart') renderParts()
  if (t.name === 'os' || t.name === 'memoryGb' || t.name === 'ai' || t.name === 'appleSilicon' || t.name === 'aiPart' || t.name === 'splitAi') {
    $('#chip-field').hidden = state.answers.os !== 'macos'
    renderAdvice()
  }
  renderPresets()
})
$('#title').addEventListener('input', (e) => { state.answers.title = e.target.value })
$('#next').addEventListener('click', () => go(state.step + 1))
$('#back').addEventListener('click', () => go(state.step - 1))
for (const b of document.querySelectorAll('#stepper button')) b.addEventListener('click', () => go(Number(b.dataset.goto)))

// ---------------------------------------------------------------- build, check, hand off
let built = null // { name, zip: Blob, title, ok }
let hax = { target: '', check: null }

function setResult(text, kind) {
  const r = $('#result')
  r.className = `result${kind ? ` ${kind}` : ''}`
  r.textContent = text
}

async function loadHax() {
  const target = $('#target').value
  hax = { target, check: null }
  const [check] = await Promise.allSettled([import(new URL('hax-site-check.js', target).href)])
  if (hax.target !== target) return
  hax.check = check.status === 'fulfilled' && globalThis.HAXSiteCheck ? globalThis.HAXSiteCheck : null
  if (state.step === TOTAL) prepareSite()
}

function prepareSite() {
  const answers = normalizeAnswers(state.answers)
  const { files, siteJson, plan } = buildSite(answers, { siteId: crypto.randomUUID(), now: Math.floor(Date.now() / 1000), kitUrl: KIT_URL })
  const folder = siteName(siteJson.title)
  const bytes = zipFiles(files, folder)
  const paths = Object.keys(files).map((p) => `${folder}/${p}`)
  const box = $('#check')
  let ok = true
  if (hax.check) {
    const r = hax.check.checkHaxSite({ siteJson: files['site.json'], files: paths, zipBytes: bytes.byteLength })
    ok = r.ok
    const errors = r.problems.filter((p) => p.severity === 'error')
    const warnings = r.problems.filter((p) => p.severity !== 'error')
    box.replaceChildren(
      el('p', { class: ok ? 'ok' : 'bad', text: ok
        ? `Checked with HAX's own site checker (version ${r.version}): ${siteJson.items.length} pages, ready to open.`
        : `HAX's site checker found ${errors.length} problem(s), so Open in HAX is turned off. Use the download, and tell your instructor:` }),
      ...[...errors, ...warnings].map((p) => el('p', { class: p.severity === 'error' ? 'bad' : 'note', text: `${p.message} (${p.path || 'site.json'})` })))
  } else {
    box.replaceChildren(el('p', { class: 'note', text: `Your site has ${siteJson.items.length} pages. HAX's site checker could not be loaded from ${hax.target || 'HAX'} (are you offline?), so Open in HAX will check it on arrival instead.` }))
  }
  built = { name: `${folder}.zip`, zip: new Blob([bytes], { type: 'application/zip' }), title: siteJson.title, ok, plan, answers }
  $('#open-hax').disabled = !ok
}

function download(blob, name) {
  const url = URL.createObjectURL(blob)
  const link = el('a', { href: url, download: name })
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}

const RESULTS = {
  declined: 'You chose not to open it in HAX. Nothing was sent. You can try again, or use the download.',
  'too-large': 'HAX said the site is too large to open. Use the download instead.',
  'not-a-zip': 'HAX could not read the site file. Use the download, and tell your instructor.',
  'invalid-site': 'HAX refused the site as an invalid site. Use the download, and tell your instructor.',
  timeout: 'HAX did not answer in time. Check the HAX tab finished loading, then try again.',
  'import-failed': 'HAX could not import the site. Try again, or use the download.',
  'popup-blocked': 'Your browser, or an extension, stopped the new HAX tab. Use this link instead, or the download:',
  closed: 'The HAX tab was closed before it finished. Try again when you are ready.',
}

$('#open-hax').addEventListener('click', async () => {
  if (!built || !built.ok) return
  setResult('Opening HAX in a new tab. Allow the import there to open your site.', '')
  const site = built
  const handoff = { zip: site.zip, title: site.title, target: hax.target || $('#target').value, kitBase: KIT_URL, generator: { name: 'Cyber Kit Generator', url: KIT_URL }, customCode: carriesCode(site.plan) }
  const res = await openInHax(handoff)
  if (res && res.error === 'popup-blocked') offerHaxLink(handoff, site)
  else showHaxResult(res, site)
})

function showHaxResult(res, site) {
  if (res && res.ok) {
    setResult(`Your site "${res.name || site.title}" is open in HAX. Keep the download too, as a backup.`, 'ok')
    showAgain()
  } else {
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
  download(built.zip, built.name)
  setResult(`Downloaded ${built.name}. In HAX, use "Import site" (or open it in browser.hax.cloud) to edit it.`, 'ok')
  showAgain()
})

$('#download-config').addEventListener('click', () => {
  const cfg = buildConfig(normalizeAnswers(state.answers), { kitUrl: KIT_URL })
  if (!cfg) return
  download(new Blob([zipFiles(cfg.files)], { type: 'application/zip' }), 'cyberlab-config.zip')
  setResult('Downloaded cyberlab-config.zip. It holds no secrets: follow "Set up your lab" in your site to use it.', 'ok')
})

// ---------------------------------------------------------------- start
// ?hax=local selects the local HAX (haxcms-browser) for testing.
if (new URLSearchParams(location.search).get('hax') === 'local') $('#target').value = 'http://127.0.0.1:8080/haxcms-browser/'
$('#as-exercises').checked = !state.answers.embedsOnly // starts from DEFAULT_LAB_OUTPUT (src/kit.js)
if (KIT) {
  renderKitBanner()
  $('#again').addEventListener('click', makeAnother)
  // the skip link moves focus without touching the address, so the Kit stays in it
  $('.skip').addEventListener('click', (e) => {
    e.preventDefault()
    $('#main').focus()
  })
} else if (START.unreadable) renderUnreadableNote(START.unreadable)
// the shown Kit always matches the address: a Kit link added, changed or removed reloads the page
window.addEventListener('hashchange', (e) => {
  const was = new URL(e.oldURL).hash
  if (was.startsWith('#kit=') || location.hash.startsWith('#kit=')) location.reload()
})
renderAll()
loadHax()
