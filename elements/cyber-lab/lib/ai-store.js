// The learner's AI settings for <cyber-lab> (part "check").
//
// The OpenRouter key is kept in this page's memory only, unless the learner
// ticks Remember: closing or reloading the page forgets it. Session storage
// is not used for the key, because anything else on the site's web address
// can read it. Remember keeps it in localStorage, which anything on this web
// address can read too; the element says so beside the box.
// In the copy a site carries there is no Remember at all (KEY_REMEMBER,
// build-flags.js): the key is in page memory only, and a remembered key that
// something else left in storage is not read.
// Provider and model choices are kept as labs/shared/ai-settings.js keeps
// them (they are not secret). The older runner and settings pages are not
// changed by this file.

import * as aiSettings from '../../../labs/shared/ai-settings.js'
import { KEY_REMEMBER } from './build-flags.js'

const keys = new WeakMap()

/** The settings, with the key from memory unless it is remembered (and Remember is allowed). */
export function load(win = globalThis, allowRemember = KEY_REMEMBER) {
  const s = aiSettings.load(win)
  if (!allowRemember) s.remember = false
  if (!s.remember) s.openrouterKey = keys.get(win) || ''
  return s
}

/** Save. The key is stored only when remember is on and allowed. Returns what load() would. */
export function save(settings, win = globalThis, allowRemember = KEY_REMEMBER) {
  const s = aiSettings.normalize(settings)
  if (!allowRemember) s.remember = false
  if (s.openrouterKey) keys.set(win, s.openrouterKey)
  else keys.delete(win)
  const stored = aiSettings.save(s.remember ? s : { ...s, openrouterKey: '' }, win)
  return { ...stored, openrouterKey: s.openrouterKey }
}

/** Forget the key in memory and in every store. */
export function forget(win = globalThis, allowRemember = KEY_REMEMBER) {
  keys.delete(win)
  aiSettings.forgetKey(win)
  return load(win, allowRemember)
}
