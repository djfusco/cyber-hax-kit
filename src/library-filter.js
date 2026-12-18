// Filtering the library: for the instructor's Kit page and the student's
// "Add more from the library". Pure, and linear in the number of labs.

export const KINDS = Object.freeze({ skill: 'Skills', mission: 'Missions' })
export const NO_FILTER = Object.freeze({ text: '', connection: '', kind: '', nothingToInstall: false })

const fold = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')

/** Turn whatever the form gives into a filter. */
export function normalizeFilter(f = {}) {
  const x = f && typeof f === 'object' ? f : {}
  return {
    text: typeof x.text === 'string' ? x.text.replace(/\s+/g, ' ').trim().slice(0, 100) : '',
    connection: ['page', 'window', 'program'].includes(x.connection) ? x.connection : '',
    kind: Object.hasOwn(KINDS, x.kind) ? x.kind : '',
    nothingToInstall: x.nothingToInstall === true,
  }
}

/** The text a search looks in, for one lab. */
export const searchText = (id, info) => fold([id, info.title, info.summary, info.level, ...(info.needs || [])].join(' '))

/**
 * Does a lab pass the filter? Every word of the search must appear.
 * @param {string} id
 * @param {object} info LAB_INFO[id]
 * @param {object} filter from normalizeFilter
 * @param {string} [haystack] searchText(id, info), when the caller kept it
 */
export function labMatches(id, info, filter, haystack) {
  if (!info) return false
  if (filter.connection && info.connection !== filter.connection) return false
  if (filter.nothingToInstall && info.connection === 'program') return false
  if (filter.kind && info.kind !== filter.kind) return false
  if (filter.text) {
    const h = haystack === undefined ? searchText(id, info) : haystack
    for (const w of fold(filter.text).split(' ')) if (w && !h.includes(w)) return false
  }
  return true
}

/** The labs that pass, in the order given. */
export function filterLabs(ids, info, filter) {
  const f = normalizeFilter(filter)
  return ids.filter((id) => labMatches(id, info[id], f))
}

/** "Showing 3 of 10 labs." in words, for a live region. */
export function shownText(shown, total, chosenHidden = 0) {
  const labs = (n) => `${n} lab${n === 1 ? '' : 's'}`
  const head = shown === total ? `Showing all ${labs(total)}.` : `Showing ${shown} of ${labs(total)}.`
  return chosenHidden ? `${head} ${labs(chosenHidden)} you chose ${chosenHidden === 1 ? 'is' : 'are'} hidden by the filter, and still chosen.` : head
}
