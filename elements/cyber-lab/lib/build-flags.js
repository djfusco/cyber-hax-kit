// What this copy of the elements may do. The site build
// (scripts/build-elements.mjs) swaps this file for
// elements/site-build/build-flags.js, the copy a HAX site carries.

/**
 * May the learner keep their OpenRouter key in localStorage (Remember)?
 * Yes here, on the Kit's own address. Never in a site: in Make every
 * imported site shares one web address, and so do all of a person's GitHub
 * Pages sites, so anything else there could read it.
 */
export const KEY_REMEMBER = true

/** Load locales/ from beside the element. The site build has no such folder. */
export const LOCALES = true
