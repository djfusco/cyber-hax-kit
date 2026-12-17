// Phase 1, one lab page, one standard: the library entry in lab.yaml
// (connection, needs, version, author, license), the shared lab layout as a
// page template, the Wireshark lab and its capture, the "Nothing to install"
// filter, and that sites made before keep working.
//
// Property tests follow PRAW 4e5b2533 (untrusted input, fixed seeds): set
// FUZZ_SEED / FUZZ_RUNS to hunt.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import zlib from 'node:zlib'
import { createHash } from 'node:crypto'
import yaml from 'js-yaml'
import fc from 'fast-check'
import { CATALOG } from '../src/data/catalog.js'
import { EXERCISES } from '../src/data/exercises.js'
import { CONNECTIONS as VALID_CONNECTIONS, GOAL_ID, LAB_LICENSES, LIMITS, libraryProblems, lineageProblems, plainTextProblem, readLabYaml, validateCatalog } from '../labs/shared/catalog-validate.js'
import { CONNECTIONS, DOCKER_LAB_ID, KIT_OWN_LABS, LAB_IDS, LAB_INFO, LAB_KIT_LAB_IDS, labSlug, needsText, nothingToInstall, plan } from '../src/kit.js'
import { buildSite, outline } from '../src/build-site.js'
import { buildLabKitSite } from '../src/lab-kit/build.js'
import { TEMPLATE_INDEX } from '../src/lab-kit/templates.js'
import { LAB_PAGE_TEMPLATE_FILE, LAB_PAGE_TEMPLATE_ID, labPageTemplate, labPageTemplateHtml } from '../src/lab-page-template.js'
import { packSkeleton } from '../src/pack.js'
import { HANDSHAKE, handshakePcap, readHandshakePcap } from '../labs/programs/tcp-handshake-wireshark/pcap.js'
import { answerForms, answerHash, normalizeAnswer, tokens } from '../labs/shared/hash.js'
import { decideDeterministic } from '../labs/shared/assess.js'
import { RUNNER_LAYOUT, readRunnerAddress, runnerAddress, showsLabText } from '../labs/shared/runner-address.js'
import { applyInstallFilter } from '../wizard/lab-filter.js'
import { HAX_ELEMENTS, HTML_ELEMENTS, buildAndCheck, tagsIn } from './_helpers.js'

const fuzzConfig = (seed) => ({ seed: Number(process.env.FUZZ_SEED || seed), numRuns: Number(process.env.FUZZ_RUNS || 200) })
const KNOWN = { builtinPages: ['linux-files', 'log-reading', 'crypto-basics', 'soc-ai', 'phishing', 'passwords', 'tabletop', 'tcp-handshake', 'real-splunk'], datasets: ['suspicious-account'] }
const ENTRY = { connection: 'program', needs: ['Wireshark, free from wireshark.org'], version: 1, author: 'djfusco', license: 'Apache-2.0', tool: 'none' }
const lab = (id) => structuredClone(CATALOG.find((l) => l.id === id))

// ---------------------------------------------------------------- the library entry

test('every catalog lab has a valid library entry, honest about its tool and its lineage', () => {
  for (const l of CATALOG) {
    assert.deepEqual(libraryProblems(l), [], l.id)
    assert.ok(VALID_CONNECTIONS.includes(l.connection), l.id)
    assert.equal(l.version, 1, `${l.id}: every lab starts at version 1`)
    assert.deepEqual(lineageProblems(l, EXERCISES[l.id].lineage), [], `${l.id}: author and license match lineage.json`)
    if (l.tool !== 'none') assert.equal(l.connection, 'window', `${l.id}: a web tool in the page`)
  }
  assert.equal(LAB_INFO['tcp-handshake-wireshark'].connection, 'program')
  assert.equal(LAB_INFO[DOCKER_LAB_ID].connection, 'program')
  assert.equal(LAB_INFO['log-reading'].connection, 'page')
})

test('the library entry: each field gets a plain-language problem', () => {
  const ok = (patch) => libraryProblems({ ...ENTRY, ...patch })
  assert.deepEqual(ok({}), [])
  assert.deepEqual(ok({ connection: 'page', needs: [] }), [], 'a page lab may need nothing but a browser')
  const one = (patch, re) => {
    const p = ok(patch)
    assert.equal(p.length, 1, `${JSON.stringify(patch)}: ${p.join(' | ')}`)
    assert.match(p[0], re)
  }
  one({ connection: undefined }, /^connection is missing. Say how the lab reaches its tool/)
  one({ connection: 'iframe' }, /connection "iframe" is not one of page, window or program/)
  one({ connection: 'window' }, /connection is window, but the lab has no tool in the page/)
  one({ connection: 'page', tool: 'soc' }, /makes it a window lab/)
  one({ needs: 'Wireshark' }, /needs must be a list of short lines/)
  one({ needs: [] }, /a program lab .* must say what to install/)
  one({ needs: ['Wireshark', 'wireshark'] }, /the same line twice/)
  one({ needs: ['Wire\nshark'] }, /needs line 1 holds a control character/)
  one({ needs: ['ok', 'Wire\u202eshark'] }, /needs line 2 holds a hidden character that changes the text direction/)
  one({ needs: ['Wire\u200bshark'] }, /zero-width/)
  one({ needs: ['x'.repeat(LIMITS.need + 1)] }, /too long \(121 characters; keep it to 120\)/)
  one({ needs: [3] }, /needs line 1 must be text, not 3/)
  one({ needs: Array.from({ length: 11 }, (_, i) => `need ${i}`) }, /needs has 11 lines; keep it to 10/)
  one({ version: 0 }, /version must be a whole number from 1 to 1000 \(found 0\)/)
  one({ version: 1001 }, /from 1 to 1000 \(found 1001\)/)
  one({ version: '1' }, /found "1"/)
  one({ version: 1.5 }, /version must be a whole number/)
  one({ author: '' }, /author is empty/)
  one({ author: ' djfusco' }, /author starts or ends with spaces/)
  one({ license: 'GPL-3.0' }, /license "GPL-3.0" is not one the library takes. Use one of: Apache-2.0/)
  one({ license: 'CC-BY-ND-4.0' }, /forbids changes/)
  one({ license: 'apache-2.0' }, /spelled exactly/)
  const missing = libraryProblems({ tool: 'none' })
  for (const re of [/connection is missing/, /needs is missing/, /version is missing. A new lab starts at version: 1/, /author is missing/, /license is missing/]) assert.ok(missing.some((x) => re.test(x)), re)
  assert.match(libraryProblems(null)[0], /is not a lab/)
  assert.match(libraryProblems([])[0], /is not a lab/)
})

test('build-catalog stops on a broken entry, and names the lab', async () => {
  const broken = { ...lab('log-reading'), connection: 'window', license: 'CC-BY-NC-ND-4.0' }
  const problems = (await validateCatalog([broken], KNOWN)).map((p) => `${p.lab}: ${p.problem}`)
  assert.ok(problems.some((p) => /^log-reading: connection is window/.test(p)), problems.join('\n'))
  assert.ok(problems.some((p) => /^log-reading: license "CC-BY-NC-ND-4.0" forbids changes/.test(p)))
  assert.deepEqual(lineageProblems({ author: 'someone', license: 'MIT' }, EXERCISES['log-reading'].lineage), [
    'license in lab.yaml (MIT) differs from lineage.json (Apache-2.0). Make them the same.',
    'author in lab.yaml (someone) differs from lineage.json (djfusco). Make them the same.',
  ])
  assert.deepEqual(lineageProblems(ENTRY, []), ['lineage.json must be a list with at least one entry'])
})

test('lab.yaml is read as untrusted text: JSON types only, a size cap, plain errors', () => {
  const good = readLabYaml(fs.readFileSync(new URL('../catalog/skills/tcp-handshake-wireshark/lab.yaml', import.meta.url), 'utf8'), yaml)
  assert.equal(good.problem, '')
  assert.equal(good.lab.id, 'tcp-handshake-wireshark')
  assert.match(readLabYaml('id: [unclosed', yaml).problem, /^is not valid YAML near line \d+: .*Check the indentation/)
  assert.match(readLabYaml('- a\n- b\n', yaml).problem, /not a list or a single value/)
  assert.match(readLabYaml('just words', yaml).problem, /not a list or a single value/)
  assert.match(readLabYaml('x'.repeat(100001), yaml).problem, /too long/)
  assert.match(readLabYaml(42, yaml).problem, /not text/)
  // no YAML-only types: a date stays text, a custom tag is refused
  assert.equal(typeof readLabYaml('id: x\ndate: 2026-12-17\n', yaml).lab.date, 'string')
  assert.match(readLabYaml('id: !!js/function "x"\n', yaml).problem, /not valid YAML/)
})

test('plain text: what lab-schema refuses, refused here too', () => {
  for (const bad of ['', '   ', 'a\tb', 'a\u0000', 'a\u007f', 'a\u0085', 'a\u061cb', 'a\u200fb', 'a\u2066b', 'a\u200db', 'a\ufeff', 'a\ud800b', 'b\udc00']) assert.notEqual(plainTextProblem(bad, 50), '', JSON.stringify(bad))
  for (const ok of ['Wireshark, free from wireshark.org', 'Docker Desktop (16 GB)', 'Ünïcödé ok', 'emoji 🙂 ok']) assert.equal(plainTextProblem(ok, 50), '', ok)
})

test('goal ids follow lab-schema: letters, digits, _ and -', () => {
  for (const id of ['open-capture', 'syn-ack-packet', 'attacker_ip', 'a', '9lives']) assert.ok(GOAL_ID.test(id), id)
  for (const id of ['', '-x', '_x', 'A', 'a.b', 'x'.repeat(65), 'a b']) assert.ok(!GOAL_ID.test(id), id)
})

// fast-check: the parser and the validator, on anything
const anyValue = fc.oneof(fc.jsonValue(), fc.constant(undefined), fc.constant(null), fc.string(), fc.integer(), fc.double(), fc.array(fc.oneof(fc.string(), fc.integer(), fc.constant(null))))
const nastyText = fc.oneof(
  fc.string({ maxLength: 200 }),
  fc.string({ unit: 'binary', maxLength: 200 }),
  fc.constantFrom('\u202e', '\u200b', '\u0000', '\ud800', '\n', 'Apache-2.0', 'program', '__proto__', 'constructor'),
)

test('property: readLabYaml never throws, and returns a lab or one plain problem', () => {
  const docs = fc.oneof(
    fc.string({ maxLength: 400 }),
    fc.string({ unit: 'binary', maxLength: 400 }),
    fc.jsonValue().map((v) => yaml.dump(v)),
    fc.dictionary(fc.oneof(fc.constantFrom('connection', 'needs', 'version', 'author', 'license', '__proto__'), fc.string({ maxLength: 12 })), anyValue.filter((v) => v !== undefined)).map((o) => yaml.dump(o)),
    fc.constantFrom('!!js/regexp /x/', '&a [*a]', '? [a]\n: b', 'a: !!binary aGk=', '%YAML 1.2\n---\na: 1', 'a: 1\na: 2'),
  )
  fc.assert(fc.property(docs, (text) => {
    const r = readLabYaml(text, yaml)
    assert.equal(typeof r.problem, 'string')
    if (r.problem) {
      assert.equal(r.lab, null)
      assert.ok(!/\n\s+at /.test(r.problem), 'no stack trace')
    } else {
      assert.ok(r.lab && typeof r.lab === 'object' && !Array.isArray(r.lab))
      assert.equal(Object.prototype.polluted, undefined)
      assert.ok(Array.isArray(libraryProblems(r.lab)))
    }
  }), fuzzConfig(20261217))
})

test('property: libraryProblems never throws, always returns plain strings, and accepts only valid entries', () => {
  const field = fc.record({
    connection: fc.oneof(fc.constantFrom(...VALID_CONNECTIONS), anyValue),
    needs: fc.oneof(fc.array(fc.oneof(nastyText, fc.constantFrom('Wireshark', 'Docker Desktop')), { maxLength: 12 }), anyValue),
    version: fc.oneof(fc.integer({ min: -5, max: 2000 }), anyValue),
    author: fc.oneof(nastyText, anyValue),
    license: fc.oneof(fc.constantFrom(...Object.keys(LAB_LICENSES), 'GPL-3.0', 'CC-BY-ND-4.0'), anyValue),
    tool: fc.constantFrom('terminal', 'soc', 'cyberchef', 'none'),
  }, { requiredKeys: [] })
  fc.assert(fc.property(field, (entry) => {
    const problems = libraryProblems(entry)
    assert.ok(Array.isArray(problems))
    for (const p of problems) assert.ok(typeof p === 'string' && p.length > 0 && p.length < 600 && !/undefined\b.*undefined/.test(p), p)
    // valid exactly when every rule holds
    const valid = VALID_CONNECTIONS.includes(entry.connection)
      // a missing or unknown tool is the catalog validator's problem (tool must be one of ...), not this one's
      && (entry.tool === undefined || (entry.tool === 'none' ? ['page', 'program'] : ['window']).includes(entry.connection))
      && Array.isArray(entry.needs) && entry.needs.length <= LIMITS.needs
      && entry.needs.every((n) => typeof n === 'string' && plainTextProblem(n, LIMITS.need) === '')
      && new Set(entry.needs.map((n) => n.trim().toLowerCase())).size === entry.needs.length
      && !(entry.connection === 'program' && entry.needs.length === 0)
      && Number.isInteger(entry.version) && entry.version >= 1 && entry.version <= LIMITS.version
      && typeof entry.author === 'string' && plainTextProblem(entry.author, LIMITS.author) === ''
      && Object.hasOwn(LAB_LICENSES, entry.license)
    assert.equal(problems.length === 0, valid, `${JSON.stringify(entry)} -> ${problems.join(' | ')}`)
  }), fuzzConfig(42533))
})

test('property: one bad field in a good entry is always caught, and named', () => {
  const bad = fc.oneof(
    fc.record({ k: fc.constant('connection'), v: fc.oneof(fc.string(), fc.integer(), fc.constant(null)).filter((v) => !VALID_CONNECTIONS.includes(v)) }),
    fc.record({ k: fc.constant('version'), v: fc.oneof(fc.integer({ max: 0 }), fc.double({ noInteger: true }), fc.string()) }),
    fc.record({ k: fc.constant('license'), v: fc.string().filter((v) => !Object.hasOwn(LAB_LICENSES, v)) }),
    fc.record({ k: fc.constant('author'), v: fc.oneof(fc.constant(''), fc.constantFrom('a\u202e', 'a\n', ' a'), fc.integer()) }),
    fc.record({ k: fc.constant('needs'), v: fc.oneof(fc.constant([]), fc.string(), fc.constant([1]), fc.constant(['a\u200b'])) }),
  )
  fc.assert(fc.property(bad, ({ k, v }) => {
    const problems = libraryProblems({ ...ENTRY, [k]: v })
    assert.ok(problems.length > 0, `${k}=${JSON.stringify(v)}`)
    assert.ok(problems.some((p) => p.includes(k === 'needs' && Array.isArray(v) && !v.length ? 'program lab' : k)), problems.join(' | '))
  }), fuzzConfig(186))
})

// ---------------------------------------------------------------- the shared layout and its template

const SECTIONS = ['<h2>What you need</h2>', '<h2>The lab</h2>', '<h2>Briefing and steps</h2>', '<h2>Hints</h2>', '<h2>Look back</h2>']

test('every lab page in both Kits has the shared layout, in order, in native HAX only', () => {
  const pages = [
    ...outline(plan({ labs: LAB_IDS, memoryGb: 16, ai: 'openrouter' })).flatMap((n) => n.children),
    ...(() => { const { files, siteJson } = buildLabKitSite({ levels: ['beginner', 'intermediate', 'advanced'], labs: LAB_KIT_LAB_IDS }, { siteId: 's', now: 1 }); return siteJson.items.map((i) => ({ slug: i.slug, html: files[i.location] })) })(),
  ].filter((n) => /^(skills|missions)\//.test(n.slug))
  assert.ok(pages.length >= LAB_IDS.length + LAB_KIT_LAB_IDS.length - 2)
  for (const { slug, html } of pages) {
    const at = SECTIONS.map((s) => html.indexOf(s))
    assert.ok(at.every((x, i) => x > 0 && (i === 0 || x > at[i - 1])), `${slug}: ${SECTIONS.filter((s, i) => at[i] < 0).join(', ') || 'out of order'}`)
    for (const tag of tagsIn(html)) assert.ok(HAX_ELEMENTS.has(tag) || HTML_ELEMENTS.has(tag), `${slug}: <${tag}> is native HAX or HTML`)
    // in the default site, only the runner (tool, goals, progress check) is in a frame
    // (and a web tool on its own site, tool: web, at the address its lab.yaml declares)
    const frames = [...html.matchAll(/<iframe-loader source="([^"]+)"/g)].map((m) => m[1])
    const own = CATALOG.find((l) => l.id === slug.split('/')[1])
    const web = own && own.tool === 'web' ? [own.tool_url.replace(/&/g, '&amp;')] : []
    assert.equal(frames.length, 1 + web.length, slug)
    assert.match(frames.at(-1), /\/labs\/runner\/\?lab=/, slug)
    assert.deepEqual(frames.slice(0, -1), web, `${slug}: only its own declared tool`)
  }
})

test('the template: a valid site-scope record, native only, the same as its file, in both Kits and the pack', () => {
  const t = labPageTemplate(3)
  assert.deepEqual(Object.keys(t), ['id', 'title', 'order', 'metadata', 'content'])
  assert.equal(t.id, LAB_PAGE_TEMPLATE_ID)
  assert.equal(t.order, 3)
  assert.equal(t.metadata.templateType, 'page')
  assert.ok(t.metadata.description.length <= 500)
  for (const k of Object.keys(t.metadata)) assert.ok(['templateType', 'description', 'tags', 'designSystem', 'author'].includes(k), k)
  for (const tag of tagsIn(t.content)) assert.ok(HAX_ELEMENTS.has(tag) || HTML_ELEMENTS.has(tag), `<${tag}>`)
  assert.ok(!/<iframe|<script|<style|\son[a-z]+=|style="/i.test(t.content), 'no frame, code or styles')
  const at = SECTIONS.map((s) => t.content.indexOf(s))
  assert.ok(at.every((x, i) => x > 0 && (i === 0 || x > at[i - 1])), 'the same sections, in the same order, as the lab pages')
  assert.ok(t.content.includes('<h2>Check your understanding</h2>'))
  assert.equal(fs.readFileSync(new URL(`../${LAB_PAGE_TEMPLATE_FILE}`, import.meta.url), 'utf8'), labPageTemplateHtml(), 'run npm run build:pack')
  // the Cyber HAX Kit's sites, the Lab Kit's sites and the file Kit all carry it
  const gen = buildSite({ labs: ['log-reading'] }, { siteId: 's', now: 1 }).files
  const lk = buildLabKitSite({ levels: ['beginner'] }, { siteId: 's', now: 1 }).files
  for (const files of [gen, lk]) {
    assert.ok(JSON.parse(files[TEMPLATE_INDEX]).items.some((i) => i.id === LAB_PAGE_TEMPLATE_ID && i.location === `templates/${LAB_PAGE_TEMPLATE_ID}.html`))
    assert.equal(files[`_config/templates/${LAB_PAGE_TEMPLATE_ID}.html`], labPageTemplateHtml())
  }
  assert.deepEqual(packSkeleton().build.config.templates.map((x) => x.id), [LAB_PAGE_TEMPLATE_ID])
  // HAX's own checker is happy with a site carrying it
  const { result } = buildAndCheck({ labs: ['log-reading'] })
  assert.equal(result.ok, true, JSON.stringify(result.problems))
})

// ---------------------------------------------------------------- the Wireshark lab

const PCAP = new URL('../labs/programs/tcp-handshake-wireshark/tcp-handshake.pcap', import.meta.url)
const DOC = /^(192\.0\.2|198\.51\.100|203\.0\.113)\.\d{1,3}$/

test('the committed capture is exactly what its script makes', () => {
  assert.deepEqual(new Uint8Array(fs.readFileSync(PCAP)), handshakePcap(), 'run node scripts/make-handshake-pcap.mjs')
  assert.deepEqual(handshakePcap(), handshakePcap(), 'the same bytes every time')
})

test('the capture is one TCP handshake between documentation addresses, every checksum right', () => {
  const pk = readHandshakePcap(fs.readFileSync(PCAP))
  assert.equal(pk.length, 3)
  assert.deepEqual(pk.map((x) => x.flags), [0x02, 0x12, 0x10], 'SYN, SYN-ACK, ACK')
  for (const x of pk) {
    assert.match(x.src, DOC)
    assert.match(x.dst, DOC)
    assert.ok(x.ipChecksumOk && x.tcpChecksumOk)
  }
  assert.deepEqual([pk[0].src, pk[0].sport], [pk[2].src, pk[2].sport], 'the client opens and confirms')
  assert.deepEqual([pk[1].src, pk[1].dst, pk[1].sport, pk[1].dport], [pk[0].dst, pk[0].src, pk[0].dport, pk[0].sport], 'the server answers')
  assert.ok(pk[0].time < pk[1].time && pk[1].time < pk[2].time)
  // a changed value changes the bytes, so the test above would catch a hand edit
  assert.notDeepEqual(handshakePcap({ ...HANDSHAKE, client: { ...HANDSHAKE.client, port: HANDSHAKE.client.port + 1 } }), handshakePcap())
})

test('the Wireshark lab: its contract ids, answers checked by hash from the capture, and a page that links, never frames', async () => {
  const l = lab('tcp-handshake-wireshark')
  assert.equal(l.title, 'Recognize a TCP handshake in Wireshark')
  assert.deepEqual([l.connection, l.version], ['program', 1])
  assert.deepEqual(l.goals.map((g) => g.id), ['open-capture', 'syn-ack-packet', 'client-port', 'server-address'])
  for (const g of l.goals) assert.ok(g.evidence === 'answer' && g.answer_sha256.length > 0, g.id)
  // the answers are what the capture holds, so the hashes stay right if the script changes
  const pk = readHandshakePcap(handshakePcap())
  const ok = async (goal, answer) => l.goals.find((g) => g.id === goal).answer_sha256.includes(await answerHash(l.id, answer))
  assert.ok(await ok('open-capture', String(pk.length)))
  assert.ok(await ok('syn-ack-packet', String(pk.findIndex((x) => x.flags === 0x12) + 1)))
  assert.ok(await ok('client-port', String(pk[0].sport)))
  assert.ok(await ok('server-address', pk[0].dst))
  assert.ok(!(await ok('server-address', pk[0].src)), 'the client is not the server')
  // in both Kits
  assert.ok(LAB_IDS.includes(l.id) && LAB_KIT_LAB_IDS.includes(l.id))
  const kitUrl = 'https://k.test/'
  const page = buildSite({ labs: [l.id] }, { siteId: 's', now: 1, kitUrl })
  const html = page.files[page.siteJson.items.find((i) => i.slug === labSlug(l.id)).location]
  assert.ok(html.includes(`href="${kitUrl}labs/programs/tcp-handshake-wireshark/tcp-handshake.pcap"`), 'the capture downloads from the Kit')
  assert.ok(html.includes('href="https://www.wireshark.org/download.html"'), 'links to Wireshark')
  const frames = [...html.matchAll(/<iframe-loader source="([^"]+)"/g)].map((m) => m[1])
  assert.deepEqual(frames, [`${kitUrl}labs/runner/?lab=tcp-handshake-wireshark&amp;layout=shared`], 'only the runner (goals and check) is framed')
  assert.ok(!html.includes(HANDSHAKE.server.ip.join('.')) && !html.includes(String(HANDSHAKE.client.port)), 'no answer in the page')
})

// ---------------------------------------------------------------- Splunk in Docker

test('the real Splunk lab is a program lab in the library, and its setup pages keep their addresses', () => {
  const l = lab(DOCKER_LAB_ID)
  assert.deepEqual([l.connection, l.tool, l.kits], ['program', 'none', ['cyber-kit-generator']])
  assert.ok(l.needs.some((n) => /Docker Desktop/.test(n)))
  const slugs = (a) => buildSite(a, { siteId: 's', now: 1 }).siteJson.items.map((i) => i.slug)
  const setup = ['real-splunk-lab', 'real-splunk-lab/install-the-tools', 'real-splunk-lab/get-and-configure', 'real-splunk-lab/start-and-check', 'real-splunk-lab/controls', 'help/docker']
  // chosen as a lab, or (an answer set from before) as docker: true with the mission
  for (const a of [{ labs: [DOCKER_LAB_ID] }, { labs: ['suspicious-account'], docker: true }]) {
    const s = slugs({ ...a, ai: 'openrouter', memoryGb: 16, os: 'macos' })
    for (const x of [...setup, labSlug(DOCKER_LAB_ID)]) assert.ok(s.includes(x), x)
  }
  const { files, siteJson } = buildSite({ labs: [DOCKER_LAB_ID], ai: 'openrouter', memoryGb: 16 }, { siteId: 's', now: 1 })
  const html = files[siteJson.items.find((i) => i.slug === labSlug(DOCKER_LAB_ID)).location]
  assert.ok(html.includes('<a href="real-splunk-lab">Real Splunk lab</a>'), 'the lab page links to its setup pages')
  assert.ok(html.includes('href="http://localhost:8000"'), 'and to Splunk Web, never framing it')
  assert.ok(!/<iframe-loader source="http:\/\/localhost/.test(html))
})

// ---------------------------------------------------------------- the pickers

test('needs and connections, as the pickers show them', () => {
  assert.equal(needsText('log-reading'), 'Needs: a web browser, nothing to install.')
  assert.match(needsText('tcp-handshake-wireshark'), /^Needs: Wireshark, free from wireshark\.org/)
  assert.equal(nothingToInstall('crypto-basics'), true)
  assert.equal(nothingToInstall('tcp-handshake-wireshark'), false)
  assert.deepEqual(Object.keys(CONNECTIONS), VALID_CONNECTIONS)
  for (const c of Object.values(CONNECTIONS)) assert.ok(c.label && c.hint)
})

test('the "Nothing to install" filter hides program labs, keeps choices, and says what it shows', () => {
  const row = (connection, checked) => ({ dataset: { connection }, hidden: false, querySelector: () => (checked ? {} : null) })
  const rows = [row('page'), row('window', true), row('program', true), row('program')]
  const group = (members) => ({ hidden: false, querySelectorAll: () => members })
  const groups = [group(rows.slice(0, 3)), group(rows.slice(3))]
  const list = { querySelectorAll: (sel) => (sel === '[data-lab-group]' ? groups : rows) }
  const status = { textContent: '' }
  applyInstallFilter(list, true, status)
  assert.deepEqual(rows.map((r) => r.hidden), [false, false, true, true])
  assert.deepEqual(groups.map((g) => g.hidden), [false, true], 'a group whose labs are all hidden hides its heading too')
  assert.equal(status.textContent, 'Showing 2 of 4 labs: only those with nothing to install. 1 lab you chose is hidden, and still chosen.')
  applyInstallFilter(list, false, status)
  assert.deepEqual(rows.map((r) => r.hidden), [false, false, false, false])
  assert.deepEqual(groups.map((g) => g.hidden), [false, false])
  assert.equal(status.textContent, 'Showing all 4 labs.')
})

// ---------------------------------------------------------------- sites made before

// The goal ids each lab had on main before Phase 1. Old sites embed the
// runner as labs/runner/?lab=<id>, and progress is saved by goal id, so both
// must stay.
const BEFORE = {
  'crypto-basics': ['base64', 'hex', 'url', 'sha256', 'rot13', 'xor'],
  'dispatch-bin': ['format_identified', 'format_named', 'extracted', 'first_records', 'rows_counted', 'tabs_verified'],
  'incident-response-tabletop': ['patient_zero', 'next_phase', 'first_call', 'notify_by'],
  'linux-file-permissions': ['directory_created', 'file_created', 'permissions_correct', 'permissions_verified'],
  'log-reading': ['attacker_ip', 'first_host', 'new_account', 'exfil_destination'],
  'passwords-and-hashing': ['wordlist_match', 'h2_algorithm', 'plain_sha256', 'salted_sha256'],
  'spotting-phishing': ['lookalike_domain', 'real_link', 'reply_to', 'genuine'],
  'suspicious-account': ['establish_scope', 'initial_access', 'persistence', 'exfiltration', 'injection_spotted', 'response'],
}

test('sites made before: every old runner address names the same lab, with the same goals and answers', async () => {
  for (const [id, goals] of Object.entries(BEFORE)) {
    const l = lab(id)
    assert.ok(l, `labs/runner/?lab=${id} still finds its lab`)
    assert.deepEqual((l.goals || l.milestones).map((g) => g.id), goals, id)
  }
  // the runner reads only the compiled catalog by id, and ignores the new fields
  const runner = fs.readFileSync(new URL('../labs/runner/runner.js', import.meta.url), 'utf8')
  assert.match(runner, /CATALOG\.find\(\(l\) => l\.id === address\.lab\)/)
  // old answer sets still build: the Docker add-on, and a goal with no labs
  for (const a of [{ labs: ['suspicious-account'], docker: true, ai: 'openrouter', memoryGb: 16 }, { goal: 'soc' }, { labs: ['log-reading', 'crypto-basics'] }]) {
    const { result } = buildAndCheck(a)
    assert.equal(result.ok, true, JSON.stringify(result.problems))
  }
})

// ---------------------------------------------------------------- the runner address

test('the runner address: new lab pages say layout=shared; an old address still gets the briefing and hints', () => {
  assert.equal(runnerAddress('https://k.test/labs/runner/', 'crypto-basics'), 'https://k.test/labs/runner/?lab=crypto-basics&layout=shared')
  assert.equal(runnerAddress('https://k.test/labs/runner/', 'suspicious-account', { ai: 'ollama' }), 'https://k.test/labs/runner/?lab=suspicious-account&ai=ollama&layout=shared')
  // an address from a site made before: no marker, so the runner shows the lab's text as it did
  for (const old of ['?lab=crypto-basics', '?lab=suspicious-account&ai=openrouter', '?lab=x&layout=1', '?lab=x&layout=2', '?lab=x&layout=Shared', '?lab=x&layout=', '']) {
    const a = readRunnerAddress(old)
    assert.equal(a.layout, 'before', old)
    assert.equal(showsLabText(a), true, old)
  }
  const now = readRunnerAddress(new URL(runnerAddress('https://k.test/labs/runner/', 'log-reading', { ai: 'none' })).search)
  assert.deepEqual(now, { lab: 'log-reading', ai: 'none', layout: RUNNER_LAYOUT })
  assert.equal(showsLabText(now), false)
  // the runner reads the address only through runner-address.js, and gates both on it
  const runner = fs.readFileSync(new URL('../labs/runner/runner.js', import.meta.url), 'utf8')
  assert.match(runner, /readRunnerAddress\(location\.search\)/)
  assert.match(runner, /if \(withLabText\) \$\('#briefing'\)/)
  assert.match(runner, /withLabText && hint/)
  // every lab page this branch writes uses the new address
  const { files, siteJson } = buildSite({ labs: LAB_IDS, ai: 'ollama', memoryGb: 128 }, { siteId: 's', now: 1, kitUrl: 'https://k.test/' })
  const sources = siteJson.items.flatMap((i) => [...String(files[i.location] || '').matchAll(/<iframe-loader source="([^"]*labs\/runner\/[^"]*)"/g)].map((m) => m[1]))
  assert.ok(sources.length >= LAB_IDS.length - 3)
  for (const src of sources) assert.match(src, /&amp;layout=shared$/, src)
})

// ---------------------------------------------------------------- answer forms

test('answer forms: a label or unit around the answer, number words and thousands commas', () => {
  const same = { 'no 2': '2', 'No.2': '2', 'no. 2': '2', 'packet #2': '2', 'Packet number 2': '2', '#2': '2', 'frame 2': '2', '3 packets': '3', 'three packets': '3', Three: '3', 'port 49734': '49734', '2,310,000': '2310000', '2310000 bytes': '2310000', '44 events': '44', 'five': '5' }
  for (const [typed, want] of Object.entries(same)) assert.deepEqual(answerForms(typed), [normalizeAnswer(typed), want], typed)
  // the typed form always comes first, so every stored hash still matches
  for (const x of ['no', '2', '203.0.113.10', 'svc-update', 'noisy', 'portal', 'sometimes', 'numbers', 'frame', 'tcp/4444']) assert.deepEqual(answerForms(x), [normalizeAnswer(x)], x)
})

test('property: answer forms are at most two, the first is the normalized answer, and they are quick', () => {
  fc.assert(fc.property(fc.oneof(fc.string({ maxLength: 300 }), fc.stringMatching(/^(no|packet|port|#| |\.|[0-9]|,|three|packets)*$/)), (x) => {
    const f = answerForms(x)
    assert.ok(f.length === 1 || f.length === 2)
    assert.equal(f[0], normalizeAnswer(x))
    if (f.length === 2) assert.ok(f[1] && f[1] !== f[0] && f[1].length <= f[0].length)
  }), fuzzConfig(2026))
  const t = Date.now()
  answerForms('no '.repeat(20000) + 'x')
  answerForms('packet # '.repeat(20000))
  answerForms('1 packets '.repeat(20000))
  assert.ok(Date.now() - t < 500, 'no slow backtracking')
})

test('the Wireshark lab accepts reasonable forms of each answer, and still refuses wrong ones', async () => {
  const l = lab('tcp-handshake-wireshark')
  const check = async (answers) => (await decideDeterministic(l, { answers })).decided
  const right = [
    { 'open-capture': '3', 'syn-ack-packet': '2', 'client-port': '49734', 'server-address': '203.0.113.10' },
    { 'open-capture': 'three packets', 'syn-ack-packet': 'no.2', 'client-port': 'port 49734', 'server-address': '203.0.113.10.' },
    { 'open-capture': '3 packets', 'syn-ack-packet': 'packet #2', 'client-port': 'Port 49734', 'server-address': ' 203.0.113.10 ' },
    { 'open-capture': 'Three', 'syn-ack-packet': 'No 2', 'client-port': '49734', 'server-address': '203.0.113.10' },
  ]
  for (const answers of right) for (const [g, r] of Object.entries(await check(answers))) assert.equal(r.status, 'met', `${g}: ${answers[g]}`)
  const wrong = { 'open-capture': 'four packets', 'syn-ack-packet': 'packet #3', 'client-port': 'port 443', 'server-address': '192.0.2.25' }
  for (const [g, r] of Object.entries(await check(wrong))) assert.equal(r.status, 'not_yet', g)
})

// ---------------------------------------------------------------- program lab answers stay in the program

const sha = (s) => createHash('sha256').update(s).digest('hex')
const visibleText = (html) => html.replace(/<[^>]*?\s[a-z-]+="([^"]*)"[^>]*>/gi, (m) => ` ${[...m.matchAll(/="([^"]*)"/g)].map((x) => x[1]).join(' ')} `).replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
function pageCandidates(text) {
  const out = new Set(tokens(text))
  const words = text.split(/\s+/).filter(Boolean)
  for (let n = 1; n <= 4; n++) for (let i = 0; i + n <= words.length; i++) out.add(normalizeAnswer(words.slice(i, i + n).join(' ')))
  for (const t of [...out]) for (const f of answerForms(t)) out.add(f)
  return out
}

test('a program lab\'s answers are never in another page of the same site, evidence extracts included', () => {
  const programLabs = CATALOG.filter((l) => l.connection === 'program')
  assert.deepEqual(programLabs.map((l) => l.id).filter((id) => KIT_OWN_LABS.includes(id)).sort(), [DOCKER_LAB_ID, 'tcp-handshake-wireshark'])
  const sites = [
    buildSite({ labs: LAB_IDS, ai: 'openrouter', memoryGb: 128, os: 'macos', docker: true }, { siteId: 's', now: 1 }),
    buildLabKitSite({ levels: ['beginner', 'intermediate', 'advanced'], labs: LAB_KIT_LAB_IDS }, { siteId: 's', now: 1 }),
  ]
  const leaks = []
  for (const { files } of sites) {
    for (const [file, body] of Object.entries(files)) {
      if (typeof body !== 'string' || !/\.(html|json)$/.test(file)) continue
      // nothing is cut out here: the Reading logs extract is scanned too
      const cands = pageCandidates(file.endsWith('.html') ? visibleText(body) : body)
      for (const l of programLabs) {
        const own = new Set(l.goals.flatMap((g) => g.answer_sha256))
        // on its own page only a structured value (an address, an account) would be a leak; elsewhere, anything
        for (const t of cands) if (own.has(sha(`${l.id}:${t}`)) && t.length > 1 && (!file.includes(l.id) || /[.:/@-]/.test(t))) leaks.push(`${file}: ${l.id}`)
      }
    }
  }
  assert.deepEqual([...new Set(leaks)], [])
})

test('the real Splunk lab\'s answers are what the full dataset holds, and not what the log extract shows', async () => {
  const l = lab(DOCKER_LAB_ID)
  const events = zlib.gunzipSync(fs.readFileSync(new URL('../labs/soc/data/suspicious-account.jsonl.gz', import.meta.url))).toString('utf8').trim().split('\n').map((x) => JSON.parse(x))
  // the attacker is the outside address that later signs in; the data went to the largest outbound transfer's destination
  const attacker = events.find((e) => /Accepted password for \S+ from (?!10\.)/.test(e.event)).event.match(/from (\S+)/)[1]
  const fails = events.filter((e) => e.sourcetype === 'linux_secure' && /Failed password/.test(e.event) && e.event.includes(`from ${attacker} `))
  const byUser = {}
  for (const e of fails) { const u = e.event.match(/for (?:invalid user )?(\S+) from/)[1]; byUser[u] = (byUser[u] || 0) + 1 }
  const ranked = Object.entries(byUser).sort((a, b) => b[1] - a[1]).map(([u]) => u)
  // app-01's outbound firewall events, in time order (the time leads each line)
  const fw = events.filter((e) => e.sourcetype === 'cyberlab:firewall' && /direction=outbound/.test(e.event) && /src_ip=10\.20\.2\.20 /.test(e.event))
    .map((e) => ({ time: e.event.slice(0, 20), ...Object.fromEntries([...e.event.matchAll(/(\w+)=(\S+)/g)].map((m) => [m[1], m[2]])) }))
    .sort((a, b) => a.time.localeCompare(b.time))
  const big = fw.reduce((a, b) => (Number(b.bytes_out) > Number(a.bytes_out) ? b : a))
  const toDest = fw.filter((x) => x.dest_ip === big.dest_ip)
  const expected = {
    failed_attempts: String(fails.length),
    second_target: ranked[1],
    outbound_connections: String(toDest.length),
    first_download_bytes: toDest[0].bytes_in,
  }
  assert.ok(toDest[0] !== big && toDest[0].time < big.time, 'the download comes before the transfer')
  const { decided } = await decideDeterministic(l, { answers: expected })
  for (const [g, r] of Object.entries(decided)) assert.equal(r.status, 'met', `${g}: ${expected[g]}`)
  // none of them is in the Reading logs extract (the same incident, cut short)
  const { LOG_LINES, NORMAL } = await import('../src/data/log-extract.js')
  const extract = pageCandidates([...LOG_LINES.map((x) => x.line), NORMAL].join('\n'))
  for (const [g, v] of Object.entries(expected)) assert.ok(!extract.has(v), `${g} is not in the extract`)
})
