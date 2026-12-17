// The site's lab pages. Every lab is ONE page, the same shape for all:
//   a line saying what it is -> the lab itself (goals, the tool, Check my
//   progress) -> hints -> About this lab and Step by step, folded ->
//   practice questions (Kit-written labs) -> a link to the notebook.
// The lab itself is its <cyber-lab> exercise (catalog/**/exercise.html), which
// HAX can edit, when plan.exercises has it; otherwise the lab runner, embedded
// from the Kit (the terminal labs until phase 5, and embeds-only sites).
// A lab with `pages: builtin:<id>` fills those parts from src/content/labs.js;
// `pages: generated` fills them from its lab.yaml.

import { LAB_INFO, labById, labSlug } from '../kit.js'
import { LABS } from './labs.js'
import { EXERCISES } from '../data/exercises.js'
import { DEFAULT_LAB_ORIGIN } from '../convert-lab.js'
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

/** Ollama is offered on this site, so a lab page with an AI part may reach it. */
export const offersOllama = (plan) => Boolean(plan.uses && plan.uses.ollama)

/** The lab runner embed for one lab. */
export function runnerEmbed(plan, id) {
  const lab = labById(id)
  const q = new URLSearchParams({ lab: id })
  if (lab.ai_part) q.set('ai', aiForLab(plan, id))
  return embed(`${plan.kit.runner}?${q.toString()}`, `the ${lab.title} lab`, lab.tool === 'none' ? '760px' : '1100px', { localNetwork: Boolean(lab.ai_part) && offersOllama(plan) })
}

/**
 * A lab's exercise HTML for this site, with its tool moved from the default
 * lab origin to the Kit the site was built from. A supplier file
 * (/.well-known/...) lives at the Kit's origin root; a lab page (labs/...)
 * lives under the Kit's base, which may be a sub-path. A moved supplier
 * file's lab reference (tool-lab, <machineName>#<id>) moves with it, since
 * machineName is the host the file is served from. Only the tool and
 * tool-lab attributes of <cyber-lab> change; the rest is as authored.
 */
export function exerciseHtml(plan, id) {
  const x = EXERCISES[id]
  if (!x) return ''
  const from = new URL(DEFAULT_LAB_ORIGIN).hostname
  const to = new URL(plan.kit.origin).hostname
  return x.html.replace(/<cyber-lab\b[^>]*>/, (open) => {
    let movedSupplier = false
    const out = open.replace(/(\stool=")([^"]*)(")/, (all, a1, value, a3) => {
      let u
      try {
        u = new URL(value.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'))
      } catch {
        return all
      }
      if (u.origin !== DEFAULT_LAB_ORIGIN) return all
      movedSupplier = u.pathname.startsWith('/.well-known/')
      const moved = movedSupplier ? new URL(u.pathname + u.search, plan.kit.origin) : new URL(u.pathname.slice(1) + u.search, plan.kit.base)
      return `${a1}${moved.href.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}${a3}`
    })
    if (!movedSupplier) return out
    return out.replace(/(\stool-lab=")([^"#]*)(#[^"]*")/, (all, a1, host, rest) => (host === from ? `${a1}${to}${rest}` : all))
  }).trim()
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
  const exercise = (plan.exercises || []).includes(id)
  // an exercise carries its own hints, under each goal
  const hints = exercise ? '' : b ? b.hints(labPlan) : genericHints(labPlan, id)
  const html = h(
    p(`${info.summary} ${facts(id)}`),
    exercise
      ? p(lab.tool === 'none' ? 'Answer under each goal in the lab below, then press **Check my progress**.' : 'Work in the tool inside the lab below, answer under each goal, then press **Check my progress**.')
      : b && b.before ? b.before(labPlan) : p('Work through the goals in the lab below, then press **Check my progress**.'),
    exercise ? raw(exerciseHtml(labPlan, id)) : runnerEmbed(labPlan, id),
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
  // an exercise keeps its results on this site's address; the list below
  // lives on the Kit's, so it shows only the labs that open from the Kit
  const ex = plan.exercises || []
  const runner = plan.labs.filter((id) => !ex.includes(id))
  return h(
    ex.length ? h(
      p('Each lab on these pages keeps its own results, in this browser. Open it to see where you are:'),
      ul(ex.map((id) => raw(a(labSlug(id), LAB_INFO[id].title)))),
    ) : '',
    !ex.length || runner.length ? h(
      ex.length ? p(`${runner.map((id) => LAB_INFO[id].title).join(' and ')} open${runner.length === 1 ? 's' : ''} from the Kit. Their results, from every site you make in this browser, show here. They stay in this browser unless you download them.`) : p('Every lab you check, in every site you make in this browser, shows here. It stays in this browser unless you download it.'),
      embed(plan.kit.progress, 'My progress', '900px'),
    ) : '',
    note('info', 'Keep a copy', 'Browsers can clear saved data. Download your progress now and then, and keep the file wherever you like. Load it again here, or on another computer, to carry on.'),
  )
}
