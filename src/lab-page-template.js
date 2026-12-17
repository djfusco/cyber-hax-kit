// The shared lab layout as a HAX page template: the same sections, in the same
// order, as every lab page the Kits write (src/content/catalog-pages.js
// labPage), with words to replace. Native HAX elements only, from the pinned
// registry, and no code, so it is safe in any site.
//
// Its format is a site-scope template record (json-outline-schema
// ENTITIES.md; haxcms-nodejs src/lib/entities.yaml, `template`): an item in
// _config/entities/templates.json, metadata { templateType, description,
// tags }, and its HTML in _config/templates/<id>.html. Both Kits' sites carry
// it, and catalog/templates/cyber-lab-page.html is the same HTML as a file,
// for anyone who wants to read it or paste it into a site (a test keeps the
// two the same).

import { CONNECTIONS } from './kit.js'
import { a, choice, collapse, h, h2, note, ol, p, practiceNote, raw, ul } from './html.js'
import { reflection } from './content/catalog-pages.js'

export const LAB_PAGE_TEMPLATE_ID = 'cyber-lab-page'
export const LAB_PAGE_TEMPLATE_FILE = 'catalog/templates/cyber-lab-page.html'

/** The layout's HTML, ending with a new line. */
export function labPageTemplateHtml() {
  const html = h(
    p('Say in one line what the student will do, the level, about how long it takes, and which lab to do first.'),
    h2('What you need'),
    p(`Keep the one line that fits, and delete the others. **${CONNECTIONS.page.label}.** ${CONNECTIONS.page.hint} **${CONNECTIONS.window.label}.** ${CONNECTIONS.window.hint} **${CONNECTIONS.program.label}.** ${CONNECTIONS.program.hint}`),
    ul(['Write each thing a student needs, one per line, such as a program, an account or a kind of computer.', 'When a web browser is enough, say only that.']),
    h2('The lab'),
    note('info', 'How to open it (a program lab only)', h(
      p('Delete this note for a page or window lab. For a program lab, say how to install and open the program, and link to it. Never put the program in a frame.'),
      ol(['Install the program, and link to where it comes from.', 'Download any file the lab uses.', 'Open the file in the program.', 'Come back here and answer in the lab below.']),
    )),
    p('Say in one line what to do in the lab below, then press **Check my progress**.'),
    note('info', 'Add the lab here', 'Add the lab itself here: in the editor, an Iframe block with the lab runner address from the Kit (it holds the tool, the goals and Check my progress). Everything else on this page is yours to write.'),
    h2('Briefing and steps'),
    collapse('About this lab', h(p('Set the scene: what happened, and why it matters.'), h2('What you will practise'), ul(['Write a skill.', 'Write another skill.']))),
    collapse('Step by step', ol(['Write the first step.', 'Write the next step.', 'Say when to press Check my progress.'])),
    h2('Hints'),
    p('Open one only when you are stuck. Each gives away a little more.'),
    collapse('Hint: a nudge', p('Point at where to look.')),
    collapse('Hint: the idea', p('Explain the idea, without the answer.')),
    h2('Check your understanding'),
    practiceNote(),
    choice('Write a practice question here.', [
      { text: 'The right answer', correct: true },
      { text: 'A wrong answer a student might pick' },
    ], { incorrect: 'Say what to look at again, without giving the answer away.', correct: 'Say why it is right, and what comes next.' }),
    reflection(['Add a question about this lab, or delete this line.']),
    raw(`<p>Your results are in ${a('my-progress', 'My progress')}.</p>`),
  )
  return `${String(html)}\n`
}

/** The site-scope template record (the shape src/lab-kit/templates.js writes, and a Kit's build.config.templates holds). */
export function labPageTemplate(order = 0) {
  return {
    id: LAB_PAGE_TEMPLATE_ID,
    title: 'Lab page (the shared layout)',
    order,
    metadata: {
      templateType: 'page',
      description: 'The layout every cyber lab page uses: what you need, the lab, briefing and steps, hints, questions and reflection. Fill in your own lab.',
      tags: ['cybersecurity'],
    },
    content: labPageTemplateHtml(),
  }
}
