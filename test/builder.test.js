import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LAB_IDS, PRESETS, labAvailability, normalizeAnswers, plan } from '../src/kit.js'
import { buildSite, outline } from '../src/build-site.js'
import { HAX_ELEMENTS, HTML_ELEMENTS, MACHINES, buildAndCheck, tagsIn } from './_helpers.js'

for (const preset of PRESETS) {
  for (const [machineName, machine] of Object.entries(MACHINES)) {
    test(`preset ${preset.id} on ${machineName} passes hax-site-check with no problems`, () => {
      const { result, siteJson, files, plan: p } = buildAndCheck({ ...machine, labs: preset.labs, goal: preset.goal })
      assert.equal(result.ok, true, JSON.stringify(result.problems))
      assert.deepEqual(result.problems, [], 'no errors and no warnings (no custom JavaScript)')
      assert.ok(siteJson.items.length >= 8)
      for (const item of siteJson.items) assert.ok(files[item.location], `page file for ${item.slug}`)
      for (const id of p.labs) assert.ok(siteJson.items.some((i) => i.slug === `labs/${id}`), `lab page ${id}`)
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
  assert.equal(siteJson.metadata.site.name, 'my-cyber-workbench')
  assert.equal(siteJson.metadata.site.settings.pathauto, false, 'slugs survive edits, so internal links keep working')
})

test('every internal link points at a page that exists', () => {
  const { siteJson, files } = buildSite({ labs: LAB_IDS, ai: 'openrouter', memoryGb: 32 }, { siteId: 's', now: 1 })
  const slugs = new Set(siteJson.items.map((i) => i.slug))
  for (const [p, html] of Object.entries(files)) {
    if (!p.endsWith('.html')) continue
    for (const m of html.matchAll(/href="([^"]+)"/g)) {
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

test('pages use only real HAX elements and plain HTML (no invented tags)', () => {
  const { files } = buildSite({ labs: LAB_IDS, ai: 'openrouter', memoryGb: 32 }, { siteId: 's', now: 1 })
  for (const [p, html] of Object.entries(files)) {
    if (!p.endsWith('.html')) continue
    for (const tag of tagsIn(html)) assert.ok(HAX_ELEMENTS.has(tag) || HTML_ELEMENTS.has(tag), `${p}: <${tag}> is not an allowed element`)
    assert.ok(!/<script|<style|\son[a-z]+=|style="/i.test(html), `${p}: no scripts, inline styles or handlers`)
  }
})

test('every question element has feedback and every Know page ends with a check', () => {
  const tree = outline(plan({ labs: LAB_IDS, ai: 'openrouter', memoryGb: 32 }))
  const know = tree.find((n) => n.slug === 'know-before-you-build').children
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

test('labs have the same shape: briefing, tasks, hints, check, notebook', () => {
  const { siteJson } = buildSite({ labs: LAB_IDS, ai: 'openrouter', memoryGb: 32 }, { siteId: 's', now: 1 })
  const slugs = new Set(siteJson.items.map((i) => i.slug))
  for (const id of LAB_IDS) for (const s of [`labs/${id}`, `labs/${id}/tasks`, `labs/${id}/hints`, `labs/${id}/check`, `notebook/${id}`]) assert.ok(slugs.has(s), s)
})

test('Docker sections appear only with lab 4', () => {
  const without = buildSite({ labs: ['linux-files', 'crypto-basics'] }, { siteId: 's', now: 1 }).siteJson.items.map((i) => i.slug)
  assert.ok(!without.includes('set-up-your-lab'))
  assert.ok(!without.includes('know-before-you-build/docker'))
  const withLab4 = buildSite({ labs: ['soc-ai'], ai: 'openrouter', memoryGb: 16 }, { siteId: 's', now: 1 }).siteJson.items.map((i) => i.slug)
  for (const s of ['set-up-your-lab', 'set-up-your-lab/install-the-tools', 'my-lab-controls', 'know-before-you-build/mcp-server']) assert.ok(withLab4.includes(s), s)
})

test('lab 4 availability follows the setup rules', () => {
  const av = (a) => labAvailability('soc-ai', a).ok
  assert.equal(av({ os: 'macos', memoryGb: 16, ai: 'openrouter' }), true)
  assert.equal(av({ os: 'macos', memoryGb: 128, ai: 'ollama' }), true)
  assert.equal(av({ os: 'macos', memoryGb: 32, ai: 'ollama' }), false, 'local model needs 64 GB')
  assert.equal(av({ os: 'macos', memoryGb: 8, ai: 'openrouter' }), false, 'Docker needs 16 GB')
  assert.equal(av({ os: 'macos', memoryGb: 64, ai: 'none' }), false, 'needs AI')
  assert.equal(av({ os: 'windows', memoryGb: 64, ai: 'openrouter' }), false, 'macOS only for now')
  assert.match(labAvailability('soc-ai', { os: 'macos', memoryGb: 32, ai: 'ollama' }).reason, /choose cloud AI/)
  const p = plan({ os: 'macos', memoryGb: 32, ai: 'ollama', labs: LAB_IDS })
  assert.deepEqual(p.skipped.map((s) => s.id), ['soc-ai'])
})

test('odd answers are normalised, never crash, and still build a valid site', () => {
  const odd = [
    undefined, null, 42, 'text', [], {},
    { goal: 'hacking', os: 'beos', memoryGb: 'lots', ai: 'gpt', labs: 'all' },
    { memoryGb: -5, labs: ['nope', 'soc-ai', 'soc-ai'] },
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
  const { files } = buildSite({ labs: ['soc-ai'], ai: 'openrouter', memoryGb: 16 }, { siteId: 's', now: 1 })
  const all = Object.values(files).join('\n')
  assert.ok(all.includes(AI.openrouter.model))
  assert.ok(all.includes('$1.42'))
  for (const m of all.matchAll(/openrouter\/auto/g)) assert.match(all.slice(Math.max(0, m.index - 60), m.index), /never|not/i, 'openrouter/auto only appears in a warning')
})
