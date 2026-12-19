// "Nothing typed leaves the browser."
//
// 1. The builder runs with every network API replaced by a trap: none fire.
// 2. The wizard's source uses no network API except loading HAX's own scripts,
//    and never puts what the person typed into a URL.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { LAB_IDS } from '../src/kit.js'
import { buildSite } from '../src/build-site.js'
import { buildConfig } from '../src/build-config.js'
import { zipFiles } from '../src/zip.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

test('building a site makes no network calls', () => {
  const calls = []
  const trap = (name) => function () { calls.push(name); throw new Error(`${name} called`) }
  const saved = {}
  for (const name of ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource']) {
    saved[name] = globalThis[name]
    globalThis[name] = trap(name)
  }
  const savedBeacon = globalThis.navigator.sendBeacon
  try {
    Object.defineProperty(globalThis.navigator, 'sendBeacon', { value: trap('sendBeacon'), configurable: true, writable: true })
    const secretTitle = 'Alex Student private title 7f3a'
    for (const ai of ['openrouter', 'ollama', 'none']) for (const embedsOnly of [true, false]) {
      const { files } = buildSite({ title: secretTitle, ai, memoryGb: 128, labs: LAB_IDS, embedsOnly }, { siteId: 'p', now: 1 })
      zipFiles(files, 'x')
      buildConfig({ ai, memoryGb: 128, labs: LAB_IDS })
    }
    assert.deepEqual(calls, [])
  } finally {
    for (const [k, v] of Object.entries(saved)) globalThis[k] = v
    Object.defineProperty(globalThis.navigator, 'sendBeacon', { value: savedBeacon, configurable: true, writable: true })
  }
})

// src/data/custom-build.js is not the wizard's code: it is the lab elements
// (elements/), bundled for the site to carry, and runs only in the site. Their
// own tests cover what they send (test/lab-embed*.test.js, cyber-lab*.test.js).
const sources = () => ['wizard/app.js', 'wizard/library-ui.js', 'kit-maker/app.js', ...fs.readdirSync(path.join(root, 'src'), { recursive: true }).filter((f) => f.endsWith('.js') && f !== 'data/custom-build.js').map((f) => `src/${f}`)]

test('the wizard never runs the bundled lab elements', () => {
  for (const f of ['wizard/app.js', ...sources()]) {
    if (f === 'src/build-site.js') continue // writes it into the zip, as text
    assert.ok(!fs.readFileSync(path.join(root, f), 'utf8').includes('custom-build.js'), `${f} imports the bundle`)
  }
})

test('no network APIs in the wizard or builder source', () => {
  for (const f of sources()) {
    const code = fs.readFileSync(path.join(root, f), 'utf8').replace(/^\s*\/\/.*$/gm, '')
    for (const api of ['fetch(', 'XMLHttpRequest', 'sendBeacon', 'WebSocket', 'EventSource', 'navigator.share', 'postMessage', 'localStorage', 'sessionStorage', 'document.cookie']) {
      // Open in HAX is the one postMessage: the zip, tab to tab, after consent
      if (api === 'postMessage' && f === 'src/handoff.js') continue
      assert.ok(!code.includes(api), `${f} uses ${api}`)
    }
  }
})

test('Open in HAX posts only to the Workbench origin, never "*"', () => {
  const code = fs.readFileSync(path.join(root, 'src/handoff.js'), 'utf8').replace(/^\s*\/\/.*$/gm, '')
  const posts = [...code.matchAll(/postMessage\(([^)]*)\)/g)].map((m) => m[1])
  assert.deepEqual(posts, ['data, url.origin'])
  assert.ok(!/['"]\*['"]/.test(code))
})

test('the wizard only loads scripts from HAX, and never with what was typed', () => {
  const code = fs.readFileSync(path.join(root, 'wizard/app.js'), 'utf8')
  assert.equal(code.split('import(').length - 1, 2, 'exactly two dynamic imports (Open in HAX is the Kit\'s own, src/handoff.js)')
  for (const expected of [
    "import('https://cdn.hax.cloud/cdn/build/es6/node_modules/@haxtheweb/d-d-d/lib/DDDStyles.js')",
    "import(new URL('hax-site-check.js', target).href)",
  ]) assert.ok(code.includes(expected), expected)
  // target comes from a fixed <select>, never from typed text
  assert.match(code, /const target = \$\('#target'\)\.value/)
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8')
  const targets = [...html.matchAll(/<option value="([^"]+)"/g)].map((m) => m[1])
  assert.deepEqual(targets, ['https://browser.hax.cloud/', 'http://127.0.0.1:8080/haxcms-browser/'])
  assert.ok(!/state\.answers\.title[^\n]*(URL|href|src|location)/.test(code), 'title is never put in a URL')
  assert.ok(!/<form[^>]*action=/.test(html), 'the form never submits anywhere')
})

test('the source follows HAX JavaScript conventions (no optional chaining)', () => {
  for (const f of sources()) assert.ok(!/\?\.[a-zA-Z_[(]/.test(fs.readFileSync(path.join(root, f), 'utf8')), `${f} uses ?.`)
})

test('the Kit page loads only HAX\'s design tokens, and puts the Kit only in the fragment', () => {
  const code = fs.readFileSync(path.join(root, 'kit-maker/app.js'), 'utf8')
  assert.equal(code.split('import(').length - 1, 1)
  assert.ok(code.includes("import('https://cdn.hax.cloud/cdn/build/es6/node_modules/@haxtheweb/d-d-d/lib/DDDStyles.js')"))
  // the link is made by kitLink, which writes the Kit after the # only
  assert.match(code, /link = kitLink\(WIZARD_URL, k\)/)
  assert.ok(!/location\.(search|href\s*=)|history\.|pushState|replaceState/.test(code), 'the page never changes its own address')
})
