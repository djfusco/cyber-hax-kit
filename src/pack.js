// The Kit's no-code output as a file Kit: a plugin of `kind: pack` (HAXcms
// plugin spec, spec/07 "Kits (draft)"). Answers in, pack files out.
//
// Pure, like the builder: it runs buildSite with the wizard's default answers
// (the embeds Kit, every lab embedded, no code of its own) and turns the site
// into a HAX skeleton, the format haxcms-nodejs's generateSiteSkeleton writes
// and createSite reads: build.items with each page's HTML inline in `content`.
// scripts/build-pack.mjs writes the files to packs/<id>/, and a test checks
// that the committed pack matches a fresh build, so it never drifts from the
// wizard.

import { DEFAULT_ANSWERS, DEFAULT_LAB_OUTPUT } from './kit.js'
import { buildSite, carriesCode } from './build-site.js'
import { HAX, KIT } from './data/facts.js'
import { KIT_IDS, KIT_LICENSE, KIT_NAME } from './kit-supplier.js'
import { labPageTemplate } from './lab-page-template.js'

/** The pack's plugin id. The same id as the hosted no-code Kit it mirrors. */
export const PACK_ID = KIT_IDS.embeds
/** Generated once; never changes (plugin spec 2.1). */
export const PACK_UUID = '5c518712-d99d-4bc8-aee1-69b15292f622'
/** HAX's calendar scheme: year.month.release-in-month. */
export const PACK_VERSION = '26.12.1'
/** When this version was made. A fixed date, so a rebuild gives the same files. */
export const PACK_DATE = '2026-12-17'
export const PLUGIN_SPEC_VERSION = '0.1.0'
const SOURCE = `https://github.com/djfusco/cyber-hax-kit/tree/main/packs/${PACK_ID}`
const AUTHOR = { name: 'djfusco', url: 'https://github.com/djfusco' }
const TITLE = 'Cyber lab site'
const DESCRIPTION = 'Hands-on cyber labs: skills and missions, each embedded in its page from the Cyber HAX Kit. The site carries no code of its own.'
// The about page's picture is a PNG the zip carries in files/. A skeleton has
// no agreed way to bring its own files (build.files is a list of paths in
// json-outline-schema and a map of URLs in createSite), so the pack gives the
// picture's description as text instead.
const DIAGRAM = /<media-image source="files\/what-runs-where\.png" alt="([^"]*)" caption="[^"]*"><\/media-image>/

/** The site the pack is made from: the wizard's default answers and output. */
export function packSite(kitUrl = KIT.defaultUrl) {
  if (DEFAULT_LAB_OUTPUT !== 'embeds') throw new Error('the pack is the no-code output; DEFAULT_LAB_OUTPUT changed')
  const built = buildSite({ ...DEFAULT_ANSWERS }, { siteId: PACK_ID, now: Date.parse(`${PACK_DATE}T00:00:00Z`) / 1000, kitUrl })
  if (carriesCode(built.plan)) throw new Error('the default site carries code; a pack must not')
  return built
}

/** One skeleton item from a site.json item and its page file. */
function skeletonItem(item, html) {
  const content = item.slug === 'help/about-this-site' ? html.replace(DIAGRAM, (m, alt) => `<p>${alt}</p>`) : html
  return {
    id: item.id,
    title: item.title,
    slug: item.slug,
    order: item.order,
    parent: item.parent,
    indent: item.indent,
    content: content.replace(/\n$/, ''),
    metadata: { published: true, hideInMenu: false, tags: [] },
  }
}

/** The skeleton (registries/skeletons/<id>.json). */
export function packSkeleton(kitUrl) {
  const { siteJson, files } = packSite(kitUrl)
  const settings = siteJson.metadata.site.settings
  return {
    meta: {
      name: PACK_ID,
      machineName: PACK_ID,
      priority: 0,
      description: DESCRIPTION,
      version: PACK_VERSION,
      created: `${PACK_DATE}T00:00:00.000Z`,
      type: 'skeleton',
      sourceUrl: SOURCE,
      useCaseTitle: TITLE,
      useCaseDescription: DESCRIPTION,
      useCaseImage: `@haxtheweb/haxcms-elements/lib/theme-screenshots/theme-${HAX.theme.element}-thumb.jpg`,
      category: ['Course'],
      tags: ['cyber', 'labs', 'security'],
      attributes: [],
    },
    site: {
      name: PACK_ID,
      description: DESCRIPTION,
      theme: HAX.theme.element,
      // the site's own content licence, as the wizard sets it (HAXcms code)
      license: siteJson.license,
      settings: { ...settings },
    },
    build: {
      type: 'skeleton',
      structure: 'from-skeleton',
      items: siteJson.items.map((item) => skeletonItem(item, files[item.location])),
      files: [],
      // a Kit carries site config (json-outline-schema ENTITIES.md, "Kits carry
      // site config"): the shared lab layout, as a site-scope page template
      config: { templates: [labPageTemplate(0)] },
    },
    theme: { element: HAX.theme.element, path: HAX.theme.path, name: HAX.theme.name },
    _skeleton: { fullThemeConfig: { element: HAX.theme.element, variables: {} } },
  }
}

/** The Kit's lineage (kit-schema lineage): one entry, the pack itself. */
export function packLineage() {
  return [{
    title: `${KIT_NAME}: ${TITLE}`,
    source: SOURCE,
    author: { ...AUTHOR },
    license: { ...KIT_LICENSE },
    modified: false,
    date: PACK_DATE,
    generator: { name: `${KIT_NAME} (scripts/build-pack.mjs)`, url: 'https://github.com/djfusco/cyber-hax-kit' },
  }]
}

/** plugin.yaml, as text. Plain YAML both backends read alike (spec/02, 2.2). */
export function packManifest() {
  return `# The Cyber HAX Kit's no-code output as a file Kit. Written by
# scripts/build-pack.mjs from the wizard's own builder; do not edit by hand.
specVersion: "${PLUGIN_SPEC_VERSION}"
id: ${PACK_ID}
uuid: ${PACK_UUID}
title: ${JSON.stringify(TITLE)}
description: ${JSON.stringify(DESCRIPTION)}
version: ${PACK_VERSION}
kind: pack
category: content
tags: [cyber, labs, course]
icon: icons:verified-user
license: ${KIT_LICENSE.id}
redistribution: allowed
staticCapable: true
docs:
  readme: README.md
  agents: AGENTS.md
  help: https://github.com/djfusco/cyber-hax-kit
`
}

/** Every generated file of the pack, by path inside packs/<id>/. */
export function packFiles(kitUrl) {
  return {
    'plugin.yaml': packManifest(),
    [`registries/skeletons/${PACK_ID}.json`]: `${JSON.stringify(packSkeleton(kitUrl), null, 2)}\n`,
    'lineage.json': `${JSON.stringify(packLineage(), null, 2)}\n`,
  }
}
