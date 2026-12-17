// The site builder: answers in, files out.
//
// A pure function with no DOM and no network, so the wizard and the Node tests
// run the same code. The output is the HAXcms site folder that HAX's own
// "Download site" produces, trimmed to what an import needs: site.json (JSON
// Outline Schema), pages/<id>/index.html, files/ and the lab page template in
// _config/. The theme is one HAX
// ships. When a lab page is a <cyber-lab> exercise, the site also carries the
// Kit's elements as its own code, custom/build/custom.es6.js, which HAXcms
// loads on every page (docs/packaging-elements.md).

import { HAX } from './data/facts.js'
import { LAB_INFO, plan as makePlan } from './kit.js'
import { labPage, myProgressPage, sectionPage } from './content/catalog-pages.js'
import { kitLinks } from './kit-links.js'
import { aiPage, aiSettingsPage, dockerPage, helpIndex, mcpPage, safetyPage, splunkPage } from './content/know.js'
import { aboutPage, diagramKey, startPage } from './content/start.js'
import { DIAGRAM_PNG } from './data/diagrams.js'
import { CUSTOM_BUILD } from './data/custom-build.js'
import { judgedExercises } from './kit.js'
import { setupConfigure, setupIndex, setupInstall, setupStart } from './content/setup.js'
import { controlsPage } from './content/controls.js'
import { troubleshootingPage } from './content/troubleshooting.js'
import { licensesPage, notebookPage } from './content/notebook.js'
import { labPageTemplate } from './lab-page-template.js'
import { templateFiles } from './lab-kit/templates.js'

/** The page tree for a plan: [{ slug, title, description, html, files, children }].
 *
 * Kept deliberately flat and plain: Start here, then one page per lab (the lab
 * itself at the top), then the person's own things (progress, notebook, AI
 * settings), with everything else under Help. */
export function outline(planIn) {
  const plan = planIn.kit ? planIn : { ...planIn, kit: kitLinks() }
  const page = (slug, title, description, html, children = [], files = []) => ({ slug, title, description, html: String(html), children, files })
  const skills = plan.labs.filter((id) => LAB_INFO[id].kind === 'skill')
  const missions = plan.labs.filter((id) => LAB_INFO[id].kind === 'mission')
  const hasAi = plan.parts.terminal || plan.parts.soc || judgedExercises(plan).length > 0

  const tree = [page('start-here', 'Start here', 'Pick a lab and open it.', startPage(plan))]
  if (skills.length) tree.push(page('skills', 'Skills', 'Guided labs that teach one tool or technique.', sectionPage(plan, 'skill'), skills.map((id) => labPage(plan, id, page))))
  if (missions.length) tree.push(page('missions', 'Missions', 'Problems to solve as an analyst.', sectionPage(plan, 'mission'), missions.map((id) => labPage(plan, id, page))))
  tree.push(
    page('my-progress', 'My progress', 'Your results in every lab; download or load them.', myProgressPage(plan)),
    page('my-notebook', 'My notebook', 'Your notes for each lab, and your portfolio.', notebookPage(plan)),
  )
  if (hasAi) tree.push(page('ai-settings', 'AI settings', 'Choose your AI and enter your key once.', aiSettingsPage(plan)))
  if (plan.docker) {
    // the setup and controls pages are about the Docker lab's AI
    const dockerPlan = { ...plan, ai: plan.aiFor.docker }
    tree.push(page('real-splunk-lab', 'Real Splunk lab (optional)', 'Run the real lab on your laptop, step by step.', setupIndex(dockerPlan), [
      page('real-splunk-lab/install-the-tools', '1. Install the tools', 'Step 1 of 3.', setupInstall(dockerPlan)),
      page('real-splunk-lab/get-and-configure', '2. Get the lab and configure it', 'Step 2 of 3.', setupConfigure(dockerPlan)),
      page('real-splunk-lab/start-and-check', '3. Start and check it', 'Step 3 of 3.', setupStart(dockerPlan)),
      page('real-splunk-lab/controls', 'Controls', 'Links, commands, scenarios and the audit log.', controlsPage(dockerPlan)),
    ]))
  }
  const help = [
    page('help/troubleshooting', 'Troubleshooting', 'Quick fixes when something does not work.', troubleshootingPage(plan)),
    page('help/ai-choices', 'AI choices', 'Local Ollama or cloud OpenRouter: privacy, cost, hardware, keys.', aiPage(plan)),
    page('help/lab-safety', 'Lab safety', 'The rules every lab follows.', safetyPage(plan)),
    plan.parts.soc && page('help/splunk', 'Splunk', 'What a SIEM is, indexes and sourcetypes.', splunkPage(plan)),
    plan.parts.soc && page('help/mcp-server', 'The MCP server', 'The five read-only tools and the guardrails.', mcpPage(plan)),
    plan.docker && page('help/docker', 'Docker', 'Images, containers, ports, and why everything binds to 127.0.0.1.', dockerPage(plan)),
    page('help/about-this-site', 'About this site', 'What you chose, and what runs where.', aboutPage(plan), [], ['files/what-runs-where.png']),
    page('help/licences', 'Licences and credits', 'Where each tool comes from and its terms.', licensesPage(plan)),
  ].filter(Boolean)
  tree.push(page('help', 'Help', 'Fixes, background reading and credits.', helpIndex(plan), help))
  return tree
}

// Stable ids: the same site id and slug always give the same item id, so
// rebuilding a site does not reshuffle its pages.
function hex32(str, seed) {
  let h = 0x811c9dc5 ^ seed
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}
export function itemId(siteId, slug) {
  const s = `${siteId}/${slug}`
  const x = hex32(s, 1) + hex32(s, 2) + hex32(s, 3) + hex32(s, 4)
  return `item-${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20, 32)}`
}

function base64Bytes(b64) {
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes
}

/** Where a HAXcms site keeps its own code. */
export const CUSTOM_CODE_PATH = 'custom/build/custom.es6.js'
/** Whether a site carries the Kit's elements as its own code. */
export const carriesCode = (plan) => (plan.exercises || []).length > 0

/** A folder-safe site name (metadata.site.name must match the folder name). */
export function siteName(title) {
  const s = String(title).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '')
  return s || 'cyber-lab-site'
}

/**
 * Build a site.
 * @param {object} answers wizard answers (any shape; normalised first)
 * @param {{ siteId: string, now: number, kitUrl?: string }} options siteId (a UUID), now (Unix seconds),
 *   kitUrl (where this Kit is published; the labs are embedded from there)
 * @returns {{ plan, siteJson, files: Record<string, string | Uint8Array> }}
 */
export function buildSite(answers, options = {}) {
  const plan = { ...makePlan(answers), kit: kitLinks(options.kitUrl) }
  const siteId = typeof options.siteId === 'string' && /^[A-Za-z0-9_.:-]{1,64}$/.test(options.siteId) ? options.siteId : '00000000-0000-4000-8000-000000000000'
  const now = Number.isFinite(options.now) ? Math.floor(options.now) : 0
  const files = {}
  const items = []
  const walk = (nodes, parent, indent) => {
    nodes.forEach((node, order) => {
      const id = itemId(siteId, node.slug)
      const location = `pages/${id}/index.html`
      const metadata = { created: now, updated: now }
      if (node.files.length) metadata.files = node.files.map((url) => ({ url }))
      items.push({ id, indent, location, slug: node.slug, order, parent, title: node.title, description: node.description, metadata })
      files[location] = node.html.endsWith('\n') ? node.html : `${node.html}\n`
      walk(node.children, id, indent + 1)
    })
  }
  walk(outline(plan), null, 0)
  if (carriesCode(plan)) files[CUSTOM_CODE_PATH] = CUSTOM_BUILD
  files['files/what-runs-where.png'] = base64Bytes(DIAGRAM_PNG[diagramKey(plan)])
  // the shared lab layout, as a page template (Templates, This site, in the editor)
  Object.assign(files, templateFiles([labPageTemplate(0)]))

  const siteJson = {
    id: siteId,
    title: plan.title,
    author: '',
    description: `A Cyber Kit lab site: ${plan.labs.length ? plan.labs.map((id) => LAB_INFO[id].title).join(', ') : 'no labs yet'}, ${plan.uses.ollama && plan.uses.openrouter ? 'local and cloud AI' : plan.uses.ollama ? 'local AI' : plan.uses.openrouter ? 'cloud AI' : 'no AI'}.`,
    license: 'by-sa',
    metadata: {
      author: {},
      site: {
        name: siteName(plan.title),
        // pathauto off: HAX would otherwise re-slug a page from its title on save,
        // breaking the Kit's links between pages (for example a lab to its notebook).
        settings: { lang: 'en-US', publishPagesOn: true, canonical: true, pathauto: false },
        created: now,
        updated: now,
      },
      theme: {
        element: HAX.theme.element,
        path: HAX.theme.path,
        name: HAX.theme.name,
        variables: {},
      },
      node: { fields: {} },
      build: { version: HAX.buildVersion, structure: 'course', type: 'own' },
      generator: { name: 'Cyber Kit Generator', version: '1' },
    },
    items,
  }
  files['site.json'] = `${JSON.stringify(siteJson, null, 2)}\n`
  return { plan, siteJson, files }
}
