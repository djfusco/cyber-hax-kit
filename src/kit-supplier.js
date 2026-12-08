// The Kit's supplier definition (kit-schema SPEC.md), served at
// /.well-known/kit-supplier.json on the Kit's origin by scripts/build-pages.mjs.
// A Workbench shows it in the dialog that asks the person before Open in HAX
// takes the site. Pure, so the tests validate it against the pinned schema.

import { HAX, KIT } from './data/facts.js'

export const KIT_ID = 'cyber-lab-site'
export const KIT_NAME = 'Cyber HAX Kit'
export const KIT_LICENSE = Object.freeze({ id: 'Apache-2.0', url: 'https://www.apache.org/licenses/LICENSE-2.0' })
export const SUPPLIER_PATH = '/.well-known/kit-supplier.json'
export const ICON_PATH = 'kit-icon.svg' // beside the wizard
const SOURCE = 'https://github.com/djfusco/cyber-hax-kit'

/** The supplier definition's address for a Kit base URL: on its origin, as the spec asks. */
export const supplierAddress = (kitBase) => new URL(SUPPLIER_PATH, kitBase).href

/**
 * The definition. Honest about what the Kit does:
 * - buildsInBrowser: the wizard builds the zip in the page; nothing typed is sent.
 * - customCode: a site with <cyber-lab> pages carries custom/build/custom.es6.js.
 * - choices: the wizard asks questions first. plugins: none are asked for.
 */
export function kitSupplier(kitBase = KIT.defaultUrl) {
  const base = new URL(kitBase)
  return {
    kitSupplier: 1,
    identity: {
      name: KIT_NAME,
      machineName: base.hostname,
      description: 'Builds a HAX site of hands-on cyber labs in your browser: skills and missions, each an exercise you can edit in HAX.',
      icon: new URL(ICON_PATH, base).href,
      owner: 'djfusco',
      author: 'djfusco',
      url: base.href,
      source: SOURCE,
      terms: null,
      privacy: null,
      plans: null,
    },
    capabilities: {
      buildsInBrowser: { available: true },
      customCode: { available: true },
      plugins: { available: false },
      choices: { available: true },
    },
    cost: 'free',
    kits: [{
      id: KIT_ID,
      name: 'Cyber lab site',
      description: 'Pick your labs and your AI; get a site of labs with goals checked in the browser. Carries the lab elements as the site\'s own code.',
      kind: 'hosted',
      url: base.href,
      includes: { theme: HAX.theme.element, customCode: true, plugins: [], choices: true },
    }],
  }
}

/** A square icon for the definition (the wizard's shield). */
export const KIT_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><title>${KIT_NAME}</title><path fill="#1e407c" d="M16 2 4 7v8c0 7.5 5.1 13.6 12 15 6.9-1.4 12-7.5 12-15V7z"/><path fill="#fff" d="M14.5 20.5 9.8 15.8l1.9-1.9 2.8 2.8 6.8-6.8 1.9 1.9z"/></svg>\n`
