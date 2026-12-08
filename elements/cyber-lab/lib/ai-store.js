// The learner's AI settings for <cyber-lab> (part "check").
//
// The OpenRouter key is kept in this page's memory only, unless the learner
// ticks Remember: closing or reloading the page forgets it. Session storage
// is not used for the key, because anything else on the site's web address
// can read it. Remember keeps it in localStorage, which anything on this web
// address can read too; the element says so beside the box.
// Provider and model choices are kept as labs/shared/ai-settings.js keeps
// them (they are not secret). The older runner and settings pages are not
// changed by this file.

import * as aiSettings from '../../../labs/shared/ai-settings.js'

const keys = new WeakMap()

/** The settings, with the key from memory unless it is remembered. */
export function load(win = globalThis) {
  const s = aiSettings.load(win)
  if (!s.remember) s.openrouterKey = keys.get(win) || ''
  return s
}

/** Save. The key is stored only when remember is on. Returns what load() would. */
export function save(settings, win = globalThis) {
  const s = aiSettings.normalize(settings)
  if (s.openrouterKey) keys.set(win, s.openrouterKey)
  else keys.delete(win)
  const stored = aiSettings.save(s.remember ? s : { ...s, openrouterKey: '' }, win)
  return { ...stored, openrouterKey: s.openrouterKey }
}

/** Forget the key in memory and in every store. */
export function forget(win = globalThis) {
  keys.delete(win)
  aiSettings.forgetKey(win)
  return load(win)
}
