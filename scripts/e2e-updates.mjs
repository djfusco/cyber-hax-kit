// Real-Chrome checks of lab updates (docs/add-your-lab.md, "Updating a lab"):
// the runner opened with an older version than the Kit has, keyboard only, in
// light and dark, at 390 and 320 px, with axe-core; both buttons; reload.
//
// It needs a Kit whose catalog has a lab at version 2 with version 1 kept.
// No real lab has one yet, so build a scratch copy with the test fixture
// (test/fixtures/lab-update: log-reading as version 2) in its catalog:
//
//   cp -R test/fixtures/lab-update/catalog/skills/log-reading/{lab.yaml,versions,exercise.html} <copy>/catalog/skills/log-reading/
//   (cd <copy> && npm run lock:versions && LAB_ORIGIN=http://127.0.0.1:<port> node scripts/build-pages.mjs --skip-linux)
//   KIT=http://127.0.0.1:<port>/ node scripts/e2e-updates.mjs
//
// --hax: instead, make a site in HAX (Make) while the Kit has version 1, then
// move the Kit to version 2 and open the same site again, as a learner would
// after the Kit is updated. The Kit is moved by renaming folders the server
// serves: SERVE_DIR (served now, version 1) and NEXT_DIR (version 2).
//   SERVE_DIR=<copy>/dist NEXT_DIR=<copy>/dist-v2 KIT=... node scripts/e2e-updates.mjs --hax
//
// axe-core is loaded from cdnjs for the run only; nothing here ships.
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const KIT = process.env.KIT || 'http://127.0.0.1:5173/'
const HAX = process.env.HAX || 'https://browser.hax.cloud/'
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const AXE = 'https://cdnjs.cloudflare.com/ajax/libs/axe-core/4.10.2/axe.min.js'
const args = process.argv.slice(2)
const LAB = 'log-reading'
const OLD = `${KIT}labs/runner/?lab=${LAB}&layout=shared` // a site made before versions
const results = []
const check = (name, ok, detail = '') => {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  ${detail}` : ''}`)
}
const step = async (name, fn) => {
  try {
    await fn()
  } catch (e) {
    check(name, false, String(e && e.message ? e.message : e).slice(0, 1500))
  }
}

const browser = await puppeteer.launch({ executablePath: CHROME, headless: process.env.HEADFUL ? false : 'new', args: ['--no-first-run', '--no-default-browser-check', ...(process.env.CHROME_FLAGS || '').split(/ (?=--)/).filter(Boolean)] })

// progress made on version 1: all four goals met (as if typed and checked before the update)
const SEEDED = { version: 1, labs: { [LAB]: { kind: 'skill', title: 'Reading logs by eye', started: '2026-12-01T10:00:00.000Z', updated: '2026-12-01T10:00:00.000Z', complete: true, completedAt: '2026-12-01T10:00:00.000Z', score: 100, checks: 1, goals: Object.fromEntries(['attacker_ip', 'first_host', 'new_account', 'exfil_destination'].map((g) => [g, { status: 'met', at: '2026-12-01T10:00:00.000Z', how: 'answer', note: '' }])) } } }

async function fresh(width, scheme) {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  page.__errors = []
  page.on('pageerror', (e) => page.__errors.push(String(e.message)))
  await page.setViewport({ width, height: 900 })
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }])
  await page.goto(`${KIT}labs/progress/`, { waitUntil: 'networkidle0' })
  await page.evaluate((r) => localStorage.setItem('cyberkit.progress.v1', JSON.stringify(r)), SEEDED)
  return { ctx, page }
}
async function tabTo(page, selector, max = 80) {
  for (let i = 0; i < max; i++) {
    if (await page.evaluate((s) => document.activeElement && document.activeElement.matches(s), selector)) return true
    await page.keyboard.press('Tab')
  }
  throw new Error(`Tab never reached ${selector}`)
}
const focusRing = (page) => page.evaluate(() => { const s = getComputedStyle(document.activeElement); return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 })
const noSideScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
const goals = (page) => page.$$eval('#goals > li h3 span:last-child', (s) => s.map((x) => x.textContent))
const statuses = (page) => page.$$eval('#goals > li', (s) => s.map((x) => x.className.replace('goal ', '')))
async function axe(page) {
  await page.addScriptTag({ url: AXE })
  return page.evaluate(async () => (await globalThis.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })).violations.map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(', ')}`))
}

async function runner(width, scheme, choose) {
  const tag = `[${width}px ${scheme}]`
  const { ctx, page } = await fresh(width, scheme)
  await page.goto(OLD, { waitUntil: 'networkidle0' })
  await page.waitForSelector('#update:not([hidden])', { timeout: 15000 })
  const notice = await page.$eval('#update', (e) => e.innerText)
  check(`${tag} an old address runs version 1 and offers version 2, with what changed`, (await goals(page)).length === 4 && /version 1/.test(await page.$eval('#lab-meta', (e) => e.textContent)) && /Version 2: Added a goal/.test(notice) && /Nothing changes until you choose/.test(notice), notice.replace(/\s+/g, ' ').slice(0, 160))
  check(`${tag} the notice says which goals start again, and what is new`, /keep your results for 3 goals/.test(notice) && /start again: “Where the data went”/.test(notice) && /New: “The account the attacker used”/.test(notice))
  check(`${tag} the notice says the HAX page is not updated, and links to the newest page text`, /stays as it is/.test(notice) && (await page.$eval('#update a', (a) => a.href)) === `${KIT}labs/text/?lab=${LAB}`)
  check(`${tag} it is announced in a live region, without taking focus`, /A newer version of this lab is ready/.test(await page.$eval('#version-status', (e) => e.textContent)) && (await page.evaluate(() => document.activeElement === document.body)))
  check(`${tag} no sideways scroll`, await noSideScroll(page))
  const v = await axe(page)
  check(`${tag} axe: no WCAG 2.1 AA problems`, !v.length, v.join(' | '))
  const button = choose === 'update' ? '#update-now' : '#update-keep'
  await tabTo(page, button)
  check(`${tag} keyboard: Tab reaches ${choose === 'update' ? 'Update this lab' : 'Keep my version'}, with a visible focus ring`, await focusRing(page))
  await page.keyboard.press(width === 320 ? 'Space' : 'Enter')
  await page.waitForSelector('#update[hidden]')
  const said = await page.$eval('#version-status', (e) => e.textContent)
  const focused = await page.evaluate(() => document.activeElement.id)
  if (choose === 'update') {
    check(`${tag} Update: version 2 runs, 3 results kept, the changed goal starts again, focus on the outcome`, (await goals(page)).length === 5 && JSON.stringify(await statuses(page)) === JSON.stringify(['met', 'met', 'met', 'not_yet', 'not_yet']) && /Updated to version 2/.test(said) && /“Where the data went”/.test(said) && focused === 'version-status', `${said} | ${JSON.stringify(await statuses(page))}`)
    const rec = await page.evaluate(() => JSON.parse(localStorage.getItem('cyberkit.progress.v1')).labs['log-reading'])
    check(`${tag} Update: the old result is kept aside in the progress record, not deleted`, rec.version === 2 && rec.earlier && rec.earlier[0].goals.exfil_destination.status === 'met')
  } else {
    check(`${tag} Keep: version 1 stays, nothing cleared, focus on the outcome`, (await goals(page)).length === 4 && /keeping version 1/.test(said) && focused === 'version-status' && (await statuses(page)).every((s) => s === 'met'), said)
  }
  check(`${tag} focus ring on the outcome`, await focusRing(page))
  await page.reload({ waitUntil: 'networkidle0' })
  await new Promise((r) => setTimeout(r, 300))
  const after = { n: (await goals(page)).length, notice: await page.$eval('#update', (e) => !e.hidden) }
  check(`${tag} after a reload: the choice holds (${choose === 'update' ? 'version 2' : 'version 1'}), and nothing is asked again`, after.n === (choose === 'update' ? 5 : 4) && !after.notice, JSON.stringify(after))
  check(`${tag} no page errors`, !page.__errors.length, page.__errors.join(' | '))
  await ctx.close()
}

// --hax starts with the Kit at version 1, so the direct checks run in a run without it
if (!args.includes('--hax')) await step('direct', async () => {
  await runner(390, 'light', 'update')
  await runner(320, 'dark', 'keep')
  await runner(390, 'dark', 'keep')
  await runner(320, 'light', 'update')
  // two tabs (two sites) on the same lab: an Update in one is followed in the other, and a Keep there can't undo it
  {
    const { ctx, page: a } = await fresh(390, 'light')
    await a.goto(OLD, { waitUntil: 'networkidle0' })
    const b = await ctx.newPage()
    await b.setViewport({ width: 390, height: 900 })
    await b.goto(`${OLD}&ai=none`, { waitUntil: 'networkidle0' })
    await b.waitForSelector('#update:not([hidden])')
    await a.$eval('#update-now', (x) => x.click())
    await b.waitForFunction(() => document.querySelectorAll('#goals > li').length === 5, { timeout: 10000 })
    check('two tabs: an Update in one tab is followed in the other, which says so', (await b.$eval('#update', (e) => e.hidden)) && /updated to version 2 earlier in this browser/.test(await b.$eval('#version-status', (e) => e.textContent)))
    const c = await ctx.newPage()
    await c.goto(`${OLD}&ai=ollama`, { waitUntil: 'networkidle0' })
    check('another site opened later runs version 2 and says it was updated earlier in this browser', (await c.$$('#goals > li')).length === 5 && /updated to version 2 earlier in this browser/.test(await c.$eval('#version-status', (e) => e.textContent)))
    const choice = await a.evaluate(() => JSON.parse(localStorage.getItem('cyberkit.labversions.v1'))['log-reading'])
    check('the stored choice is Update (run 2)', choice.run === 2, JSON.stringify(choice))
    await ctx.close()
  }
  // the newest address, and one from a newer Kit
  const { ctx, page } = await fresh(390, 'light')
  await page.goto(`${KIT}labs/runner/?lab=${LAB}&version=v2&layout=shared`, { waitUntil: 'networkidle0' })
  check('version=v2 runs version 2 with no notice', (await goals(page)).length === 5 && (await page.$eval('#update', (e) => e.hidden)))
  await page.goto(`${KIT}labs/runner/?lab=${LAB}&version=v9&layout=shared`, { waitUntil: 'networkidle0' })
  check('version=v9 runs the newest the Kit has, and says so', (await goals(page)).length === 5 && /asks for version 9/.test(await page.$eval('#version-status', (e) => e.textContent)))
  // a lab still at version 1: an old address is exactly as before (no notice, no version line)
  await page.goto(`${KIT}labs/runner/?lab=crypto-basics`, { waitUntil: 'networkidle0' })
  check('a lab at version 1: an old address shows no notice and no version', (await page.$eval('#update', (e) => e.hidden)) && (await page.$eval('#version-status', (e) => e.textContent === '')) && !/version/.test(await page.$eval('#lab-meta', (e) => e.textContent)))
  await ctx.close()
  // the newest page text
  for (const [width, scheme] of [[390, 'light'], [320, 'dark']]) {
    const c = await browser.createBrowserContext()
    const p = await c.newPage()
    await p.setViewport({ width, height: 900 })
    await p.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }])
    await p.goto(`${KIT}labs/text/?lab=${LAB}`, { waitUntil: 'networkidle0' })
    const text = await p.evaluate(() => document.body.innerText)
    const v = await axe(p)
    check(`[${width}px ${scheme}] the newest page text: version 2's page, no frame, no sideways scroll, axe clean`, /version 2/.test(text) && /What you need/.test(text) && /The lab itself runs here/.test(text) && !(await p.$('iframe')) && (await noSideScroll(p)) && !v.length, v.join(' | '))
    await c.close()
  }
})

// ---------------------------------------------------------- a site in HAX, made before the update
if (args.includes('--hax')) {
  await step('Site in HAX', async () => {
    if (!process.env.SERVE_DIR || !process.env.NEXT_DIR) throw new Error('--hax needs SERVE_DIR and NEXT_DIR')
    const wiz = await browser.newPage()
    await wiz.goto(`${KIT}?hax=cloud`, { waitUntil: 'networkidle0' })
    await wiz.$eval('#target', (e, v) => { e.value = v }, HAX)
    await wiz.evaluate(() => document.querySelector('#target').dispatchEvent(new Event('change', { bubbles: true })))
    await wiz.evaluate(() => [...document.querySelectorAll('#presets button')][2].click())
    await wiz.$eval(`input[name=labs][value=${LAB}]`, (e) => { if (!e.checked) e.click() })
    await wiz.click('#stepper button[data-goto="2"]')
    await wiz.click('input[name=ai][value=ollama]')
    await wiz.select('#memory', '128')
    await wiz.click('#stepper button[data-goto="4"]')
    await wiz.waitForFunction(() => /ready to open/.test(document.querySelector('#check').textContent), { timeout: 30000 })
    const opened = new Promise((resolve) => browser.once('targetcreated', (t) => resolve(t)))
    await wiz.click('#open-hax')
    const hax = await (await opened).page()
    const allow = await hax.waitForSelector('xpath/.//button[contains(., "Allow and open it")]', { timeout: 90000, visible: true })
    await new Promise((r) => setTimeout(r, 800))
    await allow.evaluate((b) => b.click())
    const siteFrame = async () => {
      for (let i = 0; i < 60; i++) {
        const f = hax.frames().find((x) => /\/_sites\/[^/]+\//.test(x.url()))
        if (f) return f
        await new Promise((r) => setTimeout(r, 1000))
      }
      throw new Error('the site never opened in HAX')
    }
    await siteFrame()
    check('HAX imports and opens the site (made while the lab was version 1)', true)
    const slug = `skills/${LAB}`
    const runnerFrame = async () => {
      const site = await siteFrame()
      await site.goto(site.url().replace(/(\/_sites\/[^/]+\/).*/, '$1') + slug, { waitUntil: 'domcontentloaded' })
      let page = await siteFrame()
      for (let i = 0; i < 60 && !page.url().endsWith(slug); i++) { await new Promise((r) => setTimeout(r, 500)); page = await siteFrame() }
      await page.waitForFunction(() => document.querySelector('iframe-loader'), { timeout: 60000 })
      await page.evaluate(() => document.querySelector('iframe-loader').scrollIntoView({ block: 'center' }))
      for (let i = 0; i < 20; i++) {
        const clicked = await page.evaluate(() => {
          const deep = (root, out = []) => { root.querySelectorAll('*').forEach((e) => { out.push(e); if (e.shadowRoot) deep(e.shadowRoot, out) }); return out }
          const btn = deep(document).find((e) => e.tagName === 'BUTTON' && /allow|load|show/i.test(e.textContent) && (e.getRootNode().host || e).closest('hax-consent-gate, iframe-loader'))
          if (btn) { btn.click(); return true }
          return false
        })
        if (clicked || hax.frames().some((f) => f.url().startsWith(`${KIT}labs/runner/`))) break
        await new Promise((r) => setTimeout(r, 500))
      }
      // iframe-loader may load the frame twice as consent settles: wait until one frame stays and has its goals
      for (let i = 0; i < 60; i++) {
        const f = hax.frames().find((x) => x.url().startsWith(`${KIT}labs/runner/?lab=${LAB}`) && !x.detached)
        if (f) {
          const ready = await f.waitForSelector('#goals > li', { timeout: 3000 }).then(() => true, () => false)
          await new Promise((r) => setTimeout(r, 1500))
          if (ready && !f.detached && hax.frames().includes(f)) return { page, frame: f }
        }
        await new Promise((r) => setTimeout(r, 1000))
      }
      throw new Error('the runner never loaded in the site')
    }
    let { page, frame } = await runnerFrame()
    // the HAX page's own text, from What you need to the end of Look back (not HAX's own UI, such as search results)
    const hint = (p) => p.evaluate(() => { const t = document.body.innerText.replace(/\s+/g, ' ').trim(); const a = t.indexOf('What you need'); const b = t.lastIndexOf('Look back'); const end = t.indexOf('My progress.', b); return a > -1 && b > a ? t.slice(a, end > -1 ? end + 12 : undefined) : '' })
    check('In HAX, before the update: the page asks for version=v1, and the runner shows no notice', /version=v1/.test(frame.url()) && (await frame.$eval('#update', (e) => e.hidden)) && (await frame.$$('#goals > li')).length === 4, frame.url())
    const pageHint = await hint(page)
    // the Kit moves to version 2; the site in HAX stays as it was made
    fs.renameSync(process.env.SERVE_DIR, `${process.env.SERVE_DIR}-was`)
    fs.renameSync(process.env.NEXT_DIR, process.env.SERVE_DIR)
    try {
      ;({ page, frame } = await runnerFrame())
      await frame.waitForSelector('#update:not([hidden])', { timeout: 20000 })
      check('In HAX, after the Kit is updated: the same site runs version 1 and offers version 2', (await frame.$$('#goals > li')).length === 4 && /Version 2:/.test(await frame.$eval('#update', (e) => e.innerText)))
      await frame.$eval('#update-now', (b) => b.focus())
      await frame.$eval('#update-now', (b) => b.click())
      await frame.waitForSelector('#update[hidden]')
      check('In HAX: Update this lab switches to version 2 inside the site\'s frame', (await frame.$$('#goals > li')).length === 5 && /Updated to version 2/.test(await frame.$eval('#version-status', (e) => e.textContent)))
      const now = await hint(page)
      const at = [...pageHint].findIndex((c, i) => c !== now[i])
      check('In HAX: the page text around the lab is not changed by the update', Boolean(pageHint) && now === pageHint, `${pageHint.length} characters${at > -1 ? `; differs at ${JSON.stringify(pageHint.slice(Math.max(0, at - 40), at + 60))} / ${JSON.stringify(now.slice(Math.max(0, at - 40), at + 60))}` : ''}`)
      ;({ page, frame } = await runnerFrame())
      check('In HAX, after reloading the page: still version 2, not asked again, the site\'s address unchanged (version=v1)', (await frame.$$('#goals > li')).length === 5 && (await frame.$eval('#update', (e) => e.hidden)) && /version=v1/.test(frame.url()))
    } finally {
      fs.renameSync(process.env.SERVE_DIR, process.env.NEXT_DIR)
      fs.renameSync(`${process.env.SERVE_DIR}-was`, process.env.SERVE_DIR)
    }
  })
}

await browser.close()
const failed = results.filter((r) => !r.ok).length
console.log(`\n${results.length - failed}/${results.length} checks passed`)
process.exit(failed ? 1 : 0)
