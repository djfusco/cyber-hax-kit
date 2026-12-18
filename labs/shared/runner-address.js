// The lab runner's address: labs/runner/?lab=<id>[&ai=<choice>][&version=v<n>][&layout=shared].
// Made by the site builder and read by the runner, here only, so every
// parameter is added in one place.
//
// layout=shared says the page that embeds the runner has the shared lab layout
// (Phase 1): the briefing, steps and hints are native HAX on that page, so
// the runner shows only the tool, the goals and Check my progress. An
// address without it is from a site made before: the runner shows the
// briefing, the steps and the hints as it always did.
//
// version=v<n> says which version of the lab the site was made with
// (labs/shared/lab-versions.js). An address without it, or with a value
// that isn't one, is version 1: every site made before versions.

import { readVersionToken, versionToken } from './lab-versions.js'

// A word, not a number: a number in the address would read like a lab
// answer to the no-answers scan, and it says what it means.
export const RUNNER_LAYOUT = 'shared'
export const VERSION_PARAM = 'version'

/** The runner address for one lab: `base` is the Kit's labs/runner/ URL. */
export function runnerAddress(base, labId, { ai = '', version = 1 } = {}) {
  const q = new URLSearchParams({ lab: labId })
  if (ai) q.set('ai', ai)
  q.set(VERSION_PARAM, versionToken(version))
  q.set('layout', RUNNER_LAYOUT)
  return `${base}?${q.toString()}`
}

/** What a runner address asks for. Anything unknown reads as a site made before. */
export function readRunnerAddress(search) {
  const q = new URLSearchParams(typeof search === 'string' ? search : '')
  const v = readVersionToken(q.getAll(VERSION_PARAM))
  return {
    lab: q.get('lab') || '',
    ai: q.get('ai') || '',
    layout: q.get('layout') === RUNNER_LAYOUT ? RUNNER_LAYOUT : 'before',
    version: v.version,
  }
}

/** Whether the runner repeats the briefing, steps and hints (old addresses only). */
export const showsLabText = (address) => address.layout !== RUNNER_LAYOUT
