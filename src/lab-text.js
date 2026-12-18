// The pages a Kit writes for one lab today, for the newest page text
// (labs/text/, linked from the runner's update notice). Pure.

import { buildSite } from './build-site.js'
import { LAB_IDS, LAB_KIT_LAB_IDS, labSlug } from './kit.js'
import { buildLabKitSite } from './lab-kit/build.js'
import { LEVELS } from './lab-kit/lab-kit.js'

/**
 * The site pages for one lab, from the Kit that builds it: the Cyber Kit
 * Generator, or the Cybersecurity Lab Kit for the labs only it offers.
 * A computer that runs every lab, so a program lab's page is built too.
 */
export function labPages(labId, kitUrl) {
  const site = LAB_IDS.includes(labId)
    ? buildSite({ labs: [labId], ai: 'ollama', os: 'macos', memoryGb: 128, appleSilicon: true, title: 'Lab' }, { siteId: 'text', now: 0, kitUrl })
    : LAB_KIT_LAB_IDS.includes(labId)
      ? buildLabKitSite({ title: 'Lab', levels: LEVELS.map((l) => l.id), labs: [labId] }, { siteId: 'text', now: 0, kitUrl })
      : null
  if (!site) return []
  const slug = labSlug(labId)
  return site.siteJson.items.filter((i) => i.slug === slug || i.slug.startsWith(`${slug}/`)).map((i) => ({ title: i.title, html: site.files[i.location] || '' }))
}

