// The Kit origin's lab supplier file (/.well-known/lab-supplier.json, the
// HAX lab spec, version 1): one file that lists the origin's labs, under the
// same identity as the Kit's kit-supplier.json. build-pages.mjs writes it
// into dist/, and the tests check it.
//
// It lists the SOC console only, as `soc`, and names it the `default`, so a
// page saved without a lab id gets it. The Linux terminal and CyberChef are
// left out until phase 5 makes them speak the hax-lab protocol; until then
// they are plain (Tier 0) embeds.
//
// The draft 0 file (/.well-known/hax-lab.json, "haxLab": 0) is written too,
// for sites built before version 1: the lab elements they carry read it.
// Remove it once those sites are rebuilt (CHANGELOG, Unreleased).
//
// Every address that gets loaded (url, versions, icons) is on `origin`, which
// is a build setting, never hard-coded: see labOrigin() below. machineName is
// that origin's host, as the spec requires.
import { CATALOG } from '../src/data/catalog.js'
import { socGoals } from '../labs/soc/evidence.js'
import { DRAFT_0_PATH, LAB_SUPPLIER_VERSION, SUPPLIER_PATH } from '../labs/shared/lab-supplier.js'
import { kitSupplier } from '../src/kit-supplier.js'

export { DRAFT_0_PATH, SUPPLIER_PATH }

/** The SOC console's id in the list. Pages name it as <machineName>#soc. */
export const SOC_LAB_ID = 'soc'

/**
 * The origin the Kit is served from: --origin, then LAB_ORIGIN, then the
 * Vercel production or deployment address, then the local server.
 */
export function labOrigin({ flag, env = process.env } = {}) {
  if (flag) return new URL(flag).origin
  if (env.LAB_ORIGIN) return new URL(env.LAB_ORIGIN).origin
  if (env.VERCEL_ENV === 'production' && env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`
  if (env.VERCEL_URL) return `https://${env.VERCEL_URL}`
  return 'http://127.0.0.1:5173'
}

/**
 * The supplier's identity: the Kit supplier's own (src/kit-supplier.js), so
 * the two files agree on who the supplier is. machineName is the host.
 */
export const labIdentity = ({ origin, base = '' }) => ({ ...kitSupplier(`${origin}${base}/`).identity })

/** The SOC console's entry in the list. */
export function socLab({ origin, base = '', version, catalog = CATALOG }) {
  const at = (p) => `${origin}${base}${p}`
  return {
    id: SOC_LAB_ID,
    name: 'SOC console',
    description: 'Investigate practice security logs in your browser, by hand or with an AI analyst that uses read-only tools.',
    author: { name: 'Cyber HAX Kit', url: at('/') },
    license: { id: 'Apache-2.0', url: at('/LICENSE.txt') },
    cost: 'free',
    version,
    url: at('/labs/soc/'),
    size: { minHeight: 600 },
    // the AI analyst can call Ollama on this computer, or OpenRouter with the learner's own key
    needs: { network: ['self', 'https://openrouter.ai'], localAI: true, camera: false },
    protocol: [1],
    goals: socGoals(catalog),
  }
}

/** The supplier file for the Kit's origin: version 1, listing the SOC console. */
export function labSupplierFile({ origin, base = '', version, catalog = CATALOG }) {
  return {
    labSupplier: LAB_SUPPLIER_VERSION,
    identity: labIdentity({ origin, base }),
    default: SOC_LAB_ID,
    labs: [socLab({ origin, base, version, catalog })],
  }
}

/**
 * The draft 0 file, for sites built before version 1: the SOC console's
 * entry at the top level, with "haxLab": 0. Every version of the lab
 * elements those sites carry reads it.
 */
export function draft0File({ origin, base = '', version, catalog = CATALOG }) {
  return { haxLab: 0, ...socLab({ origin, base, version, catalog }) }
}
