// Answers never go in another page of a site (docs/add-your-lab.md, "An
// answer the page can't show"). A lab's own page is checked by
// catalog-validate (pageLeakProblems); this checks every other page a Kit
// can build: the two biggest sites, with every lab in them, evidence
// extracts included. It builds from the compiled catalog
// (src/data/catalog.js), so run build-catalog first (npm run precheck does).
// check:lab uses it; test/library.test.js keeps a test on the same rule.

import { createHash } from 'node:crypto'
import { answerForms, normalizeAnswer, tokens } from '../../labs/shared/hash.js'
import { LAB_IDS, LAB_KIT_LAB_IDS } from '../../src/kit.js'
import { buildSite } from '../../src/build-site.js'
import { buildLabKitSite } from '../../src/lab-kit/build.js'

const sha = (s) => createHash('sha256').update(s).digest('hex')

/** The text a reader (or a page's source) shows: tag text and attribute values. */
export const visibleText = (html) => html
  .replace(/<[^>]*?\s[a-z-]+="([^"]*)"[^>]*>/gi, (m) => ` ${[...m.matchAll(/="([^"]*)"/g)].map((x) => x[1]).join(' ')} `)
  .replace(/<[^>]+>/g, ' ')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")

/** Every word, and runs of up to four words, in the forms an answer is checked in. */
export function pageCandidates(text) {
  const out = new Set(tokens(text))
  const words = text.split(/\s+/).filter(Boolean)
  for (let n = 1; n <= 4; n++) for (let i = 0; i + n <= words.length; i++) out.add(normalizeAnswer(words.slice(i, i + n).join(' ')))
  for (const t of [...out]) for (const f of answerForms(t)) out.add(f)
  return out
}

let cached
/** The pages of the biggest sites the Kit builds, as candidate sets, built once. */
export function sitePages() {
  if (cached) return cached
  const sites = [
    buildSite({ labs: LAB_IDS, ai: 'openrouter', memoryGb: 128, os: 'macos', docker: true }, { siteId: 's', now: 1 }),
    buildLabKitSite({ levels: ['beginner', 'intermediate', 'advanced'], labs: LAB_KIT_LAB_IDS }, { siteId: 's', now: 1 }),
  ]
  cached = []
  for (const { files } of sites) {
    for (const [file, body] of Object.entries(files)) {
      if (typeof body !== 'string' || !/\.(html|json)$/.test(file)) continue
      cached.push({ file, cands: pageCandidates(file.endsWith('.html') ? visibleText(body) : body) })
    }
  }
  return cached
}

/**
 * Where a lab's answers show in a built site, as friendly messages. On its
 * own page only a structured value (an address, an account) counts here; its
 * own page's text is checked fully by catalog-validate.
 * @param {object} lab one lab, as lab.yaml says
 * @param {{ file: string, cands: Set<string> }[]} [pages]
 */
export function siteLeakProblems(lab, pages = sitePages()) {
  const goals = [...(Array.isArray(lab.goals) ? lab.goals : []), ...(Array.isArray(lab.milestones) ? lab.milestones : [])].filter((g) => g && typeof g === 'object')
  const own = new Map()
  for (const g of goals) for (const h of [].concat(g.answer_sha256 || [])) own.set(h, g.id)
  if (!own.size) return []
  const out = new Map()
  for (const { file, cands } of pages) {
    for (const t of cands) {
      const goal = own.get(sha(`${lab.id}:${t}`))
      if (!goal || t.length < 2 || (file.includes(lab.id) && !/[.:/@-]/.test(t))) continue
      const key = `${goal}|${file}`
      if (!out.has(key)) out.set(key, `the answer to goal ${goal} shows in ${file}, another page of a site the Kit builds. An answer must be something no page shows: ask for a value only the lab's tool, program or data file gives, or a count or conclusion the student works out`)
    }
  }
  return [...out.values()]
}
