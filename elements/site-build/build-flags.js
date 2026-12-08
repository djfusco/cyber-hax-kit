// The site build's copy of elements/cyber-lab/lib/build-flags.js (read that
// file for what each flag means). scripts/build-elements.mjs uses this one.

// A site's web address is shared (Make, GitHub Pages): the key stays in page
// memory only, and there is no Remember.
export const KEY_REMEMBER = false

// The site carries one file and no locales/ folder: English only, no fetch.
export const LOCALES = false
