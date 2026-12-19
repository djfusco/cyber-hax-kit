import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_LAB_OUTPUT, DOCKER_LAB_ID, KIT_OWN_LABS, LAB_IDS, PRESETS, dockerAvailability, labAvailability, labById, labSlug, normalizeAnswers, plan } from '../src/kit.js'
import { kitBase, kitLinks } from '../src/kit-links.js'
import { buildConfig } from '../src/build-config.js'
import { CUSTOM_CODE_PATH, buildSite, carriesCode, outline } from '../src/build-site.js'
import { HAX_ELEMENTS, HTML_ELEMENTS, KIT_ELEMENTS, MACHINES, buildAndCheck, tagsIn } from './_helpers.js'

for (const preset of PRESETS) {
  for (const [machineName, machine] of Object.entries(MACHINES)) {
    test(`preset ${preset.id} on ${machineName} passes hax-site-check with no problems`, () => {
      // the default (DEFAULT_LAB_OUTPUT, 'embeds'): every lab embedded, no code of its own
      const embeds = buildAndCheck({ ...machine, labs: preset.labs, goal: preset.goal })
      assert.equal(embeds.result.ok, true, JSON.stringify(embeds.result.problems))
      assert.deepEqual(embeds.result.problems, [], 'the default: no warnings at all (no custom JavaScript)')
      assert.ok(!(CUSTOM_CODE_PATH in embeds.files))
      // the Advanced choice: editable exercises
      const { result, siteJson, files, plan: p } = buildAndCheck({ ...machine, labs: preset.labs, goal: preset.goal, embedsOnly: false })
      assert.equal(result.ok, true, JSON.stringify(result.problems))
      // the one warning: the site carries the lab elements as its own code, and says so
      const expected = carriesCode(p) ? [{ code: 'CUSTOM_CODE', path: CUSTOM_CODE_PATH }] : []
      assert.deepEqual(result.problems.map((x) => ({ code: x.code, path: x.path })), expected, 'no errors, and no warning but CUSTOM_CODE')
      assert.equal(carriesCode(p), p.exercises.length > 0)
      assert.ok(siteJson.items.length >= 8)
      for (const item of siteJson.items) assert.ok(files[item.location], `page file for ${item.slug}`)
      for (const id of p.labs) assert.ok(siteJson.items.some((i) => i.slug === labSlug(id)), `lab page ${id}`)
    })
  }
}

test('site.json follows the JSON Outline Schema rules HAX imports', () => {
  const { siteJson } = buildSite({ labs: LAB_IDS, ai: 'openrouter', memoryGb: 32 }, { siteId: 's1', now: 1 })
  const ids = new Set()
  for (const it of siteJson.items) {
    assert.match(it.id, /^[A-Za-z0-9_.:-]+$/)
    assert.ok(!ids.has(it.id), 'unique id')
    ids.add(it.id)
    assert.match(it.location, /^pages\/[^/]+\/index\.html$/)
    assert.equal(typeof it.order, 'number')
    assert.equal(typeof it.indent, 'number')
    assert.ok(it.parent === null || ids.has(it.parent), 'parent comes before child')
    assert.ok(!it.slug.startsWith('x/'), 'x/ is reserved')
  }
  assert.equal(siteJson.metadata.theme.element, 'polaris-flex-theme')
  assert.equal(siteJson.metadata.site.name, 'my-cyber-lab-site')
  assert.equal(siteJson.metadata.site.settings.pathauto, false, 'slugs survive edits, so internal links keep working')
})

test('every internal link points at a page that exists', () => {
  const { siteJson, files } = buildSite({ labs: LAB_IDS, ai: 'openrouter', memoryGb: 32 }, { siteId: 's', now: 1 })
  const slugs = new Set(siteJson.items.map((i) => i.slug))
  for (const [p, html] of Object.entries(files)) {
    if (!p.endsWith('.html')) continue
    for (const m of html.matchAll(/(?:href|link)="([^"]+)"/g)) {
      if (/^(https?:|mailto:|#)/.test(m[1])) continue
      assert.ok(slugs.has(m[1]), `${p}: link to ${m[1]}`)
    }
  }
})

test('ids are stable: same site id and answers give the same files', () => {
  const a = buildSite({ labs: ['log-reading'] }, { siteId: 'same', now: 5 })
  const b = buildSite({ labs: ['log-reading'] }, { siteId: 'same', now: 5 })
  assert.deepEqual(a.files, b.files)
})

test('the default output is embedded pages, in one setting; exercises are the Advanced choice', () => {
  assert.equal(DEFAULT_LAB_OUTPUT, 'embeds')
  assert.equal(normalizeAnswers({}).embedsOnly, true)
  assert.equal(normalizeAnswers({ embedsOnly: false }).embedsOnly, false)
  assert.equal(normalizeAnswers({ embedsOnly: 'no' }).embedsOnly, true, 'not a boolean: the default')
  assert.deepEqual(plan({ labs: LAB_IDS }).exercises, [])
  assert.ok(!(CUSTOM_CODE_PATH in buildSite({ labs: LAB_IDS }, { siteId: 's', now: 1 }).files))
  assert.ok(plan({ labs: LAB_IDS, embedsOnly: false }).exercises.length > 0)
})

test('pages use only real HAX elements and plain HTML (no invented tags)', () => {
  const { files } = buildSite({ labs: LAB_IDS, ai: 'openrouter', memoryGb: 32, embedsOnly: false }, { siteId: 's', now: 1 })
  assert.ok(CUSTOM_CODE_PATH in files, 'the Kit elements come with the site')
  for (const [p, html] of Object.entries(files)) {
    if (!p.endsWith('.html')) continue
    for (const tag of tagsIn(html)) assert.ok(HAX_ELEMENTS.has(tag) || HTML_ELEMENTS.has(tag) || KIT_ELEMENTS.has(tag), `${p}: <${tag}> is not an allowed element`)
    assert.ok(!/<script|<style|\son[a-z]+=|style="/i.test(html), `${p}: no scripts, inline styles or handlers`)
  }
})

test('every question element has feedback and every background page ends with a check', () => {
  const tree = outline(plan({ labs: LAB_IDS, ai: 'openrouter', memoryGb: 32, docker: true }))
  const know = tree.find((n) => n.slug === 'help').children.filter((n) => ['ai-choices', 'lab-safety', 'splunk', 'mcp-server', 'docker'].includes(n.slug.slice(5)))
  assert.equal(know.length, 5)
  for (const page of know) assert.match(page.html, /<h2>Check your understanding<\/h2>[\s\S]*(multiple-choice|self-check|sorting-question)/, page.slug)
  const all = tree.flatMap(function flat(n) { return [n, ...n.children.flatMap(flat)] })
  for (const page of all) {
    for (const m of page.html.matchAll(/<(multiple-choice|short-answer-question|sorting-question|mark-the-words)\b[\s\S]*?<\/\1>/g)) {
      assert.match(m[0], /slot="feedbackIncorrect"/, `${page.slug}: ${m[1]} has wrong-answer feedback`)
      assert.match(m[0], /slot="feedbackCorrect"/, `${page.slug}: ${m[1]} has right-answer feedback`)
    }
    for (const m of page.html.matchAll(/question="([^"]*)"/g)) assert.ok(!m[1].includes('`'), `${page.slug}: plain text in question attribute`)
    if (/<(multiple-choice|short-answer-question|sorting-question|mark-the-words)\b/.test(page.html)) assert.match(page.html, /Practice check/, `${page.slug}: says answers are not hidden`)
  }
})

test('the site is simple: few menu items, one page per lab, the lab at the top', () => {
  const p0 = plan({ labs: LAB_IDS, ai: 'openrouter', memoryGb: 16, docker: true, embedsOnly: false })
  assert.deepEqual(p0.exercises.filter((id) => KIT_OWN_LABS.includes(id)), ['log-reading', 'crypto-basics', 'tcp-handshake-wireshark', 'real-splunk-lab', 'suspicious-account'], 'terminal labs keep the runner until phase 5')
  const tree = outline(p0)
  assert.deepEqual(tree.map((n) => n.slug), ['start-here', 'skills', 'missions', 'my-progress', 'my-notebook', 'ai-settings', 'real-splunk-lab', 'help'])
  const start = tree[0].html
  for (const id of LAB_IDS) {
    const section = tree.find((n) => n.slug === (labById(id).kind === 'mission' ? 'missions' : 'skills'))
    const lab = section.children.find((n) => n.slug === labSlug(id))
    assert.ok(lab, `${id} has a page`)
    assert.equal(lab.children.length, 0, `${id}: one page, no sub-pages`)
    // the shared layout: What you need, then The lab, then the rest
    const at = lab.html.indexOf(p0.exercises.includes(id) ? `<cyber-lab lab-id="${id}"` : 'labs/runner/?lab=')
    const order = ['<h2>What you need</h2>', '<h2>The lab</h2>', '<h2>Briefing and steps</h2>', '<h2>Look back</h2>'].map((x) => lab.html.indexOf(x))
    assert.ok(order.every((x, i) => x > 0 && (i === 0 || x > order[i - 1])), `${id}: the shared layout, in order`)
    assert.ok(at > order[1] && at < order[2], `${id}: the lab is under The lab, before the briefing`)
    if (labById(id).pages.startsWith('builtin:')) assert.match(lab.html, /<h2>Check your understanding<\/h2>/)
    assert.ok(start.includes(`<simple-cta link="${labSlug(id)}"`), `Start here has a button for ${id}`)
    assert.ok(section.html.includes(`<simple-cta link="${labSlug(id)}"`), `its section has a button for ${id}`)
  }
  const none = outline(plan({ labs: ['log-reading'], ai: 'none' })).map((n) => n.slug)
  assert.deepEqual(none, ['start-here', 'skills', 'my-progress', 'my-notebook', 'help'], 'no AI settings or missions when not needed')
})

test('Docker sections appear only when the person opts in to the real lab', () => {
  const slugs = (a) => buildSite(a, { siteId: 's', now: 1 }).siteJson.items.map((i) => i.slug)
  const without = slugs({ labs: ['dispatch-bin', 'crypto-basics'] })
  assert.ok(!without.includes('real-splunk-lab'))
  assert.ok(!without.includes('help/docker'))
  const browserOnly = slugs({ labs: ['suspicious-account'], ai: 'openrouter', memoryGb: 16 })
  assert.ok(browserOnly.includes('help/mcp-server'), 'the mission still explains the tools')
  assert.ok(!browserOnly.includes('real-splunk-lab'), 'no Docker setup unless asked for')
  const withDocker = slugs({ labs: ['suspicious-account'], ai: 'openrouter', memoryGb: 16, docker: true })
  for (const s of ['real-splunk-lab', 'real-splunk-lab/install-the-tools', 'real-splunk-lab/controls', 'help/docker']) assert.ok(withDocker.includes(s), s)
})

// The one exception: a library lab's web tool (tool: web), at the address its
// lab.yaml declares, linked (never framed) on its own page only
// (docs/add-your-lab.md).
test('labs are embedded from the Kit itself, never from another site', () => {
  const kitUrl = 'https://example.github.io/cyber-hax-kit/'
  const { files, siteJson } = buildSite({ labs: LAB_IDS, ai: 'ollama', memoryGb: 128, docker: true, embedsOnly: false }, { siteId: 's', now: 1, kitUrl })
  const html = Object.entries(files).filter(([p]) => p.endsWith('.html')).map(([, c]) => c).join('\n')
  // an outside tool is never framed, on any page
  const sources = [...html.matchAll(/<iframe-loader source="([^"]+)"/g)].map((m) => m[1])
  assert.deepEqual([...new Set(sources.map((u) => u.split('?')[0]))].sort(), [`${kitUrl}labs/progress/`, `${kitUrl}labs/runner/`, `${kitUrl}labs/settings/`])
  const ex = plan({ labs: LAB_IDS, ai: 'ollama', memoryGb: 128, embedsOnly: false }).exercises
  for (const id of LAB_IDS) if (!ex.includes(id)) assert.ok(sources.some((u) => u.startsWith(`${kitUrl}labs/runner/?lab=${id}`)), `runner for ${id}`)
  // an exercise's tool: a lab supplier file at the Kit's origin root, a lab page under the Kit's base
  const tools = [...html.matchAll(/<cyber-lab lab-id="([^"]+)"(?: tool="([^"]*)")?/g)].map((m) => [m[1], m[2] || ''])
  assert.deepEqual(tools.map(([id]) => id).sort(), [...ex].sort())
  assert.deepEqual(Object.fromEntries(tools.filter(([id]) => KIT_OWN_LABS.includes(id))), { 'log-reading': '', 'crypto-basics': `${kitUrl}labs/cyberchef/`, 'tcp-handshake-wireshark': '', 'real-splunk-lab': '', 'suspicious-account': 'https://example.github.io/.well-known/lab-supplier.json' })
  // its lab reference names the Kit's host, since machineName is the host the file is served from
  assert.ok(html.includes('tool="https://example.github.io/.well-known/lab-supplier.json" tool-lab="example.github.io#soc"'))
  for (const u of sources) assert.ok(!/key|token|sk-/i.test(u.split('?')[1] || ''), `no secret in ${u}`)
  assert.ok(html.includes(`${kitUrl}labs/soc-docker/local-ai-cyberlab.zip`), 'the Docker lab downloads from the Kit')
  // each lab's declared tool_url is taken out of its own page only
  const pageOf = (id) => files[siteJson.items.find((i) => i.slug === labSlug(id)).location]
  const ownPages = new Map(LAB_IDS.map(labById).filter((l) => l.tool === 'web').map((l) => [pageOf(l.id), l.tool_url.replace(/&/g, '&amp;')]))
  const rest = Object.entries(files).filter(([p]) => p.endsWith('.html')).map(([, c]) => (ownPages.has(c) ? c.split(ownPages.get(c)).join('') : c)).join('\n')
  assert.ok(!/vercel\.app|gchq\.github\.io|git clone/.test(rest), 'no outside copies of the labs')
  assert.ok(html.includes('OLLAMA_ORIGINS &quot;https://example.github.io&quot;'), 'Ollama fix names the Kit origin')
})

test('each part can use a different AI, and the labs start with that choice', () => {
  const a = { labs: LAB_IDS, ai: 'openrouter', memoryGb: 128, docker: true, aiParts: { terminal: 'ollama', soc: 'same', docker: 'ollama' }, embedsOnly: false }
  const p = plan(a)
  assert.deepEqual(p.aiFor, { terminal: 'ollama', soc: 'openrouter', docker: 'ollama' })
  assert.deepEqual(p.uses, { ollama: true, openrouter: true })
  const { files } = buildSite(a, { siteId: 's', now: 1, kitUrl: 'https://k.test/' })
  const html = Object.entries(files).filter(([f]) => f.endsWith('.html')).map(([, c]) => c).join('\n')
  assert.ok(html.includes('source="https://k.test/labs/runner/?lab=linux-file-permissions&amp;ai=ollama&amp;version=v1&amp;layout=shared"'))
  assert.ok(html.includes('<cyber-lab lab-id="suspicious-account" tool="https://k.test/.well-known/lab-supplier.json" tool-lab="k.test#soc">'), 'the mission is its exercise, its tool on the Kit, naming the SOC lab')
  assert.ok(html.includes('<cyber-lab-settings></cyber-lab-settings>'), 'one AI settings place for the exercises')
  const old = buildSite({ ...a, embedsOnly: true }, { siteId: 's', now: 1, kitUrl: 'https://k.test/' }).files
  const oldHtml = Object.entries(old).filter(([f]) => f.endsWith('.html')).map(([, c]) => c).join('\n')
  assert.ok(oldHtml.includes('source="https://k.test/labs/runner/?lab=suspicious-account&amp;ai=openrouter&amp;version=v1&amp;layout=shared"'), 'embeds only: the runner, with the AI choice')
  assert.ok(oldHtml.includes('source="https://k.test/labs/runner/?lab=crypto-basics&amp;version=v1&amp;layout=shared"'), 'labs without AI get no ai setting')
  assert.ok(!/<cyber-lab/.test(oldHtml), 'embeds only: no Kit elements')
  assert.ok(/labs\/settings\/\?terminal=ollama&amp;soc=openrouter&amp;parts=terminal%2Csoc/.test(html))
  assert.match(html, /terminal&#39;s AI hints and checks<\/td><td>Local AI with Ollama/)
  // the Docker lab's pages and config follow the Docker part's choice
  const env = buildConfig(a).files['cyberlab-config/env.example']
  assert.match(env, /AI_PROVIDER=ollama/)
  assert.equal(plan({ ...a, aiParts: { docker: 'none' } }).docker, false, 'the real lab needs an AI')
})

test('the Kit address cannot point the site at an unsafe site', () => {
  assert.equal(kitBase('https://cyber-hax-kit.vercel.app/index.html?x=1#y'), 'https://cyber-hax-kit.vercel.app/')
  assert.equal(kitBase('http://127.0.0.1:5173/'), 'http://127.0.0.1:5173/')
  assert.equal(kitBase('http://evil.example/'), 'https://cyber-hax-kit.vercel.app/', 'plain http only on this computer')
  assert.equal(kitBase('javascript:alert(1)'), 'https://cyber-hax-kit.vercel.app/')
  assert.equal(kitBase(42), 'https://cyber-hax-kit.vercel.app/')
  assert.equal(kitLinks('https://a.test/k/').linux, 'https://a.test/k/labs/linux/')
})

test('every lab but the real Splunk lab runs on any computer; that one keeps the machine rules', () => {
  for (const id of LAB_IDS) if (id !== DOCKER_LAB_ID) for (const m of [{ os: 'windows', ai: 'none', memoryGb: 8 }, { os: 'chromeos' }]) assert.equal(labAvailability(id, m).ok, true, id)
  assert.equal(labAvailability(DOCKER_LAB_ID, { os: 'windows', ai: 'openrouter', memoryGb: 64 }).ok, false, 'its availability is the Docker rules')
  const av = (a) => dockerAvailability(a).ok
  assert.equal(av({ os: 'macos', memoryGb: 16, ai: 'openrouter' }), true)
  assert.equal(av({ os: 'macos', memoryGb: 128, ai: 'ollama' }), true)
  assert.equal(av({ os: 'macos', memoryGb: 32, ai: 'ollama' }), false, 'local model needs 64 GB')
  assert.equal(av({ os: 'macos', memoryGb: 8, ai: 'openrouter' }), false, 'Docker needs 16 GB')
  assert.equal(av({ os: 'macos', memoryGb: 64, ai: 'none' }), false, 'needs AI')
  assert.equal(av({ os: 'windows', memoryGb: 64, ai: 'openrouter' }), false, 'macOS only for now')
  assert.match(dockerAvailability({ os: 'macos', memoryGb: 32, ai: 'ollama' }).reason, /choose cloud AI/)
  const p = plan({ os: 'macos', memoryGb: 32, ai: 'ollama', labs: LAB_IDS, docker: true })
  assert.deepEqual(p.labs, LAB_IDS.filter((id) => id !== DOCKER_LAB_ID), 'the mission itself is kept')
  assert.deepEqual(p.skipped.map((s) => s.id), [DOCKER_LAB_ID])
  assert.equal(p.docker, false)
  // a normal lab now: chosen on its own, and an old answer set's docker: true still means it
  assert.equal(plan({ labs: ['dispatch-bin', DOCKER_LAB_ID], ai: 'openrouter' }).docker, true, 'chosen like any lab')
  assert.equal(plan({ labs: ['dispatch-bin'], docker: true, ai: 'openrouter' }).docker, true, 'docker: true (before Phase 1) adds it')
  assert.equal(plan({ labs: ['dispatch-bin'], ai: 'openrouter' }).docker, false)
  // never ticked for the learner: presets and goals leave the program labs out
  for (const preset of PRESETS) assert.ok(!preset.labs.includes(DOCKER_LAB_ID) && !preset.labs.includes('tcp-handshake-wireshark'), preset.id)
  assert.ok(!plan({}).labs.includes(DOCKER_LAB_ID), 'the default site has no Docker lab')
})

test('odd answers are normalised, never crash, and still build a valid site', () => {
  const odd = [
    undefined, null, 42, 'text', [], {},
    { goal: 'hacking', os: 'beos', memoryGb: 'lots', ai: 'gpt', labs: 'all' },
    { memoryGb: -5, labs: ['nope', 'suspicious-account', 'suspicious-account', '__proto__'] },
    { memoryGb: 1e9, ai: 'ollama', labs: LAB_IDS },
    { labs: [] , goal: 'crypto' },
    { title: '   ' },
    { title: 'x'.repeat(500) },
    { title: '<script>alert(1)</script> & "quotes"' },
    { os: 'windows', appleSilicon: true },
  ]
  for (const a of odd) {
    const { result, files } = buildAndCheck(a)
    assert.equal(result.ok, true, `${JSON.stringify(a)}: ${JSON.stringify(result.problems)}`)
    for (const [p, c] of Object.entries(files)) if (p.endsWith('.html')) assert.ok(!c.includes('<script>alert'), `${p}: title is escaped in pages`)
    assert.equal(typeof JSON.parse(files['site.json']).title, 'string', 'title stored as JSON text')
  }
  assert.equal(normalizeAnswers({ os: 'windows', appleSilicon: true }).appleSilicon, false)
  assert.equal(normalizeAnswers({ title: 'x'.repeat(500) }).title.length, 80)
  assert.deepEqual(plan({ goal: 'crypto', labs: [] }).labs, ['crypto-basics'], 'no labs ticked falls back to the goal')
})

test('facts in pages come from the data file', async () => {
  const { AI, costEstimate } = await import('../src/data/facts.js')
  assert.equal(costEstimate().usd, 1.42, 'the instructor estimate for 4 weeks')
  const { files } = buildSite({ labs: ['suspicious-account'], ai: 'openrouter', memoryGb: 16 }, { siteId: 's', now: 1 })
  // pages and site.json (the bundled elements are code, not page text)
  const all = Object.entries(files).filter(([f]) => !f.startsWith('custom/')).map(([, c]) => c).join('\n')
  assert.ok(all.includes(AI.openrouter.model))
  assert.ok(all.includes('$1.42'))
  for (const m of all.matchAll(/openrouter\/auto/g)) assert.match(all.slice(Math.max(0, m.index - 60), m.index), /never|not/i, 'openrouter/auto only appears in a warning')
})

// iframe-loader's "Allow apps on this computer" (local-network): only on a lab
// page whose AI may be the learner's own Ollama, never by default.
const framesIn = (files) => Object.entries(files).filter(([p]) => p.endsWith('.html')).flatMap(([, c]) => [...c.matchAll(/<iframe-loader source="([^"]+)"[^>]*>/g)].map((m) => ({ src: m[1], local: /\slocal-network[\s>]/.test(m[0]) })))
const labOf = (src) => new URL(src).searchParams.get('lab')

test('local network is on only for AI lab pages and AI settings, and only when the site offers Ollama', () => {
  const kitUrl = 'https://example.github.io/cyber-hax-kit/'
  const withOllama = framesIn(buildSite({ labs: LAB_IDS, ai: 'ollama', memoryGb: 128, embedsOnly: true }, { siteId: 's', now: 1, kitUrl }).files)
  for (const f of withOllama) {
    const id = f.src.includes('/labs/runner/') ? labOf(f.src) : null
    const wants = id ? Boolean(labById(id).ai_part) : f.src.includes('/labs/settings/')
    assert.equal(f.local, wants, `${f.src}: local network ${wants ? 'on' : 'off'}`)
  }
  assert.ok(withOllama.some((f) => f.local), 'some frame asks for local network when Ollama is offered')
  for (const ai of ['none', 'openrouter']) {
    const frames = framesIn(buildSite({ labs: LAB_IDS, ai, memoryGb: 16, embedsOnly: true }, { siteId: 's', now: 1, kitUrl }).files)
    assert.ok(frames.length && frames.every((f) => !f.local), `ai=${ai}: no frame asks for local network`)
  }
})
