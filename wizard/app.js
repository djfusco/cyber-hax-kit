// Cyber Kit Generator: the wizard (DOM only).
//
// The site itself is built by the same pure functions the Node tests use
// (src/build-site.js, src/build-config.js). Nothing the visitor chooses or
// types is sent anywhere: the only network requests this page makes are
// loading HAX's own scripts (hax-site-check.js, DDD styles), and the
// finished zip goes to the HAX tab only after the person allows it there
// (src/handoff.js: Open in HAX, with the Kit and its lineage).

import { AI, COST_MODEL, costEstimate } from '../src/data/facts.js'
import { AI_CHOICES, AI_PARTS, DEFAULT_ANSWERS, DOCKER_LAB, DOCKER_MISSION, GOALS, LAB_IDS, LAB_INFO, MEMORY_OPTIONS, OSES, PRESETS, aiAdvice, aiFor, dockerAvailability, labAvailability, labsForGoal, normalizeAnswers, plan as makePlan } from '../src/kit.js'
import { buildSite, carriesCode, siteName } from '../src/build-site.js'
import { buildConfig } from '../src/build-config.js'
import { zipFiles } from '../src/zip.js'
import { openInHax } from '../src/handoff.js'

const $ = (sel) => document.querySelector(sel)
// Where this Kit is published: the labs are embedded from here (see src/kit-links.js).
const KIT_URL = new URL('./', location.href).href
const state = { splitAi: false, step: 1, answers: { ...DEFAULT_ANSWERS, labs: labsForGoal(DEFAULT_ANSWERS.goal) }, preset: '', labsTouched: false }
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
  const group = (kind, heading, intro) => [
    el('h3', { text: heading }),
    el('p', { class: 'help', text: intro }),
    ...LAB_IDS.filter((id) => LAB_INFO[id].kind === kind).map(labRow),
  ]
  $('#labs').replaceChildren(
    ...group('skill', 'Skills', 'Guided labs that teach a tool or technique.'),
    ...group('mission', 'Missions', 'Problems to solve as an analyst, using your skills.'),
  )
  renderDocker()
}

function labRow(id) {
  const a = state.answers
  const info = LAB_INFO[id]
  const av = labAvailability(id, a)
  const cid = `lab-${id}`
  const whyId = `${cid}-why`
  const level = `${info.level[0].toUpperCase()}${info.level.slice(1)}`
  const builds = info.buildsOn.length ? ` Builds on: ${info.buildsOn.map((b) => (LAB_INFO[b] ? LAB_INFO[b].title : b)).join(', ')}.` : ''
  return el('div', { class: `lab${av.ok ? '' : ' unavailable'}` },
    el('input', { type: 'checkbox', id: cid, name: 'labs', value: id, checked: av.ok && a.labs.includes(id), disabled: !av.ok, 'aria-describedby': av.ok ? `${cid}-runs` : `${cid}-runs ${whyId}` }),
    el('label', { for: cid }, el('strong', { text: info.title })),
    el('p', { class: 'runs', id: `${cid}-runs`, text: `${info.summary} ${level}, about ${info.minutes} minutes. ${info.runs}.${builds}` }),
    av.ok ? null : el('p', { class: 'why', id: whyId, text: `Not available: ${av.reason}` }))
}

function renderDocker() {
  const a = state.answers
  const av = dockerAvailability(a)
  const needsLab4 = !a.labs.includes(DOCKER_MISSION)
  const ok = av.ok && !needsLab4
  const reason = needsLab4 ? `Pick the mission "${LAB_INFO[DOCKER_MISSION] ? LAB_INFO[DOCKER_MISSION].title : DOCKER_MISSION}" first: the real Splunk lab is its advanced version.` : av.reason
  $('#docker-opt').replaceChildren(el('div', { class: `lab${ok ? '' : ' unavailable'}` },
    el('input', { type: 'checkbox', id: 'docker', name: 'docker', checked: ok && a.docker, disabled: !ok, 'aria-describedby': ok ? 'docker-runs' : 'docker-runs docker-why' }),
    el('label', { for: 'docker' }, el('strong', { text: DOCKER_LAB.label })),
    el('p', { class: 'runs', id: 'docker-runs', text: 'Runs: Splunk, the MCP server and Open WebUI in Docker on your laptop, with the same logs as the mission. Needs Docker Desktop and about 20 GB of disk. Every other lab runs in the site.' }),
    ok ? null : el('p', { class: 'why', id: 'docker-why', text: `Not available: ${reason}` })))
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
    ['Real Splunk lab', p.docker ? 'Yes: setup pages and a config download are included' : 'No (every lab runs in the site)'],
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
  else if (t.name === 'docker') a.docker = t.checked
  else if (t.name === 'asExercises') {
    a.embedsOnly = !t.checked
    state.answers = normalizeAnswers(a)
    if (state.step === TOTAL) prepareSite()
    return
  }
  else if (t.name === 'labs') {
    state.labsTouched = true
    state.preset = ''
    a.labs = [...document.querySelectorAll('input[name="labs"]:checked')].map((x) => x.value)
  } else if (t.id === 'target') {
    loadHax()
    return
  } else return
  state.answers = normalizeAnswers(a)
  if (t.name !== 'labs' && t.name !== 'docker') renderLabs()
  else if (t.name === 'labs') renderDocker()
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
  'popup-blocked': 'Your browser blocked the new HAX tab. Allow pop-ups for this page and try again, or use the download.',
  closed: 'The HAX tab was closed before it finished. Try again when you are ready.',
}

$('#open-hax').addEventListener('click', async () => {
  if (!built || !built.ok) return
  setResult('Opening HAX in a new tab. Allow the import there to open your site.', '')
  const site = built
  const res = await openInHax({ zip: site.zip, title: site.title, target: hax.target || $('#target').value, kitBase: KIT_URL, generator: { name: 'Cyber Kit Generator', url: KIT_URL }, customCode: carriesCode(site.plan) })
  if (res && res.ok) {
    setResult(`Your site "${res.name || site.title}" is open in HAX. Keep the download too, as a backup.`, 'ok')
  } else {
    const code = (res && res.error) || 'import-failed'
    setResult(RESULTS[code] || `HAX reported: ${code}. Use the download instead.`, 'bad')
  }
})

$('#download-site').addEventListener('click', () => {
  if (!built) prepareSite()
  download(built.zip, built.name)
  setResult(`Downloaded ${built.name}. In HAX, use "Import site" (or open it in browser.hax.cloud) to edit it.`, 'ok')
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
renderAll()
loadHax()
