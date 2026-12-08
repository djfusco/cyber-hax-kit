// The SOC console's Tier 1 manifest (/.well-known/hax-lab.json,
// specs/lab-embed.md). build-pages.mjs writes it into dist/, and the tests
// check it. Every URL in it is on `origin`, which is a build setting, never
// hard-coded: see labOrigin() below.
import { CATALOG } from '../src/data/catalog.js'
import { socGoals } from '../labs/soc/evidence.js'
import { MANIFEST_PATH } from '../labs/shared/hax-lab-manifest.js'

export { MANIFEST_PATH }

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

export function socManifest({ origin, base = '', version, catalog = CATALOG }) {
  const at = (p) => `${origin}${base}${p}`
  return {
    haxLab: 0,
    id: 'soc-console',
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
