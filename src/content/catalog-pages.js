// The site's lab pages. Every lab is ONE page, in the shared lab layout
// (docs/adding-a-lab.md, "The lab page"), the same for every lab and every
// connection:
//   a line saying what it is -> What you need -> The lab (how to open it, for
//   a program lab; then the lab itself: goals, the tool, Check my progress)
//   -> Briefing and steps (folded) -> Hints -> Check your understanding ->
//   Look back (reflection) -> links to the notebook and progress.
// Everything but the lab itself is native HAX from the pinned registry, so a
// person edits it in HAX. The lab itself is its <cyber-lab> exercise
// (catalog/**/exercise.html) when plan.exercises has it; otherwise the lab
// runner, embedded from the Kit (iframe-loader), which holds only the tool,
// the goals and the progress check.
// A lab with `pages: builtin:<id>` fills those parts from src/content/labs.js;
// `pages: generated` fills them from its lab.yaml; `pages: html` is a library
// lab's own page.html (docs/add-your-lab.md), with the lab put in before
// Briefing and steps.
// The same layout, empty, is the page template every site carries
// (src/lab-page-template.js).

import { runnerAddress } from '../../labs/shared/runner-address.js'
import { CONNECTIONS, LAB_INFO, labById, labSlug } from '../kit.js'
import { LABS } from './labs.js'
import { companionPart } from './program-labs.js'
import { EXERCISES } from '../data/exercises.js'
import { DEFAULT_LAB_ORIGIN } from '../convert-lab.js'
import { a, collapse, cta, embed, ext, h, h2, h3, note, ol, p, raw, ul } from '../html.js'
import { LAB_GOES_BEFORE, sectionAt } from '../../labs/shared/catalog-validate.js'
import { LAB_PAGES } from '../data/lab-pages.js'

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
  // layout=shared: this page has the shared layout, so the runner shows only the tool, goals and check
  const source = runnerAddress(plan.kit.runner, id, { ai: lab.ai_part ? aiForLab(plan, id) : '', version: lab.version })
  return embed(source, `the ${lab.title} lab`, lab.tool === 'none' || lab.tool === 'web' ? '760px' : '1100px', { localNetwork: Boolean(lab.ai_part) && offersOllama(plan), frameTitle: `${lab.title} lab` })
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

/**
 * A button per lab: what it is, and Open. Used on Start here, Skills and
 * Missions. `heading` is the level for each lab's title: h3 under a section
 * heading (Start here), h2 straight under the page title (Skills, Missions).
 */
export function labCards(ids, heading = h3) {
  return h(ids.map((id) => h(
    heading(LAB_INFO[id].title),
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
    labCards(ids, h2),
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

/**
 * A web tool on its own site (tool: web), by its address only (lab-schema
 * Tier 0). Nothing from it loads before the learner acts (lab-schema,
 * Security rules), and iframe-loader has no click-to-load step, so the page
 * gives a link that opens the tool in a new tab, says whose it is and what it
 * needs, and frames nothing. (An exercise frames it inside <cyber-lab>, whose
 * Start step comes first.) The runner under it holds the goals and Check my
 * progress.
 */
export function webTool(id) {
  return webToolLink(labById(id), LAB_INFO[id].needs)
}

/** webTool for one lab object and its needs (exported for the tests). */
export function webToolLink(lab, needs = []) {
  if (!lab || lab.tool !== 'web' || !lab.tool_url) return null
  const host = new URL(lab.tool_url).host
  const info = { needs }
  return h(
    p(`The tool comes from **${host}**, not from this site or the Kit. ${info.needs.length ? `It needs: ${info.needs.join('; ')}.` : 'It needs only a web browser.'} Nothing from it loads until you open it.`),
    raw(`<p>${ext(lab.tool_url, `Open the tool on ${host}`)}</p>`),
    p('Work in it, then come back and answer in the lab below.'),
  )
}

/** A lab's data files: page.html links files/<name>; the site links the Kit's copy (dist/labs/files/<id>/). */
export function labFilesMoved(html, plan, id) {
  return html.replace(/(\s(?:href|link|source)=")files\/([a-z0-9][a-z0-9._-]*)"/g, (all, a1, name) => `${a1}${new URL(`labs/files/${id}/${name}`, plan.kit.base).href}"`)
}

/** What you need: how the lab connects, and its needs (lab.yaml). */
export function whatYouNeed(id) {
  const info = LAB_INFO[id]
  const c = CONNECTIONS[info.connection]
  return h(
    h2('What you need'),
    p(`**${c.label}.** ${c.hint}`),
    info.needs.length ? ul(info.needs) : p('A web browser. Nothing else.'),
  )
}

function genericTasks(plan, id) {
  const lab = labById(id)
  const goals = lab.kind === 'mission' ? lab.milestones : lab.goals
  return h(p('Work through these in the lab, in order, then press **Check my progress**.'), ol(goals.map((g) => g.title)))
}

/** Reflection prompts: the same three for every lab, plus the lab's own. */
export function reflection(extra = []) {
  return h(
    h2('Look back'),
    raw(`<p>Write your answers in ${a('my-notebook', 'My notebook')}.</p>`),
    ul([
      'What did you find, and how do you know it is right?',
      'What did you try that did not work, and what did it teach you?',
      ...extra,
      'What would you do differently next time?',
    ]),
  )
}

/** One lab, one page, in the shared layout. `page` is the outline's page constructor. */
export function labPage(plan, id, page) {
  const lab = labById(id)
  const info = LAB_INFO[id]
  const labPlan = { ...plan, ai: aiForLab(plan, id), labId: id }
  const b = lab.pages.startsWith('builtin:') ? LABS[lab.pages.slice(8)] : null
  const exercise = (plan.exercises || []).includes(id)
  // an exercise carries its own hints, under each goal
  const hints = exercise ? '' : b ? b.hints(labPlan) : genericHints(labPlan, id)
  // a library lab's page.html (pages: html): the author's page, with the lab
  // itself put in just before Briefing and steps (catalog-validate checks it has the sections)
  if (lab.pages === 'html' && Object.hasOwn(LAB_PAGES, id)) {
    const body = labFilesMoved(LAB_PAGES[id].trim(), plan, id)
    // the real top-level heading (catalog-validate checks there is one, and that every tag is closed)
    const cut = sectionAt(body, LAB_GOES_BEFORE)
    const theLab = h(exercise ? null : webTool(id), exercise ? raw(exerciseHtml(labPlan, id)) : runnerEmbed(labPlan, id))
    const at = cut < 0 ? body.length : cut
    return page(labSlug(id), info.title, `${info.label}. ${info.summary}`, raw(`${body.slice(0, at).trimEnd()}\n${theLab}\n${body.slice(at)}`))
  }
  const html = h(
    p(`${info.summary} ${facts(id)}`),
    whatYouNeed(id),
    h2('The lab'),
    b && b.open ? b.open(labPlan) : '',
    // an exercise shows its own tool; the runner holds no web tool, so the page does
    exercise ? null : webTool(id),
    exercise
      ? p(lab.tool === 'none' ? 'Answer under each goal in the lab below, then press **Check my progress**.' : 'Work in the tool inside the lab below, answer under each goal, then press **Check my progress**.')
      : b && b.before ? b.before(labPlan) : p('Work through the goals in the lab below, then press **Check my progress**.'),
    exercise ? raw(exerciseHtml(labPlan, id)) : runnerEmbed(labPlan, id),
    b && b.material ? b.material(labPlan) : '',
    // an optional companion app (companion: cyberalfred), after the lab itself
    lab.companion ? companionPart(labPlan, id) : null,
    h2('Briefing and steps'),
    collapse('About this lab', b ? b.briefing(labPlan) : genericAbout(labPlan, id)),
    collapse('Step by step', b ? b.tasks(labPlan) : genericTasks(labPlan, id)),
    String(hints) ? h(h2('Hints'), p('Open one only when you are stuck. Each gives away a little more.'), hints) : '',
    b && b.check ? h(h2('Check your understanding'), b.check(labPlan)) : '',
    reflection(b && b.reflect ? b.reflect(labPlan) : []),
    raw(`<p>Your results are in ${a('my-progress', 'My progress')}.</p>`),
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
      embed(plan.kit.progress, 'My progress', '900px', { frameTitle: 'My progress' }),
    ) : '',
    note('info', 'Keep a copy', 'Browsers can clear saved data. Download your progress now and then, and keep the file wherever you like. Load it again here, or on another computer, to carry on.'),
  )
}
