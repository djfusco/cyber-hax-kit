// The templates every Cybersecurity Lab Kit site carries, so an instructor
// can add a lab, or a smaller piece, later in the editor (Templates, This
// site). Each is a site-scope template record (json-outline-schema
// ENTITIES.md, "JOS index entities"): an item in _config/entities/templates.json
// and its HTML in _config/templates/<id>.html. A site zip import keeps them
// ("Importing a site zip carries its site config"). They carry no files.

import { ALL_LAB_IDS as LAB_IDS, LAB_INFO } from '../kit.js'
import { labPage } from '../content/catalog-pages.js'
import { choice, collapse, h, h2, h3, note, p, practiceNote, selfCheck, table, ul } from '../html.js'

export const TEMPLATE_INDEX = '_config/entities/templates.json'
export const templateLocation = (id) => `templates/${id}.html`
/** The jos.index key pattern: a template id can never be a path. */
export const TEMPLATE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/

const TAGS = ['cybersecurity']

// Smaller pieces, to drop into any page ('area'), and whole pages ('page').
const PIECES = [
  {
    id: 'cyber-check-understanding',
    title: 'Check your understanding (question)',
    type: 'area',
    description: 'A practice question with feedback. Change the question and the answers.',
    html: () => h(
      h2('Check your understanding'),
      practiceNote(),
      choice('Write your question here.', [
        { text: 'The right answer', correct: true },
        { text: 'A wrong answer that a student might pick' },
        { text: 'Another wrong answer' },
      ], {
        incorrect: 'Say what to look at again, without giving the answer away.',
        correct: 'Say why it is right, and what comes next.',
      }),
    ),
  },
  {
    id: 'cyber-reflection',
    title: 'Reflection prompt',
    type: 'area',
    description: 'Questions that ask a student to look back on a lab.',
    html: () => h(
      h2('Look back'),
      p('Write your answers in My notebook.'),
      ul([
        'What did you find, and what was your evidence?',
        'What did you try that did not work, and what did it teach you?',
        'Where could an attacker, or an AI, have fooled you? How would you check?',
        'What would you do differently next time?',
      ]),
      selfCheck('One sentence', 'Sum up what you learned in one sentence, as you would tell a friend.', 'There is no single right answer. A good one names a skill, and says when you would use it.'),
    ),
  },
  {
    id: 'cyber-before-you-start',
    title: 'Before you start (what you need)',
    type: 'area',
    description: 'What a student needs before a lab: time, earlier labs, and the rules.',
    html: () => note('info', 'Before you start', h(
      ul([
        '**Time:** about 30 minutes.',
        '**Do first:** the lab this one builds on.',
        '**You need:** a laptop with a recent browser. Nothing to install.',
        '**Remember:** practise only on the lab, never on real systems (Rules of engagement).',
      ]),
    )),
  },
  {
    id: 'cyber-lab-summary',
    title: 'Lab summary (what you learned)',
    type: 'area',
    description: 'A short wrap-up after a lab: the skill, the tool and the next step.',
    html: () => h(
      h2('What you learned'),
      table(['', ''], [
        ['The skill', 'Write the skill this lab practised.'],
        ['The tool', 'Write the tool, and one command or step to remember.'],
        ['Where it is used', 'Write where a security team uses this.'],
        ['Next', 'Write the lab or reading that comes next.'],
      ], 'Lab summary'),
    ),
  },
  {
    id: 'cyber-week-overview',
    title: 'Week overview',
    type: 'page',
    description: 'A page for one week: goals, the lab, readings and what to hand in.',
    html: () => h(
      p('Write one sentence about this week.'),
      h2('By the end of this week you can'),
      ul(['Write a goal.', 'Write another goal.']),
      h2('This week\'s lab'),
      p('Link the lab page here, and say how long it takes.'),
      h2('Read or watch'),
      ul(['Add a reading or a video.']),
      h2('Hand in'),
      p('Say what to hand in, and when. For a lab, the results file from My progress works well.'),
    ),
  },
  {
    id: 'cyber-empty-lab',
    title: 'An empty lab page',
    type: 'page',
    description: 'The shape of a lab page, to fill with your own lab: an embedded tool, goals, hints and a check.',
    html: () => h(
      p('Say what the student will do, how long it takes, and what it builds on.'),
      note('info', 'Add the lab here', 'Add an embedded page for the tool (in the editor, the block is called Iframe), or the evidence the student reads. Then list the goals below.'),
      h2('Goals'),
      ul(['Write the first goal.', 'Write the second goal.']),
      h2('Hints'),
      p('Open one only when you are stuck. Each gives away a little more.'),
      collapse('Hint 1: a nudge', p('Point at where to look.')),
      collapse('Hint 2: the idea', p('Explain the idea, without the answer.')),
      h2('Check your understanding'),
      practiceNote(),
      choice('Write a practice question here.', [
        { text: 'The right answer', correct: true },
        { text: 'A wrong answer' },
      ], { incorrect: 'Say what to look at again.', correct: 'Say why it is right.' }),
      h3('Notes'),
      p('Remind students to write what they did and found in My notebook.'),
    ),
  },
]

/**
 * The template records for a site: one page template per lab in the Kit
 * (every lab, not only the ones chosen, so any can be added later), then the
 * smaller pieces. Built with the site's plan, so each lab embeds from the
 * same Kit address as the site's own lab pages.
 * @returns {Array<{ id, title, order, metadata, content }>}
 */
export function templates(plan) {
  const page = (slug, title, description, html) => ({ slug, title, description, html: String(html) })
  const labs = LAB_IDS.map((id) => {
    const built = labPage(plan, id, page)
    const info = LAB_INFO[id]
    return {
      id: `cyber-lab-${id}`,
      title: `Lab: ${info.title}`,
      type: 'page',
      description: `${info.label}. ${info.level[0].toUpperCase()}${info.level.slice(1)}, about ${info.minutes} minutes. ${info.summary}`,
      content: built.html,
    }
  })
  const pieces = PIECES.map((t) => ({ ...t, content: String(t.html()) }))
  return [...labs, ...pieces].map((t, order) => ({
    id: t.id,
    title: t.title,
    order,
    metadata: { templateType: t.type, description: t.description, tags: TAGS },
    content: t.content.endsWith('\n') ? t.content : `${t.content}\n`,
  }))
}

/** The files the templates add to a site: the index, then one HTML file each. */
export function templateFiles(records) {
  const files = {}
  const items = records.map((r) => ({ id: r.id, title: r.title, location: templateLocation(r.id), order: r.order, metadata: r.metadata }))
  for (const r of records) files[`_config/${templateLocation(r.id)}`] = r.content
  files[TEMPLATE_INDEX] = `${JSON.stringify({ items }, null, 2)}\n`
  return files
}
