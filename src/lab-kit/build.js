// The Cybersecurity Lab Kit's site builder: answers in, files out. Pure, like
// src/build-site.js, whose page ids and folder naming it shares. The output is
// a HAXcms site folder: site.json, pages/<id>/index.html, and the templates in
// _config. Every lab is an embedded page from the Kit, so the site carries no
// code of its own (no custom/build), whatever the answers.

import { HAX } from '../data/facts.js'
import { LAB_INFO } from '../kit.js'
import { kitLinks } from '../kit-links.js'
import { itemId, siteName } from '../build-site.js'
import { labPage, myProgressPage, sectionPage } from '../content/catalog-pages.js'
import { aiPage, aiSettingsPage } from '../content/know.js'
import { licensesPage, notebookPage } from '../content/notebook.js'
import { LAB_KIT_NAME, LAB_KIT_THEME, plan as makePlan } from './lab-kit.js'
import { helpIndexPage, howLabsWorkPage, rulesPage, startPage, syllabusPage } from './pages.js'
import { templateFiles, templates } from './templates.js'

export const GENERATOR = Object.freeze({ name: LAB_KIT_NAME, version: '1' })

/** The page tree: [{ slug, title, description, html, children }]. */
export function outline(plan) {
  const page = (slug, title, description, html, children = []) => ({ slug, title, description, html: String(html), children })
  const skills = plan.labs.filter((id) => LAB_INFO[id].kind === 'skill')
  const missions = plan.labs.filter((id) => LAB_INFO[id].kind === 'mission')
  const ai = plan.parts.terminal || plan.parts.soc
  const tree = [
    // the orientation pages sit under Start here, so the menu stays short
    page('start-here', 'Start here', 'What this course is, and where to begin.', startPage(plan), [
      page('how-the-labs-work', 'How the labs work', 'What a lab is, how it is checked, and what to do when stuck.', howLabsWorkPage(plan)),
      page('rules-of-engagement', 'Rules of engagement', 'Practise only on these labs, never on real systems.', rulesPage(plan)),
    ]),
    page('syllabus', 'Syllabus and schedule', 'Which lab is in which week.', syllabusPage(plan)),
  ]
  if (skills.length) tree.push(page('skills', 'Skills', 'Guided labs that teach one tool or technique.', sectionPage(plan, 'skill'), skills.map((id) => labPage(plan, id, page))))
  if (missions.length) tree.push(page('missions', 'Missions', 'Problems to solve as an analyst.', sectionPage(plan, 'mission'), missions.map((id) => labPage(plan, id, page))))
  tree.push(
    page('my-progress', 'My progress', 'Your results in every lab; download or load them.', myProgressPage(plan)),
    page('my-notebook', 'My notebook', 'Your notes for each lab, and your portfolio.', notebookPage(plan)),
  )
  if (ai) tree.push(page('ai-settings', 'AI settings', 'Add your own AI for hints, if you want to.', aiSettingsPage(plan)))
  tree.push(page('help', 'Help', 'Background reading and credits.', helpIndexPage(plan), [
    ai && page('help/ai-choices', 'AI choices', 'AI on your computer or online: privacy, cost, keys.', aiPage(plan)),
    page('help/licences', 'Licences and credits', 'Where each tool comes from and its terms.', licensesPage(plan)),
  ].filter(Boolean)))
  return tree
}

const levelList = (levels) => levels.join(', ')

/**
 * Build a site.
 * @param {object} answers the Kit's answers (any shape; normalised first)
 * @param {{ siteId: string, now: number, kitUrl?: string }} options siteId (a UUID), now (Unix seconds),
 *   kitUrl (the Kit's base address; the labs are embedded from there)
 * @returns {{ plan, siteJson, files: Record<string, string> }}
 */
export function buildLabKitSite(answers, options = {}) {
  const plan = { ...makePlan(answers), kit: kitLinks(options.kitUrl), kitName: LAB_KIT_NAME }
  const siteId = typeof options.siteId === 'string' && /^[A-Za-z0-9_.:-]{1,64}$/.test(options.siteId) ? options.siteId : '00000000-0000-4000-8000-000000000000'
  const now = Number.isFinite(options.now) ? Math.floor(options.now) : 0
  const files = {}
  const items = []
  const walk = (nodes, parent, indent) => {
    nodes.forEach((node, order) => {
      const id = itemId(siteId, node.slug)
      const location = `pages/${id}/index.html`
      items.push({ id, indent, location, slug: node.slug, order, parent, title: node.title, description: node.description, metadata: { created: now, updated: now } })
      files[location] = node.html.endsWith('\n') ? node.html : `${node.html}\n`
      walk(node.children, id, indent + 1)
    })
  }
  walk(outline(plan), null, 0)
  Object.assign(files, templateFiles(templates(plan)))

  const siteJson = {
    id: siteId,
    title: plan.title,
    author: plan.instructor,
    description: `A ${LAB_KIT_NAME} course: ${plan.labs.length} lab${plan.labs.length === 1 ? '' : 's'} at ${levelList(plan.levels)} level, over ${plan.weeks} week${plan.weeks === 1 ? '' : 's'}.`,
    license: plan.license,
    metadata: {
      author: plan.instructor ? { name: plan.instructor } : {},
      site: {
        name: siteName(plan.title),
        // pathauto off: HAX would otherwise re-slug a page from its title on
        // save, breaking the links between pages
        settings: { lang: 'en-US', publishPagesOn: true, canonical: true, pathauto: false },
        created: now,
        updated: now,
      },
      theme: { ...LAB_KIT_THEME, variables: {} },
      node: { fields: {} },
      build: { version: HAX.buildVersion, structure: 'course', type: 'own' },
      generator: { ...GENERATOR },
    },
    items,
  }
  files['site.json'] = `${JSON.stringify(siteJson, null, 2)}\n`
  return { plan, siteJson, files }
}
