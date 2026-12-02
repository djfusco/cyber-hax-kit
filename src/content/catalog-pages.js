// Workbench pages for catalog labs (catalog/**/lab.yaml). A lab with
// `pages: generated` gets these; a lab with `pages: builtin:<id>` keeps the
// Kit's hand-written pages (src/content/labs.js) but uses the same runner.
// The runner (labs/runner/) is where the work happens: goals, the tool, and
// Check my progress.

import { LAB_INFO, labById } from '../kit.js'
import { a, collapse, embed, h, h2, note, ol, p, raw, table, ul } from '../html.js'

/** The provider this lab's AI part starts with. */
export const aiForLab = (plan, id) => {
  const part = (labById(id) || {}).ai_part
  return part ? plan.aiFor[part] : 'none'
}

/** The lab runner embed for one lab. */
export function runnerEmbed(plan, id) {
  const lab = labById(id)
  const q = new URLSearchParams({ lab: id })
  const ai = aiForLab(plan, id)
  if (lab.ai_part) q.set('ai', ai)
  return h(
    p('The goals are on the left and your tool on the right (stacked on a small screen). Work in the tool, then press **Check my progress**. Your progress is saved in this browser: see **My progress**.'),
    embed(`${plan.kit.runner}?${q.toString()}`, `the ${lab.title} lab`, lab.tool === 'none' ? '760px' : '1100px'),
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

export function genericBriefing(plan, id) {
  const lab = labById(id)
  const info = LAB_INFO[id]
  const goals = lab.kind === 'mission' ? lab.milestones : lab.goals
  return h(
    p(lab.summary),
    table(['', ''], [
      ['Kind', lab.kind === 'mission' ? 'Mission: a problem to solve' : 'Skill: a guided lab'],
      ['Level', lab.level],
      ['Time', `About ${lab.minutes} minutes`],
      ['Where', info.runs],
      ...(lab.builds_on && lab.builds_on.length ? [['Builds on', lab.builds_on.map((b) => (LAB_INFO[b] ? LAB_INFO[b].title : b)).join(', ')]] : []),
    ], 'About this lab'),
    lab.kind === 'mission' ? h(h2('Briefing'), textToHtml(lab.briefing)) : '',
    h2('What to do'),
    textToHtml(lab.instructions),
    h2(lab.kind === 'mission' ? 'Milestones' : 'Goals'),
    ul(goals.map((g) => g.title)),
    p('The lab itself is on the **Tasks** page. You can stop at any time: your answers, notes and progress are saved in this browser.'),
  )
}

export function genericTasks(plan, id) {
  const lab = labById(id)
  return h(
    lab.acceptable_methods && lab.acceptable_methods.length ? collapse('What counts', ul(lab.acceptable_methods.concat((lab.prohibited_behaviors || []).map((x) => `Does not count: ${x}`)))) : '',
    runnerEmbed(plan, id),
    raw(`<p>Write as you go in ${a(`notebook/${id}`, 'your notebook for this lab')}.</p>`),
  )
}

export function genericHints(plan, id) {
  const lab = labById(id)
  const goals = lab.kind === 'mission' ? lab.milestones : lab.goals
  const hints = lab.hints || []
  if (!hints.length) return p('This lab has no hints yet. The goals panel shows a hint under any goal that has one.')
  return h(
    p('Open a hint only when you are stuck. Each goal\'s hint also appears under it in the lab, until the goal is met.'),
    hints.map((x) => collapse(`Hint: ${(goals.find((g) => g.id === x.goal) || { title: x.goal }).title}`, p(x.text))),
  )
}

export function myProgressPage(plan) {
  return h(
    p('Every lab you work on, in every Workbench you make in this browser, records its results here. It is yours: it stays in this browser unless you download it, and you can load it again anywhere.'),
    embed(plan.kit.progress, 'My progress', '900px'),
    note('info', 'Keep a copy', 'Browsers can clear saved data. Use Download my progress now and then, and keep the file wherever you like. Load my progress brings it back, here or on another computer.'),
  )
}
