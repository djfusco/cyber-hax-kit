// Lab runner: one catalog lab (?lab=<id>), its goals and the tool you work
// in, side by side, with Check my progress. It runs the version of the lab
// the address asks for (version=v<n>, none means 1), and when the Kit has a
// newer one it says what changed and offers "Update this lab" and "Keep my
// version": it never switches by itself (labs/shared/lab-versions.js).
// From a page with the shared lab
// layout (layout=shared, runner-address.js) that is all it shows: the briefing,
// steps and hints are on the page. From an older site's address it also
// shows them, as before. DOM only; the logic is in
// labs/shared (assess, progress, work, ai-settings), which the tests cover.
// Every piece of text from a lab, the learner or the AI is shown with
// textContent. No <form> submissions: HAX embeds this page in a sandboxed
// iframe without allow-forms.

import { CATALOG } from '../../src/data/catalog.js'
import { checkProgress, goalsOf } from '../shared/assess.js'
import * as progress from '../shared/progress.js'
import * as work from '../shared/work.js'
import { forPart, load as loadAi, urlDefaults } from '../shared/ai-settings.js'
import { chatOnce } from '../soc/ai.js'
import { readRunnerAddress, showsLabText } from '../shared/runner-address.js'
import { LAB_VERSIONS } from '../../src/data/lab-versions.js'
import * as versions from '../shared/lab-versions.js'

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

// A field that keeps at most `max` characters (work.js LIMITS) and says so
// when it is full. A browser trims a long paste to maxlength without a word,
// so the message is what keeps the cut from being silent (PRAW 9b2e454c).
function limited(field, max) {
  const msg = el('p', { class: 'help limit', 'aria-live': 'polite' })
  field.setAttribute('maxlength', String(max))
  const update = () => { msg.textContent = field.value.length >= max ? `This box is full: it keeps up to ${max.toLocaleString()} characters, and anything past that was not kept.` : '' }
  field.addEventListener('input', update)
  update()
  return [field, msg]
}

// A tiny, safe text renderer for lab instructions: paragraphs, "1." lists, `code`.
function textBlock(md) {
  const root = el('div', { class: 'md' })
  const inline = (line) => {
    const p = []
    line.split(/(`[^`]+`)/).forEach((part) => p.push(part.startsWith('`') && part.endsWith('`') && part.length > 1 ? el('code', { text: part.slice(1, -1) }) : document.createTextNode(part)))
    return p
  }
  let list = null
  for (const raw of String(md || '').split('\n')) {
    const line = raw.trim()
    const item = /^\d+\.\s+(.*)$/.exec(line)
    if (item) {
      if (!list) root.append((list = el('ol')))
      list.append(el('li', {}, inline(item[1])))
      continue
    }
    list = null
    if (line) root.append(el('p', {}, inline(line)))
  }
  return root
}

const params = new URLSearchParams(location.search)
const address = readRunnerAddress(location.search)
const newest = CATALOG.find((l) => l.id === address.lab)
const withLabText = showsLabText(address)
const STATUS = { met: { icon: '✓', text: 'Met' }, partly: { icon: '◐', text: 'Partly' }, not_yet: { icon: '○', text: 'Not yet' } }
// the definition running now: the version the address asks for, or the newest once the learner updates
let lab = null
// what the Check button and the storage listener call, for the definition running now
let current = { runCheck: () => {}, renderGoals: () => {} }


// ---------------------------------------------------------------- versions

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`
const listed = (titles) => titles.map((t) => `“${t}”`).join(', ')
/** Where the newest page text for this lab is: a public page on the Kit (labs/text/). */
const newTextUrl = (id) => new URL(`../text/?lab=${encodeURIComponent(id)}`, location.href).href

function say(text, { focus = false } = {}) {
  const status = $('#version-status')
  // the live region stays in the page (empty, not hidden), so a screen reader announces what is put in it
  status.textContent = text
  if (focus && text) status.focus()
}

function boot() {
  const choice = versions.loadChoices()[newest.id] || {}
  const d = versions.decide(address.version, versions.newestVersion(newest), choice)
  let def = versions.definitionFor(newest, LAB_VERSIONS, d.run)
  const missing = !def
  if (missing) def = newest
  // progress made with an earlier version moves forward with the site (kept goals stay, changed ones are set aside)
  const moved = moveProgress(def)
  mount(def)
  const notes = []
  if (missing) notes.push(`Version ${d.run} of this lab is no longer in this Kit, so this is version ${newest.version}, the newest.`)
  else if (d.tooNew) notes.push(`This page asks for version ${address.version} of this lab, but this Kit has up to version ${newest.version}, so this is version ${newest.version}.`)
  else if (d.updated) notes.push(`This lab was updated to version ${d.run} earlier in this browser, so this is version ${d.run}.`)
  if (moved) notes.push(moved)
  say(notes.join(' '))
  if (d.offer && !missing) offerUpdate(def)
}

/**
 * Goals whose saved results belong to a newer version than the one running
 * (progress recorded after an Update in another site): not shown as this
 * version's, and not recorded by a check here (progress.recordCheck ignore).
 */
function ignoredGoals(def) {
  const rec = progress.load().labs[newest.id]
  const recV = rec ? progress.versionOf(rec) : 1
  if (recV <= def.version) return new Set()
  const other = versions.definitionFor(newest, LAB_VERSIONS, recV)
  if (!other) return new Set(goalsOf(def).map((g) => g.id))
  return versions.differingGoals(def, other, versions.notedChanges(newest, def.version, recV))
}

/** Another tab or site chose for this lab: follow an Update, and stop asking after a Keep. */
function reconsider() {
  const d = versions.decide(address.version, versions.newestVersion(newest), versions.loadChoices()[newest.id] || {})
  if (d.run > lab.version) {
    const def = versions.definitionFor(newest, LAB_VERSIONS, d.run)
    if (!def) return
    moveProgress(def)
    $('#update').hidden = true
    $('#update').replaceChildren()
    mount(def)
    say(`This lab was updated to version ${d.run} earlier in this browser (in another tab or site), so this is version ${d.run} now.`)
  } else if (!d.offer && !$('#update').hidden) {
    $('#update').hidden = true
    $('#update').replaceChildren()
    say(`You chose to keep version ${lab.version} in another tab or site. You will be asked again when there is a version after ${newest.version}.`)
  }
}

/** Move this lab's progress to `def`'s version if it was made with an earlier one. Returns what to say, or ''. */
function moveProgress(def) {
  const rec = progress.load().labs[newest.id]
  if (!rec) return ''
  const from = progress.versionOf(rec)
  if (from >= def.version) return ''
  const before = versions.definitionFor(newest, LAB_VERSIONS, from)
  if (!before) return ''
  const r = versions.carryOver(progress.load(), before, def, versions.notedChanges(newest, from, def.version))
  progress.save(r.record)
  return r.cleared.length ? `Your progress was from version ${from}. These goals changed, so they start again: ${listed(versions.titlesOf(before, r.cleared))}. Their old results are kept in your progress file.` : ''
}

/** The notice: what changed between the version running and the newest, and the two buttons. */
function offerUpdate(def) {
  const top = newest.version
  const box = $('#update')
  const diff = versions.goalDiff(def, newest, versions.notedChanges(newest, def.version, top))
  const rec = progress.load().labs[newest.id] || { goals: {} }
  const done = Object.keys(rec.goals || {})
  const keep = diff.kept.filter((id) => done.includes(id))
  const lose = [...diff.changed, ...diff.removed].filter((id) => done.includes(id))
  const progressText = [
    done.length ? `You keep your results for ${plural(keep.length, 'goal', 'goals')}.` : 'You have no results on this lab yet, so there is nothing to keep or lose.',
    lose.length ? `These goals changed, so they start again: ${listed(versions.titlesOf(def, lose))}. Their old results are kept in your progress file.` : '',
    diff.added.length ? `New: ${listed(versions.titlesOf(newest, diff.added))}.` : '',
  ].filter(Boolean).join(' ')
  const link = newTextUrl(newest.id)
  box.replaceChildren(
    el('h2', { id: 'update-h', text: 'A newer version of this lab is ready' }),
    el('p', { text: `This page runs version ${def.version}, the one your site was made with. Version ${top} is in the Kit. Nothing changes until you choose.` }),
    el('h3', { text: 'What changed' }),
    el('ul', {}, versions.notesBetween(newest, def.version, top).map((n) => el('li', { text: `Version ${n.version}: ${n.note}` }))),
    el('h3', { text: 'Your progress if you update' }),
    el('p', { text: progressText }),
    el('p', {}, 'Only the lab here changes. The page around it in your HAX site (the briefing, steps and hints) stays as it is. ',
      el('a', { href: link, target: '_blank', rel: 'noopener noreferrer', text: `Read the newest page text for this lab (opens in a new tab)` }), '.'),
    el('div', { class: 'update-actions' },
      el('button', { type: 'button', class: 'primary', id: 'update-now', onclick: () => update(def) }, 'Update this lab'),
      el('button', { type: 'button', class: 'secondary', id: 'update-keep', onclick: () => keepMine(def) }, 'Keep my version')),
  )
  box.hidden = false
  // announced once, without moving focus: the learner may be reading the page around the frame
  say(`${$('#version-status').textContent} A newer version of this lab is ready: choose Update this lab or Keep my version.`.trim())
}

function update(def) {
  const top = newest.version
  const stored = versions.saveChoice(newest.id, { run: top })
  const r = versions.carryOver(progress.load(), def, newest, versions.notedChanges(newest, def.version, top))
  progress.save(r.record)
  $('#update').hidden = true
  $('#update').replaceChildren()
  mount(newest)
  say([
    `Updated to version ${top}.`,
    r.kept.length ? `Your results for ${plural(r.kept.filter((id) => (progress.load().labs[newest.id] || { goals: {} }).goals[id]).length, 'goal', 'goals')} are kept.` : '',
    r.cleared.length ? `These goals changed, so they start again: ${listed(versions.titlesOf(def, r.cleared))}.` : 'No results were cleared.',
    stored ? '' : 'Your browser did not let this page save the choice, so it lasts until you close the page.',
  ].filter(Boolean).join(' '), { focus: true })
}

function keepMine(def) {
  const top = newest.version
  const stored = versions.saveChoice(newest.id, { keep: top })
  $('#update').hidden = true
  $('#update').replaceChildren()
  say([
    `You are keeping version ${def.version}. You will be asked again when there is a version after ${top}.`,
    stored ? '' : 'Your browser did not let this page save the choice, so it lasts until you close the page.',
  ].filter(Boolean).join(' '), { focus: true })
}

// ---------------------------------------------------------------- the lab

function mount(def) {
  lab = def
  document.title = `${lab.title} · Cyber Kit`
  $('#lab-title').textContent = lab.title
  $('#lab-meta').textContent = `${lab.kind === 'mission' ? 'Mission' : 'Skill'} · ${lab.level} · about ${lab.minutes} minutes${versions.newestVersion(newest) > 1 ? ` · version ${lab.version}` : ''}`
  let draft = work.loadAll()[lab.id] || { answers: {}, finals: {}, notes: '' }
  const saveDraft = () => { draft = work.saveLab(lab.id, draft) }

  // briefing (missions) and instructions
  if (withLabText) $('#briefing').replaceChildren(
    ...(lab.kind === 'mission' ? [el('details', {}, el('summary', { text: 'The briefing' }), textBlock(lab.briefing))] : []),
    el('details', {}, el('summary', { text: 'What to do, in full' }), textBlock(lab.instructions)),
  )
  $('#mission-work').replaceChildren()

  // goals
  const goals = goalsOf(lab)
  const rec = () => progress.load().labs[lab.id] || { goals: {} }
  function renderGoals(latest = {}) {
    const saved = rec()
    // results from a newer version's different goals are not this version's
    const ignored = ignoredGoals(lab)
    saved.goals = Object.fromEntries(Object.entries(saved.goals || {}).filter(([id]) => !ignored.has(id)))
    $('#goals').replaceChildren(...goals.map((g) => {
      const r = latest[g.id] || saved.goals[g.id] || { status: 'not_yet', note: '' }
      const st = STATUS[r.status] || STATUS.not_yet
      const kids = [el('h3', {}, el('span', { class: 'chip', 'aria-label': st.text }, `${st.icon} ${st.text}`), el('span', { text: g.title }))]
      if (g.evidence === 'answer') {
        const id = `answer-${g.id}`
        kids.push(el('label', { for: id, class: 'help', text: g.prompt }),
          ...limited(el('input', { id, type: 'text', autocomplete: 'off', spellcheck: 'false', value: draft.answers[g.id] || '', oninput: (e) => { draft.answers[g.id] = e.target.value; saveDraft() }, onkeydown: (e) => { if (e.key === 'Enter') runCheck() } }), work.LIMITS.answer))
      }
      if (r.note) kids.push(el('p', { class: 'note help', text: r.note }))
      const hint = (lab.hints || []).find((h) => h.goal === g.id)
      if (withLabText && hint && r.status !== 'met') kids.push(el('details', {}, el('summary', { text: 'Hint' }), el('p', { class: 'help', text: hint.text })))
      return el('li', { class: `goal ${r.status}` }, ...kids)
    }))
    const s = saved
    const sc = $('#score')
    if (s.complete) {
      sc.className = 'score done'
      sc.replaceChildren(el('span', { class: 'done-banner', text: `Complete${s.completedAt ? ` (${new Date(s.completedAt).toLocaleDateString()})` : ''}` }))
    } else {
      sc.className = 'score'
      const met = goals.filter((g) => (s.goals[g.id] || {}).status === 'met').length
      sc.textContent = s.checks ? `${met} of ${goals.length} ${lab.kind === 'mission' ? 'milestones' : 'goals'} met` : 'Not checked yet'
    }
  }
  renderGoals()

  // missions: notes and final questions
  if (lab.kind === 'mission') {
    $('#mission-work').replaceChildren(
      el('h2', { text: 'Your notes' }),
      el('label', { for: 'notes', class: 'help', text: `Write what you find as you go: accounts, hosts, addresses, times. Your notes count as evidence (up to ${work.LIMITS.notes.toLocaleString()} characters).` }),
      ...limited(el('textarea', { id: 'notes', rows: 6, oninput: (e) => { draft.notes = e.target.value; saveDraft() } }, draft.notes || ''), work.LIMITS.notes),
      el('h2', { text: 'Final questions' }),
      ...lab.final_questions.map((q) => el('div', { class: 'field' },
        el('label', { for: `final-${q.id}`, text: q.prompt }),
        ...limited(el('textarea', { id: `final-${q.id}`, rows: 3, oninput: (e) => { draft.finals[q.id] = e.target.value; saveDraft() } }, draft.finals[q.id] || ''), work.LIMITS.final))),
    )
  }

  // the tool, on this same address so its evidence can be read
  const part = lab.ai_part || 'soc'
  const aiDefault = params.get('ai')
  const toolUrl = { terminal: '../linux/', soc: '../soc/', cyberchef: '../cyberchef/' }[lab.tool]
  let frame = null
  $('#runner').classList.remove('no-tool')
  $('#goals-h').textContent = 'Goals'
  if (toolUrl) {
    const q = new URLSearchParams()
    if (aiDefault) q.set('ai', aiDefault)
    if (lab.dataset) q.set('scenario', lab.dataset)
    frame = el('iframe', { src: `${toolUrl}${q.toString() ? `?${q}` : ''}`, title: `${lab.title}: the tool`, allow: 'clipboard-write' })
    // the same tool stays loaded across an update (the learner's work in it is kept)
    const was = $('#tool iframe')
    if (was && was.getAttribute('src') === frame.getAttribute('src')) frame = was
    else $('#tool').replaceChildren(frame)
    // A tool that focuses a control as it loads (the terminal's Start button)
    // would scroll this page past the top of the lab. Keep the lab in view
    // until the person scrolls or clicks themselves.
    let moved = false
    for (const ev of ['wheel', 'touchstart', 'keydown', 'pointerdown']) addEventListener(ev, () => { moved = true }, { once: true, passive: true })
    const toTop = () => { if (!moved && scrollY > 0) scrollTo(0, 0) }
    if (frame !== was) frame.addEventListener('load', () => { for (const t of [0, 300, 1000, 2500]) setTimeout(toTop, t) })
  } else {
    $('#tool').replaceChildren()
    $('#runner').classList.add('no-tool')
    $('#goals-h').textContent = 'Your answers'
  }

  function evidence() {
    let fromTool = {}
    try {
      const fn = frame && frame.contentWindow && frame.contentWindow.cyberKitEvidence
      if (typeof fn === 'function') fromTool = fn() || {}
    } catch {
      fromTool = {}
    }
    return { ...fromTool, answers: { ...draft.answers }, finals: { ...draft.finals }, notes: draft.notes || '' }
  }

  async function runCheck() {
    const btn = $('#check')
    if (btn.disabled) return
    btn.disabled = true
    const status = $('#check-status')
    status.textContent = 'Checking…'
    const ai = forPart(loadAi(globalThis, urlDefaults(location.search, part)), part)
    // OpenRouter with no key yet counts as no AI: say so, rather than fail a call
    const ready = ai.provider === 'ollama' || (ai.provider === 'openrouter' && !!ai.openrouterKey)
    const complete = ready ? async (messages) => (await chatOnce(ai, messages, { withTools: false })).content : null
    try {
      const result = await checkProgress(lab, evidence(), complete)
      const ignore = ignoredGoals(lab)
      const recV = progress.versionOf(progress.load().labs[newest.id])
      progress.save(progress.recordCheck(progress.load(), lab, result, new Date(), { ignore }))
      renderGoals(result.results)
      status.textContent = [
        `${result.met} of ${result.total} ${lab.kind === 'mission' ? 'milestones' : 'goals'} met.`,
        result.pendingCount && !result.aiUsed ? (complete ? `The AI could not assess ${result.pendingCount} goal(s)${result.aiError ? `: ${result.aiError}` : ''}.` : (ai.provider === 'openrouter' ? `${result.pendingCount} goal(s) need AI to assess: paste your OpenRouter key in AI settings.` : `${result.pendingCount} goal(s) need AI to assess: choose an AI in AI settings.`)) : '',
        result.aiUsed ? `Assessed with ${ai.provider === 'ollama' ? 'Ollama on your computer' : 'OpenRouter'}.` : '',
        result.aiUsed && result.personalRemoved ? `${result.personalRemoved} email address(es) or phone number(s) were removed before it was sent.` : '',
        ignore.size ? `Your progress on this lab is from version ${recV}, where ${plural(ignore.size, 'goal differs', 'goals differ')} from this version, so ${ignore.size === 1 ? 'its result is' : 'their results are'} shown here but not saved.` : '',
        result.aiUsed && result.evidenceCut ? `Your work was too long to send in full: the last ${result.evidenceCut.toLocaleString()} characters were left out, so the AI did not see them. Trim long pastes from your notes and check again.` : '',
      ].filter(Boolean).join(' ')
    } catch (e) {
      status.textContent = `The check did not finish: ${e.message}`
    } finally {
      btn.disabled = false
    }
  }
  // Say what Check my progress sends, and where, before the person presses it (PRAW 8d4e63f8).
  const notice = $('#ai-notice')
  if (notice) {
    const now = forPart(loadAi(globalThis, urlDefaults(location.search, part)), part)
    const where = now.provider === 'ollama' ? 'Ollama on your computer' : now.provider === 'openrouter' ? 'OpenRouter, a cloud service' : ''
    notice.textContent = where
      ? `When the AI assesses a goal, Check my progress sends your work on this lab (commands, searches, chat, answers and notes) to ${where}. Email addresses and phone numbers are removed first, but that is basic and not a guarantee: keep other personal details out of your notes.`
      : ''
    notice.hidden = !where
  }
  current = { runCheck, renderGoals: () => renderGoals() }
}

// start, once everything above is defined
if (!newest) {
  $('#lab-title').textContent = 'Lab not found'
  $('#lab-meta').textContent = 'This site names a lab that is not in this Kit. Rebuild the site from the Kit, or check the address.'
  $('#check').hidden = true
} else {
  $('#check').addEventListener('click', () => current.runCheck())
  globalThis.addEventListener('storage', (e) => {
    if (e && e.key === versions.CHOICE_KEY) reconsider()
    current.renderGoals()
  })
  boot()
}
