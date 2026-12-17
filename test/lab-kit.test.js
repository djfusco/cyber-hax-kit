// The Cybersecurity Lab Kit (src/lab-kit): its answers, its schedule, the
// sites it builds (checked by HAX's own site checker), the templates they
// carry, and its entry in the supplier definition and the offer.
import test from 'node:test'
import assert from 'node:assert/strict'
import fc from 'fast-check'
import { unzipSync, strFromU8 } from '../vendor/fflate.js'
import { checker, HAX_ELEMENTS, HTML_ELEMENTS, tagsIn } from './_helpers.js'
import { zipFiles } from '../src/zip.js'
import { siteName } from '../src/build-site.js'
import { LAB_KIT_LAB_IDS as LAB_IDS, LAB_INFO, labSlug } from '../src/kit.js'
import { DEFAULTS, LABS_BY_LEVEL, LAB_KIT_ID, LAB_KIT_LISTED_NAME, LAB_KIT_NAME, LAB_KIT_PATH, LEVELS, LICENSES, MAX_WEEKS, defaultLabs, labsForLevels, normalizeAnswers, plan, schedule } from '../src/lab-kit/lab-kit.js'
import { buildLabKitSite } from '../src/lab-kit/build.js'
import { TEMPLATE_ID, TEMPLATE_INDEX, templateLocation } from '../src/lab-kit/templates.js'
import { KIT_IDS, kitSupplier } from '../src/kit-supplier.js'
import { offerMessage } from '../src/handoff.js'

const OPTS = { siteId: 'lab-kit-test', now: 1796000000 }
const ALL_LEVELS = LEVELS.map((l) => l.id)

function buildAndCheck(answers) {
  const built = buildLabKitSite(answers, OPTS)
  const folder = siteName(built.siteJson.title)
  const zip = zipFiles(built.files, folder)
  const unzipped = unzipSync(zip)
  const result = checker.checkHaxSite({ siteJson: strFromU8(unzipped[`${folder}/site.json`]), files: Object.keys(unzipped), zipBytes: zip.byteLength })
  return { ...built, result }
}

// a spread of instructors' answers
const CASES = [
  {},
  { title: 'Intro to Cybersecurity', instructor: 'A. Teacher', levels: ['beginner'], weeks: 10 },
  { title: 'Mixed levels', levels: ['beginner', 'intermediate'], weeks: 6, license: 'by' },
  { title: 'Everything', levels: ALL_LEVELS, weeks: 16, license: 'by-nc-sa' },
  { title: 'One week', levels: ALL_LEVELS, weeks: 1 },
  { title: 'Only the mission', levels: ['intermediate'], labs: ['suspicious-account'], weeks: 3 },
  { title: 'No labs picked', levels: ['beginner'], labs: [], weeks: 4 },
]

test('answers are normalised: levels, labs at those levels, weeks, title and licence', () => {
  assert.deepEqual(normalizeAnswers({}), { ...DEFAULTS, levels: [...DEFAULTS.levels] })
  assert.deepEqual(normalizeAnswers({ levels: ['advanced', 'beginner', 'nope'] }).levels, ['beginner', 'advanced'], 'in level order, unknown dropped')
  assert.deepEqual(normalizeAnswers({ levels: [] }).levels, DEFAULTS.levels, 'no level falls back to the default')
  assert.deepEqual(normalizeAnswers({ levels: ['beginner'], labs: ['suspicious-account', 'log-reading', 'x'] }).labs, ['log-reading'], 'a lab at another level is dropped')
  assert.equal(normalizeAnswers({ labs: 'log-reading' }).labs, null, 'not a list: every lab at the levels')
  assert.equal(normalizeAnswers({ weeks: 0 }).weeks, 1)
  assert.equal(normalizeAnswers({ weeks: 99 }).weeks, MAX_WEEKS)
  assert.equal(normalizeAnswers({ weeks: 'x' }).weeks, DEFAULTS.weeks)
  assert.equal(normalizeAnswers({ title: '  Cyber\n\t101  ' }).title, 'Cyber 101')
  assert.equal(normalizeAnswers({ title: 'x'.repeat(200) }).title.length, 80)
  assert.equal(normalizeAnswers({ license: 'by-nd' }).license, DEFAULTS.license, 'no-derivatives is not offered')
  for (const l of LICENSES) assert.equal(normalizeAnswers({ license: l.id }).license, l.id)
})

test('labs run easiest level first, and every lab is at a known level', () => {
  assert.deepEqual([...LABS_BY_LEVEL].sort(), [...LAB_IDS].sort())
  const rank = (id) => ALL_LEVELS.indexOf(LAB_INFO[id].level)
  for (let i = 1; i < LABS_BY_LEVEL.length; i++) assert.ok(rank(LABS_BY_LEVEL[i - 1]) <= rank(LABS_BY_LEVEL[i]))
  for (const id of LAB_IDS) assert.ok(ALL_LEVELS.includes(LAB_INFO[id].level), id)
  assert.deepEqual(labsForLevels(ALL_LEVELS), LABS_BY_LEVEL)
})

test('property: the schedule has every lab once, in order, with week 1 for orientation', () => {
  fc.assert(fc.property(fc.subarray(LABS_BY_LEVEL), fc.integer({ min: 1, max: MAX_WEEKS }), (labs, weeks) => {
    const s = schedule(labs, weeks)
    assert.equal(s.length, weeks)
    assert.deepEqual(s.map((w) => w.week), Array.from({ length: weeks }, (_, i) => i + 1))
    assert.deepEqual(s.flatMap((w) => w.labs), labs, 'every lab once, in order')
    if (weeks > 1) {
      assert.equal(s[0].orientation, true)
      assert.deepEqual(s[0].labs, [], 'no lab in the orientation week')
      if (labs.length <= weeks - 1) for (const w of s) assert.ok(w.labs.length <= 1, 'one lab a week when they fit')
    } else assert.equal(s[0].orientation, false)
  }))
})

test('every site passes HAX\'s own site checker, and its pages and parents line up', () => {
  for (const answers of CASES) {
    const { result, siteJson, files } = buildAndCheck(answers)
    assert.equal(result.ok, true, `${answers.title}: ${JSON.stringify(result.problems)}`)
    const ids = new Set(siteJson.items.map((i) => i.id))
    const slugs = siteJson.items.map((i) => i.slug)
    assert.equal(new Set(slugs).size, slugs.length, 'slugs are unique')
    for (const item of siteJson.items) {
      assert.ok(files[item.location], `${item.slug} has its page`)
      if (item.parent) assert.ok(ids.has(item.parent), `${item.slug}'s parent exists`)
    }
    assert.equal(siteJson.metadata.generator.name, LAB_KIT_NAME)
    assert.equal(siteJson.metadata.theme.element, 'clean-one', 'a side-menu course theme')
    assert.ok(siteJson.items.filter((i) => !i.parent).length <= 8, 'a short top-level menu')
    assert.ok(LICENSES.some((l) => l.id === siteJson.license))
  }
})

test('a site carries no code: no custom build, no scripts, only HAX and plain HTML elements', () => {
  for (const answers of CASES) {
    const { files } = buildLabKitSite(answers, OPTS)
    assert.ok(!Object.keys(files).some((f) => f.startsWith('custom/')), 'no custom/ folder')
    for (const [file, body] of Object.entries(files)) {
      if (!file.endsWith('.html')) continue
      assert.doesNotMatch(body, /<script|\son[a-z]+=|javascript:/i, `${file}: no script`)
      for (const tag of tagsIn(body)) assert.ok(HAX_ELEMENTS.has(tag) || HTML_ELEMENTS.has(tag), `${file}: <${tag}> is HAX or plain HTML`)
    }
  }
})

test('every link between pages goes to a page in the site', () => {
  for (const answers of CASES) {
    const { files, siteJson } = buildLabKitSite(answers, OPTS)
    const slugs = new Set(siteJson.items.map((i) => i.slug))
    for (const item of siteJson.items) {
      const body = files[item.location]
      const targets = [...body.matchAll(/<a href="([^"]+)"/g), ...body.matchAll(/<simple-cta link="([^"]+)"/g)].map((m) => m[1]).filter((u) => !/^[a-z]+:/.test(u))
      for (const t of targets) assert.ok(slugs.has(t), `${answers.title || 'default'} ${item.slug} links to ${t}, which is not a page`)
    }
  }
})

test('the plan has exactly the labs asked for, and a page for each', () => {
  const p = plan({ levels: ['beginner', 'intermediate'] })
  assert.deepEqual(p.labs, defaultLabs(['beginner', 'intermediate']), 'no labs picked: every lab at the levels that needs nothing installed')
  assert.ok(labsForLevels(['beginner']).includes('tcp-handshake-wireshark') && !p.labs.includes('tcp-handshake-wireshark'), 'a program lab is offered, but picked by hand')
  assert.ok(plan({ levels: ['beginner'], labs: ['tcp-handshake-wireshark'] }).labs.includes('tcp-handshake-wireshark'))
  const { siteJson } = buildLabKitSite({ levels: ['intermediate'], labs: ['suspicious-account'] }, OPTS)
  const slugs = siteJson.items.map((i) => i.slug)
  assert.ok(slugs.includes(labSlug('suspicious-account')))
  assert.ok(!slugs.includes('skills'), 'no Skills section without a skill')
  for (const id of LAB_IDS) if (id !== 'suspicious-account') assert.ok(!slugs.includes(labSlug(id)), id)
  const none = buildLabKitSite({ labs: [] }, OPTS).siteJson.items.map((i) => i.slug)
  assert.ok(!none.includes('ai-settings') && !none.includes('help/ai-choices'), 'no AI pages without a lab that uses AI')
})

test('AI starts off in every lab, so each student chooses their own', () => {
  const { files } = buildLabKitSite({ levels: ALL_LEVELS }, OPTS)
  const runners = Object.values(files).flatMap((b) => [...String(b).matchAll(/labs\/runner\/\?([^"]+)"/g)].map((m) => new URLSearchParams(m[1].replace(/&amp;/g, '&'))))
  assert.ok(runners.length >= LAB_IDS.length)
  for (const q of runners) if (q.has('ai')) assert.equal(q.get('ai'), 'none', q.toString())
})

test('the templates are site-scope template records, one per lab in the Kit plus the pieces', () => {
  const { files, plan: p } = buildLabKitSite({ levels: ['beginner'], labs: ['log-reading'] }, OPTS)
  const index = JSON.parse(files[TEMPLATE_INDEX])
  assert.ok(files[TEMPLATE_INDEX].endsWith('}\n'), 'one trailing newline')
  assert.deepEqual(Object.keys(index), ['items'])
  const ids = index.items.map((i) => i.id)
  assert.equal(new Set(ids).size, ids.length, 'unique ids')
  for (const id of LAB_IDS) assert.ok(ids.includes(`cyber-lab-${id}`), `every lab is a template, chosen or not: ${id}`)
  assert.ok(p.labs.length < LAB_IDS.length, 'the test site has fewer labs than the Kit')
  index.items.forEach((item, i) => {
    assert.deepEqual(Object.keys(item), ['id', 'title', 'location', 'order', 'metadata'], 'exactly these fields, in this order')
    assert.match(item.id, TEMPLATE_ID)
    assert.equal(item.location, templateLocation(item.id))
    assert.equal(item.order, i)
    assert.ok(item.title.length >= 1 && item.title.length <= 200)
    assert.ok(['page', 'area'].includes(item.metadata.templateType))
    for (const k of Object.keys(item.metadata)) assert.ok(['templateType', 'description', 'tags', 'designSystem', 'author'].includes(k), k)
    const body = files[`_config/${item.location}`]
    assert.ok(body && body.length > 0 && Buffer.byteLength(body) <= 1048576, `${item.id} has its HTML`)
  })
  const configFiles = Object.keys(files).filter((f) => f.startsWith('_config/'))
  for (const f of configFiles) assert.ok(f === TEMPLATE_INDEX || /^_config\/templates\/[A-Za-z0-9][A-Za-z0-9_-]*\.html$/.test(f), `only what a zip import reads: ${f}`)
})

test('the supplier lists the Lab Kit, with no code, at its own page on the Kit origin', () => {
  for (const base of ['https://cyber-hax-kit.vercel.app/', 'http://127.0.0.1:5173/', 'https://example.github.io/kit/']) {
    const kit = kitSupplier(base).kits.find((k) => k.id === KIT_IDS.labKit)
    assert.equal(kit.id, LAB_KIT_ID)
    assert.equal(kit.name, LAB_KIT_LISTED_NAME, 'Make shows it as "Cybersecurity Lab Kit"')
    assert.equal(kit.includes.customCode, false)
    assert.equal(kit.url, new URL(LAB_KIT_PATH, base).href)
  }
})

test('the Lab Kit\'s offer names its own Kit and lineage, and refuses a Kit on another origin', () => {
  const kitBase = 'https://cyber-hax-kit.vercel.app/'
  const kit = { id: LAB_KIT_ID, name: LAB_KIT_NAME, url: new URL(LAB_KIT_PATH, kitBase).href }
  const offer = offerMessage({ title: 'Intro to Cyber', size: 1234, kitBase, generator: { name: LAB_KIT_NAME, url: kit.url }, date: Date.UTC(2026, 11, 16), customCode: false, kit })
  assert.equal(offer.kit.id, LAB_KIT_ID)
  assert.equal(offer.kit.supplier, 'https://cyber-hax-kit.vercel.app/.well-known/kit-supplier.json')
  assert.equal(offer.lineage.at(-1).source, kit.url)
  assert.equal(offer.lineage.at(-1).author.name, LAB_KIT_NAME)
  assert.equal(offer.lineage.at(-1).kit.id, LAB_KIT_ID)
  assert.throws(() => offerMessage({ title: 'x', size: 1, kitBase, generator: { name: 'x', url: kitBase }, date: 0, customCode: false, kit: { ...kit, url: 'https://evil.example/lab-kit/' } }), /origin/)
})

test('the written labs are in the Lab Kit only; the Cyber Kit Generator keeps its own, plus the program labs', async () => {
  const { LAB_IDS: GENERATOR_IDS } = await import('../src/kit.js')
  const only = ['spotting-phishing', 'passwords-and-hashing', 'incident-response-tabletop']
  for (const id of only) {
    assert.ok(LAB_IDS.includes(id), `${id} is in the Lab Kit`)
    assert.ok(!GENERATOR_IDS.includes(id), `${id} is not in the generator`)
  }
  const { KIT_OWN_LABS } = await import('../src/kit.js')
  // labs added by pull request are in both Kits; the kit's own keep their places
  assert.deepEqual([...GENERATOR_IDS].filter((id) => KIT_OWN_LABS.includes(id)).sort(), ['crypto-basics', 'dispatch-bin', 'linux-file-permissions', 'log-reading', 'real-splunk-lab', 'suspicious-account', 'tcp-handshake-wireshark'])
  assert.ok(LAB_IDS.includes('tcp-handshake-wireshark'), 'the Wireshark lab is in both Kits')
  assert.ok(!LAB_IDS.includes('real-splunk-lab'), 'the real Splunk lab needs the generator\'s setup pages, so it is not in the Lab Kit')
  assert.deepEqual(LEVELS.map((l) => labsForLevels([l.id]).length > 0), [true, true, true], 'every level has a lab')
  const { validateCatalog } = await import('../labs/shared/catalog-validate.js')
  const { CATALOG } = await import('../src/data/catalog.js')
  const lab = { ...CATALOG.find((l) => l.id === 'spotting-phishing'), kits: ['somewhere-else'] }
  const problems = await validateCatalog([lab], { builtinPages: ['phishing'], datasets: [] })
  assert.ok(problems.some((x) => /kits must be/.test(x.problem)), 'an unknown Kit is refused')
})

test('a lab page whose AI may be local Ollama allows apps on this computer; nothing else does', async () => {
  const { labById } = await import('../src/kit.js')
  const { files } = buildLabKitSite({ levels: ALL_LEVELS, weeks: 10 }, OPTS)
  const frames = Object.entries(files).filter(([p]) => p.endsWith('.html')).flatMap(([, c]) => [...c.matchAll(/<iframe-loader source="([^"]+)"[^>]*>/g)].map((m) => ({ src: m[1], local: /\slocal-network[\s>]/.test(m[0]) })))
  assert.ok(frames.length)
  for (const f of frames) {
    const id = f.src.includes('/labs/runner/') ? new URL(f.src).searchParams.get('lab') : null
    const wants = id ? Boolean(labById(id).ai_part) : f.src.includes('/labs/settings/')
    assert.equal(f.local, wants, `${f.src}: local network ${wants ? 'on' : 'off'}`)
  }
  assert.ok(frames.some((f) => f.local), 'the Linux labs ask')
  assert.ok(frames.some((f) => !f.local), 'labs without AI do not')
})
