// The file Kit (packs/cyber-lab-site-embeds) and the Kit checks
// (tools/kit-check). The committed pack must match a fresh build from the
// wizard's builder, and pass the checks. Each bad fixture is the good one
// with one rule broken, made in a temp folder, so no fake key is committed.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { PACK_ID, packFiles, packSite, packSkeleton } from '../src/pack.js'
import { DEFAULT_ANSWERS } from '../src/kit.js'
import { buildSite } from '../src/build-site.js'
import { checkKit } from '../tools/kit-check/kit-check.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const packDir = path.join(root, 'packs', PACK_ID)
const good = path.join(root, 'test', 'fixtures', 'kit-check', 'good-pack')
const stepOf = (report, id) => report.steps.find((s) => s.id === id)

/** A copy of the good fixture, changed by `edit(dir)`. Same folder name, as the id must match it. */
function broken(edit) {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'kit-check-')), 'good-pack')
  fs.cpSync(good, dir, { recursive: true })
  edit(dir)
  return dir
}
const json = (dir, file, change) => {
  const p = path.join(dir, file)
  const data = JSON.parse(fs.readFileSync(p, 'utf8'))
  change(data)
  fs.writeFileSync(p, JSON.stringify(data, null, 2))
}
const skeleton = (change) => (dir) => json(dir, 'registries/skeletons/good-pack.json', change)
const firstPage = (html) => skeleton((s) => { s.build.items[0].content += html })
const manifest = (from, to) => (dir) => {
  const p = path.join(dir, 'plugin.yaml')
  const text = fs.readFileSync(p, 'utf8')
  assert.ok(text.includes(from), from)
  fs.writeFileSync(p, text.replace(from, to))
}
const failsAt = (dir, id, pattern) => {
  const report = checkKit(dir)
  assert.equal(report.ok, false, `${id} should fail`)
  const s = stepOf(report, id)
  assert.equal(s.status, 'fail', JSON.stringify(report.steps.filter((x) => x.status === 'fail')))
  assert.ok(s.errors.some((e) => pattern.test(e)), `${id}: ${JSON.stringify(s.errors)}`)
  return report
}

test('vendor/hax-registry matches its pin (no drift)', () => {
  const dir = path.join(root, 'vendor', 'hax-registry')
  const pin = JSON.parse(fs.readFileSync(path.join(dir, 'PINNED.json'), 'utf8'))
  assert.match(pin.commit, /^[0-9a-f]{40}$/)
  assert.equal(pin.repo, 'https://github.com/haxtheweb/webcomponents')
  for (const [file, sha] of Object.entries(pin.files)) {
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, file))).digest('hex'), sha, `${file} changed since the pin`)
  }
})

test('the committed pack matches a fresh build from the wizard (npm run build:pack)', () => {
  const files = { ...packFiles(), LICENSE: fs.readFileSync(path.join(root, 'LICENSE'), 'utf8') }
  for (const [name, text] of Object.entries(files)) {
    assert.equal(fs.readFileSync(path.join(packDir, name), 'utf8'), text, `packs/${PACK_ID}/${name} is out of date: run npm run build:pack`)
  }
})

test('the pack is the wizard\'s default site: every page, the same HTML, no code', () => {
  const { siteJson, files, plan } = packSite()
  assert.deepEqual(plan.exercises, [], 'embeds only')
  const fresh = buildSite({ ...DEFAULT_ANSWERS }, { siteId: PACK_ID, now: 1 })
  const sk = packSkeleton()
  assert.deepEqual(sk.build.items.map((i) => i.slug), fresh.siteJson.items.map((i) => i.slug))
  for (const it of sk.build.items) {
    const page = files[siteJson.items.find((i) => i.id === it.id).location].replace(/\n$/, '')
    if (it.slug === 'help/about-this-site') {
      assert.ok(!it.content.includes('<media-image'), 'the picture is text: a skeleton carries no files')
      assert.ok(page.includes('<media-image'))
    } else assert.equal(it.content, page, it.slug)
  }
  assert.equal(sk.site.theme, 'polaris-flex-theme')
  assert.deepEqual(sk.build.files, [])
  assert.ok(!Object.keys(files).some((f) => f.startsWith('custom/')))
})

test('the pack passes the Kit checks, with a11y left as a TODO', () => {
  const report = checkKit(packDir)
  assert.equal(report.ok, true, JSON.stringify(report.steps.filter((s) => s.errors.length)))
  for (const s of report.steps) assert.deepEqual(s.errors, [], s.id)
  assert.equal(stepOf(report, 'a11y').status, 'todo')
  assert.equal(stepOf(report, 'plugin-check').status, 'pass')
  assert.match(stepOf(report, 'test-site').notes.join(' '), /structural/)
})

test('the good fixture passes, with an ND site licence (the site\'s choice, not the Kit\'s)', () => {
  const report = checkKit(good)
  assert.equal(report.ok, true, JSON.stringify(report.steps.filter((s) => s.errors.length)))
  assert.match(stepOf(report, 'licence').notes.join(' '), /by-nd/)
})

test('a script tag in page content fails', () => failsAt(broken(firstPage('<script>alert(1)</script>')), 'declarative', /<script>/))
test('an inline handler fails', () => failsAt(broken(firstPage('<p onclick="go()">x</p>')), 'declarative', /inline event handler/))
test('a javascript: URL fails', () => failsAt(broken(firstPage('<a href="javascript:go()">x</a>')), 'declarative', /javascript:/))
test('src/ and frontend/dist fail', () => {
  const report = failsAt(broken((dir) => {
    fs.mkdirSync(path.join(dir, 'src', 'nodejs'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'src', 'nodejs', 'index.js'), 'export default {}\n')
    fs.mkdirSync(path.join(dir, 'frontend', 'dist'), { recursive: true })
  }), 'declarative', /src\//)
  assert.ok(stepOf(report, 'declarative').errors.some((e) => /frontend/.test(e)))
})
test('kind: plugin fails', () => failsAt(broken(manifest('kind: pack', 'kind: plugin')), 'declarative', /kind/))

test('an ND licence for the Kit fails', () => {
  const dir = broken((d) => {
    manifest('license: Apache-2.0', 'license: CC-BY-ND-4.0')(d)
    json(d, 'lineage.json', (l) => { l[0].license = { id: 'CC-BY-ND-4.0', url: 'https://creativecommons.org/licenses/by-nd/4.0/' } })
  })
  failsAt(dir, 'licence', /NoDerivatives/)
})
test('no licence fails', () => failsAt(broken(manifest('license: Apache-2.0\n', '')), 'licence', /no license/))
test('a ShareAlike licence for the Kit warns, and passes', () => {
  const report = checkKit(broken((d) => {
    manifest('license: Apache-2.0', 'license: CC-BY-SA-4.0')(d)
    json(d, 'lineage.json', (l) => { l[0].license = { id: 'CC-BY-SA-4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0/' } })
  }))
  assert.equal(report.ok, true, JSON.stringify(report.steps.filter((s) => s.errors.length)))
  assert.equal(stepOf(report, 'licence').status, 'warn')
  assert.ok(stepOf(report, 'licence').warnings.some((w) => /ShareAlike/.test(w)))
})
test('a licence that disagrees with the lineage fails', () => failsAt(broken(manifest('license: Apache-2.0', 'license: MIT')), 'licence', /disagree/))

test('a missing lineage fails', () => failsAt(broken((d) => fs.rmSync(path.join(d, 'lineage.json'))), 'lineage', /missing/))
test('an invalid lineage fails', () => failsAt(broken((d) => json(d, 'lineage.json', (l) => { delete l[0].author })), 'lineage', /author/))

test('a key in any file fails, without printing it', () => {
  // made here, never committed: the shape of a key, not a real one
  const fake = ['sk', 'or', 'v1', 'x'.repeat(8) + '0123456789abcdef0123456789'].join('-')
  const report = failsAt(broken((d) => fs.appendFileSync(path.join(d, 'AGENTS.md'), `\nkey: ${fake}\n`)), 'secrets', /AGENTS\.md: looks like an OpenAI or OpenRouter key/)
  assert.ok(!JSON.stringify(report).includes(fake), 'the value is never printed')
})
test('a private key fails', () => failsAt(broken((d) => fs.writeFileSync(path.join(d, 'notes.txt'), ['-----BEGIN', 'RSA PRIVATE KEY-----\nabc\n'].join(' '))), 'secrets', /private key/))
test('an email address or phone number fails; example.org addresses are fine', () => {
  const report = failsAt(broken(firstPage('<p>Write to a.person@psu.edu or call 814-555-0123. Or demo@example.org.</p>')), 'secrets', /email/)
  const errors = stepOf(report, 'secrets').errors
  assert.ok(errors.some((e) => /1 email address/.test(e)), errors.join('\n'))
  assert.ok(errors.some((e) => /phone/.test(e)))
})

test('an unknown plugin fails', () => failsAt(broken(skeleton((s) => { s.site.plugins = ['youtube', 'my-own-plugin'] })), 'hax-shipped', /"my-own-plugin" is not one HAX ships/))
test('a plugin HAX ships passes', () => {
  const report = checkKit(broken(skeleton((s) => { s.site.plugins = ['youtube'] })))
  assert.equal(stepOf(report, 'hax-shipped').status, 'pass', JSON.stringify(stepOf(report, 'hax-shipped').errors))
})
test('an element HAX does not ship fails', () => failsAt(broken(firstPage('<my-widget></my-widget>')), 'hax-shipped', /<my-widget>/))
test('a custom theme fails', () => failsAt(broken(skeleton((s) => { s.site.theme = 'my-own-theme' })), 'hax-shipped', /theme "my-own-theme"/))

test('invalid choices fail (hax-plugin-validate)', () => failsAt(broken(skeleton((s) => { s.choices[1].options[0].value = 'item-nowhere'; s.choices[1].default = ['item-nowhere'] })), 'plugin-check', /item-nowhere/))
test('a placeholder that names no choice fails', () => failsAt(broken(firstPage('<p>{{choices.nothing}}</p>')), 'skeleton', /choices\.nothing/))
test('no skeleton fails', () => failsAt(broken((d) => fs.rmSync(path.join(d, 'registries'), { recursive: true })), 'skeleton', /no skeleton/))
test('an unclosed element fails the test site', () => failsAt(broken(firstPage('<stop-note status="info">')), 'test-site', /<stop-note> is not closed/))
test('a missing CHANGELOG.md fails', () => failsAt(broken((d) => fs.rmSync(path.join(d, 'CHANGELOG.md'))), 'docs', /CHANGELOG/))

test('the CLI prints JSON and exits 1 on errors', async () => {
  const { spawnSync } = await import('node:child_process')
  const cli = path.join(root, 'tools', 'kit-check', 'kit-check.mjs')
  const bad = broken(firstPage('<script></script>'))
  const r = spawnSync(process.execPath, [cli, '--json', bad], { encoding: 'utf8' })
  assert.equal(r.status, 1)
  const [report] = JSON.parse(r.stdout)
  assert.equal(report.ok, false)
  const ok = spawnSync(process.execPath, [cli, good], { encoding: 'utf8' })
  assert.equal(ok.status, 0, ok.stdout)
  assert.match(ok.stdout, /1\/1 Kits pass/)
})

// Bryan's accessibility review of the skeleton (Dec 2026): every lab frame has a
// title (WCAG 4.1.2, axe frame-title), and no page skips a heading level.
test('the skeleton names every frame and never skips a heading level', () => {
  const items = packSkeleton().build.items
  let frames = 0
  for (const it of items) {
    const c = String(it.content || '')
    for (const m of c.matchAll(/<iframe-loader\b[^>]*>/g)) {
      frames++
      const t = /\stitle="([^"]+)"/.exec(m[0])
      assert.ok(t && t[1].trim(), `${it.title}: a frame with no title`)
    }
    let last = 1 // the page title is the h1
    for (const [, n] of c.matchAll(/<h([1-6])\b/g)) {
      assert.ok(Number(n) <= last + 1, `${it.title}: h${last} then h${n}`)
      last = Number(n)
    }
  }
  assert.ok(frames >= 7, `only ${frames} frames`)
  const lab = items.find((i) => /<iframe-loader[^>]*labs\/runner/.test(i.content || ''))
  assert.match(lab.content, new RegExp(`title="${lab.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} lab"`))
})
