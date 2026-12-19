// Lab runner: one catalog lab (?lab=<id>), its goals and the tool you work
// in, side by side, with Check my progress. From a page with the shared lab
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
const lab = CATALOG.find((l) => l.id === address.lab)
const withLabText = showsLabText(address)
const STATUS = { met: { icon: '✓', text: 'Met' }, partly: { icon: '◐', text: 'Partly' }, not_yet: { icon: '○', text: 'Not yet' } }

if (!lab) {
  $('#lab-title').textContent = 'Lab not found'
  $('#lab-meta').textContent = 'This site names a lab that is not in this Kit. Rebuild the site from the Kit, or check the address.'
  $('#check').hidden = true
} else {
  start()
}

function start() {
  document.title = `${lab.title} · Cyber Kit`
  $('#lab-title').textContent = lab.title
  $('#lab-meta').textContent = `${lab.kind === 'mission' ? 'Mission' : 'Skill'} · ${lab.level} · about ${lab.minutes} minutes`
  let draft = work.loadAll()[lab.id] || { answers: {}, finals: {}, notes: '' }
  const saveDraft = () => { draft = work.saveLab(lab.id, draft) }

  // briefing (missions) and instructions
  if (withLabText) $('#briefing').replaceChildren(
    ...(lab.kind === 'mission' ? [el('details', {}, el('summary', { text: 'The briefing' }), textBlock(lab.briefing))] : []),
    el('details', {}, el('summary', { text: 'What to do, in full' }), textBlock(lab.instructions)),
  )

  // goals
  const goals = goalsOf(lab)
  const rec = () => progress.load().labs[lab.id] || { goals: {} }
  function renderGoals(latest = {}) {
    const saved = rec()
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
  if (toolUrl) {
    const q = new URLSearchParams()
    if (aiDefault) q.set('ai', aiDefault)
    if (lab.dataset) q.set('scenario', lab.dataset)
    frame = el('iframe', { src: `${toolUrl}${q.toString() ? `?${q}` : ''}`, title: `${lab.title}: the tool`, allow: 'clipboard-write' })
    $('#tool').replaceChildren(frame)
    // A tool that focuses a control as it loads (the terminal's Start button)
    // would scroll this page past the top of the lab. Keep the lab in view
    // until the person scrolls or clicks themselves.
    let moved = false
    for (const ev of ['wheel', 'touchstart', 'keydown', 'pointerdown']) addEventListener(ev, () => { moved = true }, { once: true, passive: true })
    const toTop = () => { if (!moved && scrollY > 0) scrollTo(0, 0) }
    frame.addEventListener('load', () => { for (const t of [0, 300, 1000, 2500]) setTimeout(toTop, t) })
  } else {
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
      progress.save(progress.recordCheck(progress.load(), lab, result))
      renderGoals(result.results)
      status.textContent = [
        `${result.met} of ${result.total} ${lab.kind === 'mission' ? 'milestones' : 'goals'} met.`,
        result.pendingCount && !result.aiUsed ? (complete ? `The AI could not assess ${result.pendingCount} goal(s)${result.aiError ? `: ${result.aiError}` : ''}.` : (ai.provider === 'openrouter' ? `${result.pendingCount} goal(s) need AI to assess: paste your OpenRouter key in AI settings.` : `${result.pendingCount} goal(s) need AI to assess: choose an AI in AI settings.`)) : '',
        result.aiUsed ? `Assessed with ${ai.provider === 'ollama' ? 'Ollama on your computer' : 'OpenRouter'}.` : '',
        result.aiUsed && result.personalRemoved ? `${result.personalRemoved} email address(es) or phone number(s) were removed before it was sent.` : '',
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
  $('#check').addEventListener('click', runCheck)
  globalThis.addEventListener('storage', () => renderGoals())
}
