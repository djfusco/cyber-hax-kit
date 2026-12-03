// The Workbench's lab pages. Every lab is ONE page, the same shape for all:
//   a line saying what it is -> the lab itself (the runner: goals, the tool,
//   Check my progress) -> hints -> About this lab and Step by step, folded ->
//   practice questions (Kit-written labs) -> a link to the notebook.
// A lab with `pages: builtin:<id>` fills those parts from src/content/labs.js;
// `pages: generated` fills them from its lab.yaml.

import { LAB_INFO, labById, labSlug } from '../kit.js'
import { LABS } from './labs.js'
import { a, collapse, cta, embed, h, h2, h3, note, ol, p, raw, ul } from '../html.js'

/** The provider this lab's AI part starts with. */
export const aiForLab = (plan, id) => {
  const part = (labById(id) || {}).ai_part
  return part ? plan.aiFor[part] : 'none'
}

const level = (s) => `${s[0].toUpperCase()}${s.slice(1)}`
const facts = (id) => {
  const info = LAB_INFO[id]
  const builds = info.buildsOn.length ? ` Do ${info.buildsOn.map((b) => (LAB_INFO[b] ? LAB_INFO[b].title : b)).join(' and ')} first.` : ''
  return `${level(info.level)}, about ${info.minutes} minutes.${builds}`
}

/** The lab runner embed for one lab. */
export function runnerEmbed(plan, id) {
  const lab = labById(id)
  const q = new URLSearchParams({ lab: id })
  if (lab.ai_part) q.set('ai', aiForLab(plan, id))
  return embed(`${plan.kit.runner}?${q.toString()}`, `the ${lab.title} lab`, lab.tool === 'none' ? '760px' : '1100px')
}

/** A button per lab: what it is, and Open. Used on Start here, Skills and Missions. */
export function labCards(ids) {
  return h(ids.map((id) => h(
    h3(LAB_INFO[id].title),
    p(`${LAB_INFO[id].summary} ${facts(id)}`),
    cta(labSlug(id), `Open ${LAB_INFO[id].title}`),
  )))
}

export function sectionPage(plan, kind) {
  const ids = plan.labs.filter((id) => LAB_INFO[id].kind === kind)
  return h(
    p(kind === 'mission'
      ? 'A mission is a real problem: you get a briefing and the evidence, and work out what happened. Use what you practised in the skills.'
      : 'Each skill teaches one thing by doing it. Open one and start: everything you need is on its page.'),
    labCards(ids),
  )
}

// instructions: a small Markdown-light subset (paragraphs, "1." lists, `code`)
function textToHtml(text) {
  const out = []
  let list = []
  const flush = () => {
    if (list.length) out.push(ol(list))
    list = []
  }
  for (const raw0 of String(text || '').split('\n')) {
    const line = raw0.trim()
    const item = /^\d+\.\s+(.*)$/.exec(line)
    if (item) {
      list.push(item[1])
      continue
    }
    flush()
    if (line) out.push(p(line))
  }
  flush()
  return h(out)
}

function genericAbout(plan, id) {
  const lab = labById(id)
  const goals = lab.kind === 'mission' ? lab.milestones : lab.goals
  return h(
    lab.kind === 'mission' && lab.briefing ? textToHtml(lab.briefing) : '',
    textToHtml(lab.instructions),
    p(lab.kind === 'mission' ? '**Milestones**' : '**Goals**'),
    ul(goals.map((g) => g.title)),
    lab.acceptable_methods && lab.acceptable_methods.length ? h(p('**What counts**'), ul(lab.acceptable_methods.concat((lab.prohibited_behaviors || []).map((x) => `Does not count: ${x}`)))) : '',
  )
}

function genericHints(plan, id) {
  const lab = labById(id)
  const goals = lab.kind === 'mission' ? lab.milestones : lab.goals
  const hints = lab.hints || []
  if (!hints.length) return ''
  return h(hints.map((x) => collapse(`Hint: ${(goals.find((g) => g.id === x.goal) || { title: x.goal }).title}`, p(x.text))))
}

/** One lab, one page. `page` is the outline's page constructor. */
export function labPage(plan, id, page) {
  const lab = labById(id)
  const info = LAB_INFO[id]
  const labPlan = { ...plan, ai: aiForLab(plan, id), labId: id }
  const b = lab.pages.startsWith('builtin:') ? LABS[lab.pages.slice(8)] : null
  const hints = b ? b.hints(labPlan) : genericHints(labPlan, id)
  const html = h(
    p(`${info.summary} ${facts(id)}`),
    b && b.before ? b.before(labPlan) : p('Work through the goals in the lab below, then press **Check my progress**.'),
    runnerEmbed(labPlan, id),
    b && b.material ? b.material(labPlan) : '',
    String(hints) ? h(h2('Hints'), p('Open one only when you are stuck. Each gives away a little more.'), hints) : '',
    h2('More about this lab'),
    collapse('About this lab', b ? b.briefing(labPlan) : genericAbout(labPlan, id)),
    b ? collapse('Step by step', b.tasks(labPlan)) : '',
    b && b.check ? h(h2('Check your understanding'), b.check(labPlan)) : '',
    raw(`<p>Write your notes in ${a('my-notebook', 'My notebook')}. Your results are in ${a('my-progress', 'My progress')}.</p>`),
  )
  return page(labSlug(id), info.title, `${info.label}. ${info.summary}`, html)
}

export function myProgressPage(plan) {
  return h(
    p('Every lab you check, in every Workbench you make in this browser, shows here. It stays in this browser unless you download it.'),
    embed(plan.kit.progress, 'My progress', '900px'),
    note('info', 'Keep a copy', 'Browsers can clear saved data. Download your progress now and then, and keep the file wherever you like. Load it again here, or on another computer, to carry on.'),
  )
}
