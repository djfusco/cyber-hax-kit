// The Workbench builder: answers in, files out.
//
// A pure function with no DOM and no network, so the wizard and the Node tests
// run the same code. The output is the HAXcms site folder that HAX's own
// "Download site" produces, trimmed to what an import needs: site.json (JSON
// Outline Schema), pages/<id>/index.html and files/. The theme is one HAX
// ships, so the zip carries no JavaScript of its own.

import { HAX } from './data/facts.js'
import { LAB_INFO, plan as makePlan } from './kit.js'
import { kitLinks } from './kit-links.js'
import { aiPage, aiSettingsPage, dockerPage, knowIndex, mcpPage, safetyPage, splunkPage } from './content/know.js'
import { diagramKey, startPage } from './content/start.js'
import { DIAGRAM_PNG } from './data/diagrams.js'
import { setupConfigure, setupIndex, setupInstall, setupStart } from './content/setup.js'
import { controlsPage } from './content/controls.js'
import { troubleshootingPage } from './content/troubleshooting.js'
import { labNotebook, licensesPage, notebookIndex, portfolioPage } from './content/notebook.js'
import { LABS } from './content/labs.js'

/** The page tree for a plan: [{ slug, title, description, html, files, children }]. */
export function outline(planIn) {
  const plan = planIn.kit ? planIn : { ...planIn, kit: kitLinks() }
  const page = (slug, title, description, html, children = [], files = []) => ({ slug, title, description, html: String(html), children, files })
  const know = [
    plan.docker && page('know-before-you-build/docker', 'Docker', 'Images, containers, Compose, ports, volumes and why everything binds to 127.0.0.1.', dockerPage(plan)),
    plan.labs.includes('soc-ai') && page('know-before-you-build/splunk', 'Splunk', 'What a SIEM is, indexes and sourcetypes, the read-only service account, licensing.', splunkPage(plan)),
    plan.labs.includes('soc-ai') && page('know-before-you-build/mcp-server', 'The MCP server', 'The five read-only tools and the guardrail layers.', mcpPage(plan)),
    page('know-before-you-build/ai-choices', 'AI choices', 'Local Ollama or cloud OpenRouter: privacy, cost, hardware, keys.', aiPage(plan)),
    (plan.labs.includes('linux-files') || plan.labs.includes('soc-ai')) && page('know-before-you-build/your-ai-settings', 'Your AI settings', 'Choose the AI for each part and enter your key once.', aiSettingsPage(plan)),
    page('know-before-you-build/lab-safety', 'Lab safety', 'The rules every lab follows.', safetyPage(plan)),
  ].filter(Boolean)

  const tree = [
    page('start-here', 'Start here', 'What you chose, what runs where, and the order to do things in.', startPage(plan), [], ['files/what-runs-where.png']),
    page('know-before-you-build', 'Know before you build', 'Short pages to read first.', knowIndex(plan), know),
  ]
  if (plan.docker) {
    // the setup and controls pages are about the Docker lab's AI
    const dockerPlan = { ...plan, ai: plan.aiFor.docker }
    tree.push(
      page('set-up-your-lab', 'Set up your lab', 'A step-by-step checklist for your choices.', setupIndex(dockerPlan), [
        page('set-up-your-lab/install-the-tools', 'Install the tools', 'Part 1 of 3.', setupInstall(dockerPlan)),
        page('set-up-your-lab/get-and-configure', 'Get the lab and configure it', 'Part 2 of 3.', setupConfigure(dockerPlan)),
        page('set-up-your-lab/start-and-check', 'Start and check it', 'Part 3 of 3.', setupStart(dockerPlan)),
      ]),
      page('my-lab-controls', "My lab's controls", 'Links, commands, scenarios and the audit log.', controlsPage(dockerPlan)),
    )
  }
  if (plan.labs.length) {
    tree.push(
      page('labs', 'Labs', 'The labs you chose.', `<p>Every lab has the same shape: a briefing (the lab's own page), then Tasks, Hints and Check your understanding. Write as you go in your notebook.</p>`,
        plan.labs.map((id) => {
          const L = LABS[id]
          const info = LAB_INFO[id]
          const labPlan = { ...plan, ai: id === 'linux-files' ? plan.aiFor.terminal : id === 'soc-ai' ? plan.aiFor.soc : plan.ai }
          const base = `labs/${id}`
          return page(base, `Lab ${info.number}: ${info.title}`, `Briefing. Runs: ${info.runs}.`, L.briefing(labPlan), [
            page(`${base}/tasks`, 'Tasks', `Lab ${info.number} tasks.`, L.tasks(labPlan)),
            page(`${base}/hints`, 'Hints', `Lab ${info.number} hints, from a nudge to the answer.`, L.hints(labPlan)),
            page(`${base}/check`, 'Check your understanding', `Lab ${info.number} practice questions.`, L.check(labPlan)),
          ])
        })),
    )
  }
  tree.push(
    page('troubleshooting', 'Troubleshooting', 'Quick fixes for Docker, Ollama and OpenRouter.', troubleshootingPage(plan)),
    page('notebook', 'Notebook and portfolio', 'Pages you write in.', notebookIndex(plan), [
      ...plan.labs.map((id) => page(`notebook/${id}`, `Lab ${LAB_INFO[id].number} notebook`, `Your notes for ${LAB_INFO[id].title}.`, labNotebook(id))),
      page('notebook/portfolio', 'My portfolio', 'What you can do now, with evidence.', portfolioPage(plan)),
    ]),
    page('licences', 'Licences and credits', 'Where each tool comes from and its terms.', licensesPage(plan)),
  )
  return tree
}

// Stable ids: the same site id and slug always give the same item id, so
// rebuilding a Workbench does not reshuffle its pages.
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

/** A folder-safe site name (metadata.site.name must match the folder name). */
export function siteName(title) {
  const s = String(title).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '')
  return s || 'cyber-workbench'
}

/**
 * Build a Workbench.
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
  files['files/what-runs-where.png'] = base64Bytes(DIAGRAM_PNG[diagramKey(plan)])

  const siteJson = {
    id: siteId,
    title: plan.title,
    author: '',
    description: `A Cyber Kit Workbench: ${plan.labs.length ? plan.labs.map((id) => `lab ${LAB_INFO[id].number}`).join(', ') : 'no labs yet'}, ${plan.uses.ollama && plan.uses.openrouter ? 'local and cloud AI' : plan.uses.ollama ? 'local AI' : plan.uses.openrouter ? 'cloud AI' : 'no AI'}.`,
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
