// The Kit origin's Tier 1 lab manifest (/.well-known/hax-lab.json,
// specs/lab-embed.md), version 1: one manifest that lists the origin's labs.
// build-pages.mjs writes it into dist/, and the tests check it.
//
// It lists the SOC console only, as `soc`. The Linux terminal and CyberChef
// are left out until phase 5 makes them speak the hax-lab protocol; until
// then they are plain (Tier 0) embeds.
//
// Adding a second lab to this manifest breaks <cyber-lab> pages saved
// without tool-lab (they get lab-needed); phase 5 serves new tools from a
// separate origin unless the spec adds a default-lab rule.
//
// Every address that gets loaded (url, versions, icon) is on `origin`, which
// is a build setting, never hard-coded: see labOrigin() below.
import { CATALOG } from '../src/data/catalog.js'
import { socGoals } from '../labs/soc/evidence.js'
import { HAX_LAB_VERSION, MANIFEST_PATH } from '../labs/shared/hax-lab-manifest.js'

export { MANIFEST_PATH }

/** Who publishes the labs: a reference link, so it may be off the lab origin. */
export const PUBLISHER = Object.freeze({ name: 'Cyber HAX Kit', url: 'https://github.com/djfusco/cyber-hax-kit' })
/** The SOC console's id in the list. Pages name it with lab="soc" (or tool-lab="soc"). */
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

/** The manifest for the Kit's origin: version 1, listing the SOC console. */
export function labManifest({ origin, base = '', version, catalog = CATALOG }) {
  return {
    haxLab: HAX_LAB_VERSION,
    publisher: { ...PUBLISHER },
    labs: [socLab({ origin, base, version, catalog })],
  }
}
