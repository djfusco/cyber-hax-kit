// Build each preset (with both cloud and local AI) into out/, check every zip
// with HAX's own hax-site-check.js, and print a summary.
//   node scripts/build-zips.mjs           build + report
//   node scripts/build-zips.mjs --check   exit 1 on any checker error or warning,
//                                         except CUSTOM_CODE on a site that carries the
//                                         lab elements (docs/packaging-elements.md)
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PRESETS } from '../src/kit.js'
import { CUSTOM_CODE_PATH, buildSite, carriesCode, siteName } from '../src/build-site.js'
import { buildConfig } from '../src/build-config.js'
import { zipFiles } from '../src/zip.js'
import { unzipSync } from '../vendor/fflate.js'
import '../vendor/hax-site-check.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const out = path.join(root, 'out')
fs.mkdirSync(out, { recursive: true })
const strict = process.argv.includes('--check')
let failed = 0
const machines = {
  // the default output (DEFAULT_LAB_OUTPUT, src/kit.js): every lab embedded,
  // no code of its own, so no warning at all
  openrouter: { os: 'macos', memoryGb: 16, appleSilicon: true, ai: 'openrouter' },
  ollama: { os: 'macos', memoryGb: 128, appleSilicon: true, ai: 'ollama' },
  // the Advanced choice: editable exercises, carrying the lab elements
  exercises: { os: 'macos', memoryGb: 16, appleSilicon: true, ai: 'openrouter', embedsOnly: false },
}
for (const preset of PRESETS) {
  for (const [ai, machine] of Object.entries(machines)) {
    const answers = { ...machine, goal: preset.goal, labs: preset.labs, title: `${preset.label} lab site` }
    const { files, siteJson, plan } = buildSite(answers, { siteId: `kit-${preset.id}-${ai}`, now: 1796000000 })
    const folder = siteName(siteJson.title)
    const zip = zipFiles(files, folder)
    const name = `${preset.id}-${ai}.zip`
    fs.writeFileSync(path.join(out, name), zip)
    const paths = Object.keys(unzipSync(zip))
    const r = globalThis.HAXSiteCheck.checkHaxSite({ siteJson: files['site.json'], files: paths, zipBytes: zip.byteLength })
    const cfg = buildConfig(answers)
    if (cfg) fs.writeFileSync(path.join(out, `${preset.id}-${ai}-cyberlab-config.zip`), zipFiles(cfg.files))
    // the one expected warning: the site carries the elements, and says so
    const expected = (p) => p.severity === 'warning' && p.code === 'CUSTOM_CODE' && carriesCode(plan) && p.path === CUSTOM_CODE_PATH
    if (carriesCode(plan) !== paths.some((p) => p.endsWith(`/${CUSTOM_CODE_PATH}`))) r.problems.push({ severity: 'error', code: 'KIT_CUSTOM_CODE', message: 'custom code present without exercises, or missing with them' })
    const bad = r.problems.filter((p) => p.severity === 'error' || (strict && !expected(p)))
    if (!r.ok || bad.length) failed++
    console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${name.padEnd(28)} ${String(siteJson.items.length).padStart(2)} pages, ${(zip.byteLength / 1024).toFixed(1)} KB, labs=${plan.labs.join(',')}${plan.skipped.length ? ` skipped=${plan.skipped.map((s) => s.id)}` : ''}${r.problems.length ? `\n     ${r.problems.map((p) => `${p.severity} ${p.code}: ${p.message}`).join('\n     ')}` : ''}`)
  }
}
process.exit(failed ? 1 : 0)
