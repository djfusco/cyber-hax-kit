import '../vendor/hax-site-check.js'
import { unzipSync, strFromU8 } from '../vendor/fflate.js'
import { buildSite, siteName } from '../src/build-site.js'
import { zipFiles } from '../src/zip.js'

export const checker = globalThis.HAXSiteCheck

export const MACHINES = {
  'mac-16-cloud': { os: 'macos', memoryGb: 16, appleSilicon: true, ai: 'openrouter' },
  'mac-128-local': { os: 'macos', memoryGb: 128, appleSilicon: true, ai: 'ollama' },
  'mac-32-local': { os: 'macos', memoryGb: 32, appleSilicon: true, ai: 'ollama' },
  'mac-16-none': { os: 'macos', memoryGb: 16, appleSilicon: true, ai: 'none' },
  'windows-16-cloud': { os: 'windows', memoryGb: 16, ai: 'openrouter' },
  'chromeos-8-none': { os: 'chromeos', memoryGb: 8, ai: 'none' },
}

/** Build, zip, unzip and check, the way the wizard does. */
export function buildAndCheck(answers, opts = { siteId: 'test-site', now: 1796000000 }) {
  const built = buildSite(answers, opts)
  const folder = siteName(built.siteJson.title)
  const zip = zipFiles(built.files, folder)
  const unzipped = unzipSync(zip)
  const result = checker.checkHaxSite({ siteJson: strFromU8(unzipped[`${folder}/site.json`]), files: Object.keys(unzipped), zipBytes: zip.byteLength })
  return { ...built, zip, unzipped, result, folder }
}

// HAX elements the Kit may write. Each is in the HAX registry with
// haxProperties (checked against hax 26.8.1; see docs/hax-elements.md).
export const HAX_ELEMENTS = new Set([
  'a11y-collapse', 'code-sample', 'iframe-loader', 'ddd-steps-list', 'ddd-steps-list-item', 'lrndesign-sidenote', 'mark-the-words',
  'media-image', 'multiple-choice', 'self-check', 'short-answer-question', 'simple-cta', 'sorting-question', 'stop-note',
])
// The Kit's own elements, carried by a site as custom/build/custom.es6.js
// (docs/packaging-elements.md), and what an exercise's hints use.
export const KIT_ELEMENTS = new Set(['cyber-lab', 'cyber-lab-goal', 'cyber-lab-settings', 'lab-embed'])
export const HTML_ELEMENTS = new Set(['details', 'summary', 'a', 'br', 'caption', 'code', 'div', 'em', 'h2', 'h3', 'input', 'li', 'ol', 'p', 'strong', 'table', 'tbody', 'td', 'template', 'th', 'thead', 'tr', 'ul'])

export const tagsIn = (html) => [...html.matchAll(/<([a-z][a-z0-9-]*)[\s>/]/g)].map((m) => m[1])
