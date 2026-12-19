// Where the wizard starts: its usual answers, or, opened from an
// instructor's Kit link, the Kit's suggested labs. Pure, so the tests can show
// that a page with no Kit link, or a link that can't be read, starts exactly
// as the wizard always has.

import { ALL_LAB_IDS, DEFAULT_ANSWERS, labsForGoal } from './kit.js'
import { readKitFragment, resolveKit } from './kit-link.js'

/**
 * @param {unknown} hash location.hash
 * @param {string[]} [libraryIds] the library a Kit picks from: every lab in the catalog (ALL_LAB_IDS)
 * @returns {{ answers: object, labsTouched: boolean, kit: null | { name: string, labs: string[], suggested: string[], missing: string[], more: string[] }, unreadable: string }}
 *   kit is null without a usable Kit link; unreadable says why a Kit link was ignored ('' otherwise)
 */
export function wizardStart(hash, libraryIds = ALL_LAB_IDS) {
  const usual = { answers: { ...DEFAULT_ANSWERS, labs: labsForGoal(DEFAULT_ANSWERS.goal) }, labsTouched: false, kit: null, unreadable: '' }
  const read = readKitFragment(hash)
  if (!read.kit) return read.present ? { ...usual, unreadable: read.problems[0] || 'The Kit link could not be read.' } : usual
  const r = resolveKit(read.kit, libraryIds)
  return {
    // a Kit may hold any lab in the catalog, so the wizard builds from all of it
    answers: { ...DEFAULT_ANSWERS, labs: [...r.suggested], library: 'all' },
    // the Kit chose the labs: changing the goal doesn't re-tick them
    labsTouched: true,
    kit: { name: read.kit.name, ...r },
    unreadable: '',
  }
}

/**
 * With a Kit, the student must choose at least one lab: an empty choice
 * would otherwise build the goal's labs (plan() in src/kit.js). Without a
 * Kit the wizard keeps its old behaviour.
 * @returns {string} why the wizard can't go on, or ''
 */
export function kitChoiceProblem(kit, answers) {
  if (!kit) return ''
  const labs = answers && Array.isArray(answers.labs) ? answers.labs : []
  return labs.length ? '' : 'Pick at least one lab to build a site. Tick a lab in this Kit, or add one from the library.'
}
