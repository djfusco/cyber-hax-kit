// The Cybersecurity Lab Kit's rules: the questions it asks an instructor, and
// the plan a site is built from. Pure functions only (no DOM, no network), so
// the Kit's page and the Node tests share them.
//
// It is the Cyber HAX Kit's second Kit (docs/cybersecurity-lab-kit.md): a
// course site for a range of levels. Every lab is an embedded page from the
// Kit, so a site it makes carries no code of its own. Every lab also comes
// along as a template, so an instructor can add one later in the editor.

import { LAB_KIT_LAB_IDS as LAB_IDS, LAB_INFO, tickedByDefault } from '../kit.js'

export const LAB_KIT_ID = 'cybersecurity-lab-kit'
export const LAB_KIT_NAME = 'Cybersecurity Lab Kit'
// its name in the supplier definition: Make shows a Kit's name followed by "Kit"
export const LAB_KIT_LISTED_NAME = 'Cybersecurity Lab'
/**
 * The theme its sites use: Clean One, HAX's course theme (and the one HAX's
 * own Online Course skeleton uses). Its menu runs down the left, so a course
 * with many pages and labs fits; a top-bar theme breaks the titles apart.
 */
export const LAB_KIT_THEME = Object.freeze({ element: 'clean-one', path: '@haxtheweb/clean-one/clean-one.js', name: 'Clean One' })
/** Where the Kit's page lives, under the Kit's base. */
export const LAB_KIT_PATH = 'lab-kit/'

export const LEVELS = [
  { id: 'beginner', label: 'Beginner', hint: 'No experience needed.' },
  { id: 'intermediate', label: 'Intermediate', hint: 'Builds on the beginner labs.' },
  { id: 'advanced', label: 'Advanced', hint: 'Open problems and judgement calls.' },
]
const LEVEL_IDS = LEVELS.map((l) => l.id)

// Creative Commons licences HAX knows (site.json `license`). No-derivatives
// licences are left out: a Kit's sites are meant to be built on.
export const LICENSES = [
  { id: 'by-sa', label: 'CC BY-SA: others may reuse and adapt it, with credit, under the same licence', url: 'https://creativecommons.org/licenses/by-sa/4.0/' },
  { id: 'by', label: 'CC BY: others may reuse and adapt it, with credit', url: 'https://creativecommons.org/licenses/by/4.0/' },
  { id: 'by-nc-sa', label: 'CC BY-NC-SA: with credit, not for profit, under the same licence', url: 'https://creativecommons.org/licenses/by-nc-sa/4.0/' },
  { id: 'by-nc', label: 'CC BY-NC: with credit, not for profit', url: 'https://creativecommons.org/licenses/by-nc/4.0/' },
]

export const MIN_WEEKS = 1
export const MAX_WEEKS = 16
export const TITLE_MAX = 80
export const NAME_MAX = 80

export const DEFAULTS = Object.freeze({ title: '', instructor: '', levels: ['beginner'], labs: null, weeks: 10, license: 'by-sa' })

const levelRank = (id) => LEVEL_IDS.indexOf(LAB_INFO[id].level)
/** Every lab, easiest level first, then in catalog order. */
export const LABS_BY_LEVEL = [...LAB_IDS].sort((x, y) => levelRank(x) - levelRank(y) || LAB_IDS.indexOf(x) - LAB_IDS.indexOf(y))

/** The labs that fit a set of levels, easiest first. */
export const labsForLevels = (levels) => LABS_BY_LEVEL.filter((id) => levels.includes(LAB_INFO[id].level))
/** The labs chosen for an instructor who has not picked: those that need nothing installed (a program lab is picked by hand). */
// a program lab, or a lab added from outside, starts unticked (src/kit.js tickedByDefault)
export const defaultLabs = (levels) => labsForLevels(levels).filter(tickedByDefault)

const oneLine = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim() : '')

/**
 * Turn whatever the form (or a test) gives into a complete, valid answer set.
 * labs: null means "every lab at the chosen levels that needs nothing installed"; a list keeps only the
 * labs that are at those levels.
 */
export function normalizeAnswers(input = {}) {
  const a = input && typeof input === 'object' ? input : {}
  let levels = Array.isArray(a.levels) ? LEVEL_IDS.filter((l) => a.levels.includes(l)) : [...DEFAULTS.levels]
  if (!levels.length) levels = [...DEFAULTS.levels]
  const fit = labsForLevels(levels)
  const labs = Array.isArray(a.labs) ? fit.filter((id) => a.labs.includes(id)) : null
  let weeks = Number.parseInt(a.weeks, 10)
  if (!Number.isFinite(weeks)) weeks = DEFAULTS.weeks
  weeks = Math.min(MAX_WEEKS, Math.max(MIN_WEEKS, weeks))
  return {
    title: oneLine(a.title, TITLE_MAX),
    instructor: oneLine(a.instructor, NAME_MAX),
    levels,
    labs,
    weeks,
    license: LICENSES.some((l) => l.id === a.license) ? a.license : DEFAULTS.license,
  }
}

/**
 * Spread the labs over the weeks. Week 1 is orientation (Start here, How the
 * labs work, Rules of engagement) when there is more than one week; the labs
 * fill the rest in order, as evenly as they go. A week with no lab is open for
 * the instructor's own material.
 * @returns {Array<{ week: number, orientation: boolean, labs: string[] }>}
 */
export function schedule(labs, weeks) {
  const orientation = weeks > 1
  const first = orientation ? 2 : 1
  const span = weeks - first + 1
  const out = Array.from({ length: weeks }, (_, i) => ({ week: i + 1, orientation: orientation && i === 0, labs: [] }))
  labs.forEach((id, i) => {
    const week = first + Math.floor((i * span) / labs.length)
    out[week - 1].labs.push(id)
  })
  return out
}

/** Everything the builder needs. The shape the shared lab pages expect, plus the course's own fields. */
export function plan(answers) {
  const a = normalizeAnswers(answers)
  const labs = a.labs === null ? defaultLabs(a.levels) : a.labs
  const tool = (t) => labs.some((id) => LAB_INFO[id].tool === t)
  return {
    answers: a,
    title: a.title || 'Cybersecurity Labs',
    instructor: a.instructor,
    levels: a.levels,
    labs,
    weeks: a.weeks,
    schedule: schedule(labs, a.weeks),
    license: a.license,
    // the shared lab pages' fields: AI lives in the lab tools, starts Off,
    // and each student turns it on in AI settings if they want it
    parts: { terminal: tool('terminal'), soc: tool('soc'), docker: false },
    aiFor: { terminal: 'none', soc: 'none', docker: 'none' },
    ai: 'none',
    // a student may pick either, so the AI and licence pages cover both
    uses: { ollama: tool('terminal') || tool('soc'), openrouter: tool('terminal') || tool('soc') },
    exercises: [],
    docker: false,
    skipped: [],
  }
}
