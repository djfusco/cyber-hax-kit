// The lab elements as a site's own code (custom/build/custom.es6.js):
// what the bundle may import, that it carries every schema, and where it goes.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import crypto from 'node:crypto'
import { CUSTOM_BUILD, CUSTOM_BUILD_SHA256 } from '../src/data/custom-build.js'
import { CUSTOM_CODE_PATH, buildSite } from '../src/build-site.js'
import { plan } from '../src/kit.js'
import { exerciseHtml } from '../src/content/catalog-pages.js'
import { kitLinks } from '../src/kit-links.js'
import { EXERCISES } from '../src/data/exercises.js'

const specifiers = (code) => [...code.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)["']([^"']+)["']/g)].map((m) => m[1])

test('the bundle imports only @haxtheweb/ (the site import map), never a second lit', () => {
  const specs = specifiers(CUSTOM_BUILD)
  assert.ok(specs.length > 0)
  for (const s of specs) assert.match(s, /^@haxtheweb\//, s)
  // PRAW Z61LdOQ98DTTLRwen7tL9T: lit comes from the site's own HAX build
  assert.ok(specs.includes('@haxtheweb/haxcms-elements/lib/core/HAXCMSLitElementTheme.js'))
  assert.ok(!/["']lit["']|lit-html|@lit\//.test(specs.join(' ')))
  assert.ok(!/\b(class \w+ extends HTMLElement[\s\S]{0,200}_\$litElement\$\s*=\s*!0)/.test(CUSTOM_BUILD), 'no bundled LitElement')
})

test('the bundle carries all four schemas and the registration', () => {
  for (const tag of ['cyber-lab', 'cyber-lab-goal', 'cyber-lab-settings', 'lab-embed']) assert.ok(CUSTOM_BUILD.includes(`"${tag}"`), tag)
  for (const title of ['Cyber lab', 'Cyber lab goal', 'Cyber lab AI settings', 'Lab embed']) assert.ok(CUSTOM_BUILD.includes(`"${title}"`), title)
  assert.ok(CUSTOM_BUILD.includes('hax-store-ready') && CUSTOM_BUILD.includes('hax-register-properties'))
  assert.equal(crypto.createHash('sha256').update(CUSTOM_BUILD).digest('hex'), CUSTOM_BUILD_SHA256)
  // the element's own getter (a URL beside it, which the site does not have) is replaced by the bundled copy
  assert.match(fs.readFileSync(new URL('../elements/site-build/custom.js', import.meta.url), 'utf8'), /Object\.defineProperty\(OURS\[tag\], "haxProperties"/)
})

test('the entry and shim follow the site rules', () => {
  const entry = fs.readFileSync(new URL('../elements/site-build/custom.js', import.meta.url), 'utf8')
  const shim = fs.readFileSync(new URL('../elements/site-build/lit-shim.js', import.meta.url), 'utf8')
  assert.ok(!/from\s+["']lit["']/.test(shim) && !/from\s+["']lit["']/.test(entry))
  assert.match(shim, /HAXCMSLitElementTheme\.js/)
  assert.match(shim, /Symbol\.for\("lit-nothing"\)/)
})

test('a site carries the bundle only with exercise pages', () => {
  const at = (a) => buildSite(a, { siteId: 's', now: 1 }).files
  assert.equal(at({ labs: ['log-reading'], embedsOnly: false })[CUSTOM_CODE_PATH], CUSTOM_BUILD)
  assert.ok(!(CUSTOM_CODE_PATH in at({ labs: ['dispatch-bin', 'linux-file-permissions'], embedsOnly: false })), 'terminal labs only: runner pages, no code')
  assert.ok(!(CUSTOM_CODE_PATH in at({ labs: ['log-reading'], embedsOnly: true })))
  assert.ok(!(CUSTOM_CODE_PATH in at({ labs: ['log-reading'] })), 'the default: embeds, no code')
  assert.deepEqual(plan({ labs: ['dispatch-bin', 'log-reading', 'crypto-basics', 'suspicious-account', 'linux-file-permissions'], embedsOnly: false }).exercises, ['log-reading', 'crypto-basics', 'suspicious-account'])
})

test('exerciseHtml moves only the tool and its lab reference, and only from the default lab origin', () => {
  const p = (url) => ({ kit: kitLinks(url) })
  assert.equal(exerciseHtml(p(), 'crypto-basics'), EXERCISES['crypto-basics'].html.trim(), 'default Kit: unchanged')
  assert.equal(exerciseHtml(p(), 'suspicious-account'), EXERCISES['suspicious-account'].html.trim(), 'default Kit: unchanged')
  const local = exerciseHtml(p('http://127.0.0.1:5173/'), 'suspicious-account')
  assert.match(local, /^<cyber-lab lab-id="suspicious-account" tool="http:\/\/127\.0\.0\.1:5173\/\.well-known\/lab-supplier\.json" tool-lab="127\.0\.0\.1#soc">/)
  assert.equal(local.replace(/tool(-lab)?="[^"]*"/g, ''), EXERCISES['suspicious-account'].html.trim().replace(/tool(-lab)?="[^"]*"/g, ''), 'everything else as authored')
  // a goal's text naming the host is never touched
  assert.equal((local.match(/127\.0\.0\.1/g) || []).length, 2)
  // an author who points a lab at another tool keeps it
  const other = { kit: kitLinks('https://k.example/') }
  const saved = EXERCISES['log-reading'].html
  try {
    EXERCISES['log-reading'].html = '<cyber-lab lab-id="log-reading" tool="https://tools.example.edu/.well-known/lab-supplier.json" tool-lab="tools.example.edu#x"></cyber-lab>'
    assert.match(exerciseHtml(other, 'log-reading'), /tool="https:\/\/tools\.example\.edu\/\.well-known\/lab-supplier\.json" tool-lab="tools\.example\.edu#x"/)
    // a reference to another supplier stays, even when the tool moves
    EXERCISES['log-reading'].html = '<cyber-lab lab-id="log-reading" tool="https://cyber-hax-kit.vercel.app/.well-known/lab-supplier.json" tool-lab="tools.example.edu#x"></cyber-lab>'
    assert.match(exerciseHtml(other, 'log-reading'), /tool="https:\/\/k\.example\/\.well-known\/lab-supplier\.json" tool-lab="tools\.example\.edu#x"/)
    EXERCISES['log-reading'].html = '<cyber-lab lab-id="log-reading" tool="https://cyber-hax-kit.vercel.app/labs/cyberchef/?a=1&amp;b=&quot;x"></cyber-lab>'
    const moved = exerciseHtml(other, 'log-reading')
    assert.match(moved, /tool="https:\/\/k\.example\/labs\/cyberchef\/\?a=1&amp;b=%22x"/, 'escaped, never breaking out of the attribute')
  } finally {
    EXERCISES['log-reading'].html = saved
  }
})

test('the site build: Apache-2.0 named with its URL, no Remember, no locales fetch, guarded registration', () => {
  assert.match(CUSTOM_BUILD.slice(0, 400), /Apache License, Version 2\.0: https:\/\/www\.apache\.org\/licenses\/LICENSE-2\.0/)
  assert.ok(!/registerLocalization/.test(CUSTOM_BUILD), 'no locales requests from a site')
  assert.ok(!CUSTOM_BUILD.includes('locales/'))
  const flags = fs.readFileSync(new URL('../elements/site-build/build-flags.js', import.meta.url), 'utf8')
  assert.match(flags, /export const KEY_REMEMBER = false/)
  assert.match(flags, /export const LOCALES = false/)
  assert.match(fs.readFileSync(new URL('../scripts/build-elements.mjs', import.meta.url), 'utf8'), /build-flags\\\.js\$\/ \}, \(\) => \(\{ path: flags \}\)/)
  // only this file's own classes get its schemas and its registration
  const entry = fs.readFileSync(new URL('../elements/site-build/custom.js', import.meta.url), 'utf8')
  assert.match(entry, /if \(!ours\(tag\)\) continue/)
  assert.match(entry, /ours\(tag\) && !known\(tag\)/)
  assert.match(entry, /if \(first && !registerNow\(\)\)/)
})

test('the Licences page names the lab elements and their licence only when the site carries them', () => {
  const lic = (a) => { const { files, siteJson } = buildSite(a, { siteId: 's', now: 1 }); return files[siteJson.items.find((i) => i.slug === 'help/licences').location] }
  const withCode = lic({ labs: ['log-reading'], embedsOnly: false })
  assert.ok(withCode.includes('custom/build/custom.es6.js') && withCode.includes('https://www.apache.org/licenses/LICENSE-2.0'))
  assert.ok(!lic({ labs: ['log-reading'] }).includes('custom/build/custom.es6.js'), 'embeds: nothing carried')
})
